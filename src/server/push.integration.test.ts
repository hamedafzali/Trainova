// @vitest-environment node
// Web push against a real (in-process) Postgres, with delivery replaced by a recorder.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { createTestPool } from "@/test/pgPool";
import { runMigrations } from "./migrations";
import { sendDueJobs, sendDueReminders, trainedOn, type Payload, type Subscription } from "./push";

let pool: Pool;
let close: () => Promise<void>;

vi.mock("@/server/db", () => ({ getPool: () => pool }));
vi.mock("@/lib/cache/redisClient", () => ({
  getRedisClient: () => {
    throw new Error("redis unavailable");
  },
}));

const ORIGIN = "http://trainova.test";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";
const SUB = { endpoint: ENDPOINT, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } };

function req(path: string, method: string, body: unknown, cookie: string) {
  return new Request(ORIGIN + path, {
    method,
    headers: { host: "trainova.test", origin: ORIGIN, "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

let n = 0;
async function account(): Promise<{ cookie: string; id: string }> {
  const { POST } = await import("@/app/api/auth/signup/route");
  process.env.TRUST_PROXY = "1";
  const email = `push${++n}@example.com`;
  const res = await POST(
    new Request(ORIGIN + "/api/auth/signup", {
      method: "POST",
      headers: { host: "trainova.test", origin: ORIGIN, "content-type": "application/json", "x-forwarded-for": `10.3.0.${n}` },
      body: JSON.stringify({ email, password: "correct horse battery" }),
    }),
  );
  const cookie = `tv_session=${/tv_session=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")![1]}`;
  const id = (await pool.query("select id from users where email = $1", [email])).rows[0].id as string;
  return { cookie, id };
}

async function subscribe(cookie: string, reminder: unknown = null) {
  const { POST } = await import("@/app/api/push/subscription/route");
  return POST(req("/api/push/subscription", "POST", { subscription: SUB, reminder }, cookie));
}

const sent: { sub: Subscription; payload: Payload }[] = [];
const recorder = async (sub: Subscription, payload: Payload) => {
  sent.push({ sub, payload });
};

beforeAll(async () => {
  process.env.JWT_SECRET = "x".repeat(48);
  process.env.VAPID_PUBLIC_KEY = "pub";
  process.env.VAPID_PRIVATE_KEY = "priv";
  process.env.VAPID_SUBJECT = "mailto:ops@example.com";
  ({ pool, close } = await createTestPool());
  await runMigrations(pool);
});

afterAll(async () => {
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_SUBJECT;
  await close();
});

beforeEach(async () => {
  sent.length = 0;
  await pool.query("delete from users");
});

describe("subscriptions", () => {
  it("saves a push-service endpoint and refuses anything else", async () => {
    const { cookie } = await account();
    expect((await subscribe(cookie)).status).toBe(204);
    const { POST } = await import("@/app/api/push/subscription/route");
    const evil = { ...SUB, endpoint: "https://192.168.1.10/hook" };
    expect((await POST(req("/api/push/subscription", "POST", { subscription: evil }, cookie))).status).toBe(400);
    const bad = await POST(req("/api/push/subscription", "POST", { subscription: SUB, reminder: { days: [1], minute: 60, tz: "Mars/Base" } }, cookie));
    expect(bad.status).toBe(400);
    expect((await pool.query("select count(*)::int as n from push_subscriptions")).rows[0].n).toBe(1);
  });

  it("moves a browser to the account that signed in last", async () => {
    const a = await account();
    const b = await account();
    await subscribe(a.cookie, { days: [1], minute: 60, tz: "UTC" });
    await subscribe(b.cookie);
    const rows = (await pool.query("select user_id from push_subscriptions")).rows;
    expect(rows).toEqual([{ user_id: b.id }]);
    expect((await pool.query("select count(*)::int as n from push_reminders")).rows[0].n).toBe(0);
  });

  it("is off without VAPID keys", async () => {
    const { cookie } = await account();
    const key = process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    try {
      expect((await subscribe(cookie)).status).toBe(503);
      const { GET } = await import("@/app/api/push/key/route");
      expect((await GET()).status).toBe(503);
    } finally {
      process.env.VAPID_PRIVATE_KEY = key;
    }
  });
});

describe("rest timer", () => {
  it("pushes when the rest ends, once, and not after a cancel", async () => {
    const { cookie } = await account();
    await subscribe(cookie);
    const { POST, DELETE } = await import("@/app/api/push/rest/route");
    const at = Date.now() + 90_000;
    expect((await POST(req("/api/push/rest", "POST", { endpoint: ENDPOINT, at }, cookie))).status).toBe(204);
    // A newer rest replaces the first.
    expect((await POST(req("/api/push/rest", "POST", { endpoint: ENDPOINT, at: at + 30_000 }, cookie))).status).toBe(204);

    expect(await sendDueJobs(pool, recorder, new Date(at + 1000))).toBe(0);
    expect(await sendDueJobs(pool, recorder, new Date(at + 31_000))).toBe(1);
    expect(sent[0].payload.tag).toBe("rest");
    expect(await sendDueJobs(pool, recorder, new Date(at + 32_000))).toBe(0);

    await POST(req("/api/push/rest", "POST", { endpoint: ENDPOINT, at }, cookie));
    await DELETE(req("/api/push/rest", "DELETE", { endpoint: ENDPOINT }, cookie));
    expect(await sendDueJobs(pool, recorder, new Date(at + 1000))).toBe(0);
  });

  it("refuses another account's browser and rests over 15 minutes", async () => {
    const a = await account();
    await subscribe(a.cookie);
    const b = await account();
    const { POST } = await import("@/app/api/push/rest/route");
    expect((await POST(req("/api/push/rest", "POST", { endpoint: ENDPOINT, at: Date.now() + 60_000 }, b.cookie))).status).toBe(404);
    expect((await POST(req("/api/push/rest", "POST", { endpoint: ENDPOINT, at: Date.now() + 3_600_000 }, a.cookie))).status).toBe(400);
  });

  it("drops a rest alarm that's more than a minute late", async () => {
    const { cookie } = await account();
    await subscribe(cookie);
    const { POST } = await import("@/app/api/push/rest/route");
    const at = Date.now() + 60_000;
    await POST(req("/api/push/rest", "POST", { endpoint: ENDPOINT, at }, cookie));
    expect(await sendDueJobs(pool, recorder, new Date(at + 5 * 60_000))).toBe(0);
    expect((await pool.query("select count(*)::int as n from push_jobs")).rows[0].n).toBe(0);
  });

  it("forgets a browser the push service no longer knows", async () => {
    const { cookie } = await account();
    await subscribe(cookie);
    const { POST } = await import("@/app/api/push/rest/route");
    const at = Date.now() + 60_000;
    await POST(req("/api/push/rest", "POST", { endpoint: ENDPOINT, at }, cookie));
    const gone = async () => {
      throw Object.assign(new Error("gone"), { statusCode: 410 });
    };
    await sendDueJobs(pool, gone, new Date(at + 1000));
    expect((await pool.query("select count(*)::int as n from push_subscriptions")).rows[0].n).toBe(0);
  });
});

describe("workout reminders", () => {
  // Monday 2026-11-30, 18:05 in Berlin (17:05 UTC).
  const monday1805 = new Date("2026-11-30T17:05:00Z");

  it("goes out on a chosen day at its time, once", async () => {
    const { cookie } = await account();
    await subscribe(cookie, { days: [1, 3], minute: 18 * 60, tz: "Europe/Berlin" });
    expect(await sendDueReminders(pool, recorder, new Date("2026-11-30T16:55:00Z"))).toBe(0); // 17:55, too early
    expect(await sendDueReminders(pool, recorder, monday1805)).toBe(1);
    expect(sent[0].payload.tag).toBe("reminder");
    expect(await sendDueReminders(pool, recorder, new Date("2026-11-30T17:20:00Z"))).toBe(0);
    expect(await sendDueReminders(pool, recorder, new Date("2026-12-01T17:05:00Z"))).toBe(0); // Tuesday
  });

  it("is skipped when the user already trained that day", async () => {
    const { cookie, id } = await account();
    await subscribe(cookie, { days: [1], minute: 18 * 60, tz: "Europe/Berlin" });
    const data = { sessions: [{ id: "s1", status: "completed", startedAt: "2026-11-30T06:30:00Z" }] };
    await pool.query("insert into user_state (user_id, data, updated_at, version) values ($1, $2, now(), 1)", [id, JSON.stringify(data)]);
    expect(await sendDueReminders(pool, recorder, monday1805)).toBe(0);
    expect(sent).toEqual([]);
  });
});

describe("trainedOn", () => {
  it("uses the user's own day", () => {
    const s = [{ status: "completed", startedAt: "2026-11-30T23:30:00Z" }];
    expect(trainedOn(s, "2026-12-01", "Europe/Berlin")).toBe(true);
    expect(trainedOn(s, "2026-11-30", "America/New_York")).toBe(true);
    expect(trainedOn([{ ...s[0], status: "archived" }], "2026-12-01", "Europe/Berlin")).toBe(false);
    expect(trainedOn(null, "2026-12-01", "UTC")).toBe(false);
  });
});
