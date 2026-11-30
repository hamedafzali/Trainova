// @vitest-environment node
// /api/ai/trainer and /api/ai/review against a real (in-process) Postgres, with the model mocked: the coach's context
// comes from the synced document, and anything else the request sends is ignored.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { createTestPool } from "@/test/pgPool";
import { runMigrations } from "./migrations";
import type { TrainerContext } from "@/domain/trainer";

let pool: Pool;
let close: () => Promise<void>;
const askTrainer = vi.fn();
const reviewTraining = vi.fn();

vi.mock("@/server/db", () => ({ getPool: () => pool }));
vi.mock("@/lib/cache/redisClient", () => ({
  getRedisClient: () => {
    throw new Error("redis unavailable");
  },
}));
vi.mock("@/services/ai/trainer", async (orig) => ({
  ...(await orig<typeof import("@/services/ai/trainer")>()),
  askTrainer: (...args: unknown[]) => askTrainer(...args),
  reviewTraining: (...args: unknown[]) => reviewTraining(...args),
}));

const ORIGIN = "http://trainova.test";
const TODAY = new Date().toISOString().slice(0, 10);

function post(path: string, body: unknown, cookie: string) {
  return new Request(ORIGIN + path, {
    method: "POST",
    headers: { host: "trainova.test", origin: ORIGIN, "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

let n = 0;
async function account(): Promise<{ cookie: string; id: string }> {
  const { POST } = await import("@/app/api/auth/signup/route");
  process.env.TRUST_PROXY = "1";
  const email = `trainer${++n}@example.com`;
  const res = await POST(
    new Request(ORIGIN + "/api/auth/signup", {
      method: "POST",
      headers: { host: "trainova.test", origin: ORIGIN, "content-type": "application/json", "x-forwarded-for": `10.2.0.${n}` },
      body: JSON.stringify({ email, password: "correct horse battery" }),
    }),
  );
  const cookie = `tv_session=${/tv_session=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")![1]}`;
  const id = (await pool.query("select id from users where email = $1", [email])).rows[0].id as string;
  await pool.query("update users set ai_consent_at = now() where id = $1", [id]);
  return { cookie, id };
}

const synced = {
  units: "kg",
  profile: { displayName: null, role: "user", goal: "strength", experience: "beginner", onboarded: true },
  programs: [],
  templates: [
    {
      id: "legs",
      owner: "u",
      name: "Leg Day",
      notes: null,
      exercises: [{ id: "te1", exerciseId: "squat", deviceId: null, position: 0, restSeconds: 90, sets: [{ targetReps: 5, targetWeight: 100 }] }],
    },
  ],
  sessions: [],
  sets: [],
  exercises: [{ id: "squat", owner: null, name: "Back Squat", defaultDeviceId: null, isCompound: true, primaryMuscle: "quads" }],
};

beforeAll(async () => {
  process.env.JWT_SECRET = "x".repeat(48);
  process.env.MISTRAL_API_KEY = "k".repeat(32);
  ({ pool, close } = await createTestPool());
  await runMigrations(pool);
});

afterAll(async () => {
  delete process.env.MISTRAL_API_KEY;
  await close();
});

beforeEach(async () => {
  askTrainer.mockReset().mockResolvedValue({ reply: "ok", actions: [], notice: null });
  reviewTraining.mockReset().mockResolvedValue({ status: "on_track", headline: "ok", points: [], actions: [] });
  await pool.query("delete from users");
});

const forged = { today: "1999-01-01", viewing: "old", units: "lb", workouts: [{ ref: "W1", templateId: "fake", name: "Forged", slots: [] }] };

describe("POST /api/ai/trainer", () => {
  it("builds the context from the synced log, not the request", async () => {
    const { cookie, id } = await account();
    await pool.query("insert into user_state (user_id, data, updated_at, version) values ($1, $2, now(), 1)", [id, JSON.stringify(synced)]);
    const { POST } = await import("@/app/api/ai/trainer/route");
    const res = await POST(
      post("/api/ai/trainer", { today: TODAY, viewing: "Workout: Leg Day", context: forged, messages: [{ role: "user", content: "hi" }] }, cookie) as never,
    );
    expect(res.status).toBe(200);
    const ctx = askTrainer.mock.calls[0][0] as TrainerContext;
    expect(ctx.workouts.map((w) => [w.name, w.templateId])).toEqual([["Leg Day", "legs"]]);
    expect(ctx.units).toBe("kg");
    expect(ctx.viewing).toBe("Workout: Leg Day");
    expect(ctx.today).toBe(TODAY);
  });

  it("still answers an older client that sends a whole context, reading only its day and view", async () => {
    const { cookie } = await account(); // nothing synced yet
    const { POST } = await import("@/app/api/ai/trainer/route");
    const res = await POST(post("/api/ai/trainer", { context: { ...forged, today: TODAY }, messages: [{ role: "user", content: "hi" }] }, cookie) as never);
    expect(res.status).toBe(200);
    const ctx = askTrainer.mock.calls[0][0] as TrainerContext;
    expect(ctx.workouts).toEqual([]);
    expect(ctx.viewing).toBe("old");
  });
});

describe("POST /api/ai/review", () => {
  it("reviews the synced log", async () => {
    const { cookie, id } = await account();
    await pool.query("insert into user_state (user_id, data, updated_at, version) values ($1, $2, now(), 1)", [id, JSON.stringify(synced)]);
    const { POST } = await import("@/app/api/ai/review/route");
    const res = await POST(post("/api/ai/review", { today: TODAY, context: forged }, cookie) as never);
    expect(res.status).toBe(200);
    const ctx = reviewTraining.mock.calls[0][0] as TrainerContext;
    expect(ctx.workouts.map((w) => w.name)).toEqual(["Leg Day"]);
    expect(ctx.viewing).toBeNull();
  });
});
