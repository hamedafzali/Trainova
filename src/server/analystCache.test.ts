import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalystResult } from "@/services/ai/analyst";

const store = new Map<string, { value: string; ttl: number }>();
let down = false;
const redis = {
  get: vi.fn(async (k: string) => {
    if (down) throw new Error("down");
    return store.get(k)?.value ?? null;
  }),
  set: vi.fn(async (k: string, value: string, _ex: string, ttl: number) => {
    if (down) throw new Error("down");
    store.set(k, { value, ttl });
    return "OK";
  }),
};
vi.mock("@/lib/cache/redisClient", () => ({ getRedisClient: () => redis }));

const { getAnalysis, saveAnalysis, clearLocalAnalyses } = await import("./analystCache");
const result = { fallback: null, evidence: { facts: [] } } as unknown as AnalystResult;

beforeEach(() => {
  store.clear();
  clearLocalAnalyses();
  down = false;
});

describe("analyst cache", () => {
  it("shares entries through Redis, with an expiry", async () => {
    await saveAnalysis("u:1:4", result);
    clearLocalAnalyses(); // another instance
    expect(await getAnalysis("u:1:4")).toEqual(result);
    expect(store.get("trainova:analyst:u:1:4")!.ttl).toBeGreaterThan(0);
    expect(await getAnalysis("u:2:4")).toBeNull();
  });

  it("keeps working in-process when Redis is down", async () => {
    down = true;
    await saveAnalysis("u:1:4", result);
    expect(await getAnalysis("u:1:4")).toEqual(result);
  });

  it("ignores a damaged entry", async () => {
    store.set("trainova:analyst:u:1:4", { value: "{nope", ttl: 1 });
    expect(await getAnalysis("u:1:4")).toBeNull();
  });
});
