import { getRedisClient } from "@/lib/cache/redisClient";
import type { AnalystResult } from "@/services/ai/analyst";

// Analyses, shared across instances through Redis. The key carries the user, the synced-data version, the period,
// the day and the schema, so a hit is always current; entries only expire to free memory. When Redis is down, a
// small in-process map takes over, so the cache never makes a request fail.

const PREFIX = "trainova:analyst:";
const TTL_SECONDS = 2 * 24 * 60 * 60; // the day is in the key, so nothing older is ever asked for
const MAX_LOCAL = 500;
const local = new Map<string, AnalystResult>();

function rememberLocal(key: string, value: AnalystResult) {
  local.delete(key);
  local.set(key, value);
  if (local.size > MAX_LOCAL) local.delete(local.keys().next().value!);
}

export async function getAnalysis(key: string): Promise<AnalystResult | null> {
  try {
    const raw = await getRedisClient().get(PREFIX + key);
    if (raw) return JSON.parse(raw) as AnalystResult;
  } catch {
    /* Redis down or a damaged entry: fall back */
  }
  return local.get(key) ?? null;
}

export async function saveAnalysis(key: string, value: AnalystResult): Promise<void> {
  rememberLocal(key, value);
  try {
    await getRedisClient().set(PREFIX + key, JSON.stringify(value), "EX", TTL_SECONDS);
  } catch {
    /* kept in-process */
  }
}

/** For tests. */
export function clearLocalAnalyses() {
  local.clear();
}
