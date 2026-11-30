import { localDayKey } from "@/domain/streak";

const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The client's local day, if it's within a day of the server's; otherwise the server's (UTC). */
export function dayFrom(v: unknown, now = new Date()): string {
  const server = now.toISOString().slice(0, 10);
  if (typeof v !== "string" || !DAY_RE.test(v)) return server;
  return Math.abs(Date.parse(`${v}T00:00:00Z`) - Date.parse(`${server}T00:00:00Z`)) <= DAY_MS ? v : server;
}

/**
 * A moment that falls on `day` in the server's time zone, as close to `now` as possible: `now` itself when it's
 * already that day, otherwise the start or end of the day. Day-based logic (readiness, the food diary) then sees the
 * client's day, and anything measured in hours is off by as little as possible.
 */
export function momentOn(day: string, now = new Date()): Date {
  const today = localDayKey(now);
  if (day === today || !DAY_RE.test(day)) return now;
  const [y, m, d] = day.split("-").map(Number);
  return day > today ? new Date(y, m - 1, d, 0, 0, 0) : new Date(y, m - 1, d, 23, 59, 59);
}
