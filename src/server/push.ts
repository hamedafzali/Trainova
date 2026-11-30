import type { Pool } from "pg";
import { sendNotification } from "web-push";

// Web push for signed-in browsers: the rest timer when the app is in the background, and workout reminders.
//
// - Off unless VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are all set.
// - Endpoints must belong to a known push service, so the server never posts to an address a client made up.
// - Sending is safe with several app instances: due jobs are claimed with `for update skip locked`, and a reminder
//   is marked sent in the same statement that picks it.

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function pushConfig(): PushConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const KEY = /^[A-Za-z0-9_-]{8,200}={0,2}$/;

export function parseSubscription(v: unknown): Subscription | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = typeof o.endpoint === "string" ? o.endpoint : "";
  const p256dh = o.keys?.p256dh;
  const auth = o.keys?.auth;
  if (!parseEndpoint(endpoint) || typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (!KEY.test(p256dh) || !KEY.test(auth)) return null;
  return { endpoint, p256dh, auth };
}

export function parseEndpoint(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 1000) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && PUSH_HOSTS.some((h) => h.test(u.hostname)) ? v : null;
  } catch {
    return null;
  }
}

export interface Reminder {
  days: number[]; // 0 = Sunday
  minute: number; // minutes after local midnight
  tz: string;
}

export function parseReminder(v: unknown): Reminder | null | undefined {
  if (v === null) return null;
  if (!v || typeof v !== "object") return undefined;
  const o = v as { days?: unknown; minute?: unknown; tz?: unknown };
  if (!Array.isArray(o.days) || o.days.length === 0 || o.days.length > 7) return undefined;
  if (!o.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return undefined;
  if (!Number.isInteger(o.minute) || (o.minute as number) < 0 || (o.minute as number) > 1439) return undefined;
  if (typeof o.tz !== "string" || o.tz.length > 64) return undefined;
  try {
    new Intl.DateTimeFormat("en", { timeZone: o.tz });
  } catch {
    return undefined;
  }
  return { days: [...new Set(o.days as number[])].sort(), minute: o.minute as number, tz: o.tz };
}

const MAX_PER_USER = 10;

/**
 * Saves this browser's subscription for the user, and its reminder (null turns it off). A browser that was signed
 * in to another account moves over, dropping what it had there.
 */
export async function saveSubscription(pool: Pool, userId: string, sub: Subscription, reminder: Reminder | null) {
  await pool.query("delete from push_subscriptions where endpoint = $1 and user_id <> $2", [sub.endpoint, userId]);
  await pool.query(
    `insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ($1, $2, $3, $4)
     on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth`,
    [sub.endpoint, userId, sub.p256dh, sub.auth],
  );
  // Keep the newest few per account; old browsers rarely say goodbye.
  await pool.query(
    `delete from push_subscriptions where user_id = $1 and endpoint not in (
       select endpoint from push_subscriptions where user_id = $1 order by created_at desc limit ${MAX_PER_USER})`,
    [userId],
  );
  if (!reminder) {
    await pool.query("delete from push_reminders where endpoint = $1", [sub.endpoint]);
    return;
  }
  // Postgres must know the zone too, or the reminder query would fail for everyone.
  await pool.query("select now() at time zone $1", [reminder.tz]);
  await pool.query(
    `insert into push_reminders (endpoint, days, minute, tz) values ($1, $2, $3, $4)
     on conflict (endpoint) do update set days = excluded.days, minute = excluded.minute, tz = excluded.tz,
       last_sent_on = case when push_reminders.minute = excluded.minute and push_reminders.tz = excluded.tz
                           then push_reminders.last_sent_on end`,
    [sub.endpoint, reminder.days, reminder.minute, reminder.tz],
  );
}

export async function removeSubscription(pool: Pool, userId: string, endpoint: string) {
  await pool.query("delete from push_subscriptions where endpoint = $1 and user_id = $2", [endpoint, userId]);
}

/** Longest rest a push is scheduled for. */
export const MAX_REST_MS = 15 * 60_000;

/** Schedules the "rest over" push for this browser, replacing any earlier one. False if the browser isn't the user's. */
export async function scheduleRest(pool: Pool, userId: string, endpoint: string, at: Date): Promise<boolean> {
  const own = await pool.query("select 1 from push_subscriptions where endpoint = $1 and user_id = $2", [endpoint, userId]);
  if (!own.rows.length) return false;
  await pool.query("delete from push_jobs where endpoint = $1 and kind = 'rest'", [endpoint]);
  const payload = { title: "Rest's over", body: "Time for your next set.", tag: "rest", url: "/" };
  await pool.query("insert into push_jobs (endpoint, kind, send_at, payload) values ($1, 'rest', $2, $3)", [
    endpoint,
    at.toISOString(),
    JSON.stringify(payload),
  ]);
  return true;
}

export async function cancelRest(pool: Pool, userId: string, endpoint: string) {
  await pool.query(
    "delete from push_jobs where kind = 'rest' and endpoint in (select endpoint from push_subscriptions where endpoint = $1 and user_id = $2)",
    [endpoint, userId],
  );
}

export interface Payload {
  title: string;
  body: string;
  tag: string;
  url: string;
}

type Sender = (sub: Subscription, payload: Payload, ttl: number) => Promise<void>;

/** Sends one push; a subscription the push service no longer knows is deleted. */
async function deliver(pool: Pool, send: Sender, sub: Subscription, payload: Payload, ttl: number) {
  try {
    await send(sub, payload, ttl);
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await pool.query("delete from push_subscriptions where endpoint = $1", [sub.endpoint]);
    else console.warn(`[push] send failed (${status ?? "network"})`);
  }
}

/** Sends every job that's due. Jobs more than a minute late are dropped: a rest alarm that late is only noise. */
export async function sendDueJobs(pool: Pool, send: Sender, now = new Date()): Promise<number> {
  const r = await pool.query(
    `delete from push_jobs where id in (
       select id from push_jobs where send_at <= $1 order by send_at limit 50 for update skip locked)
     returning endpoint, send_at, payload`,
    [now.toISOString()],
  );
  let sent = 0;
  for (const job of r.rows) {
    if (now.getTime() - new Date(job.send_at).getTime() > 60_000) continue;
    const sub = await subscription(pool, job.endpoint);
    if (!sub) continue;
    await deliver(pool, send, sub, job.payload as Payload, 60);
    sent++;
  }
  return sent;
}

async function subscription(pool: Pool, endpoint: string): Promise<Subscription | null> {
  const r = await pool.query("select endpoint, p256dh, auth from push_subscriptions where endpoint = $1", [endpoint]);
  return r.rows[0] ?? null;
}

/** A reminder goes out once on each chosen day, at its time or within the hour after (if the server was down). */
const REMINDER_WINDOW_MIN = 60;

/** Sends the reminders that are due, skipping anyone who has already trained that day. */
export async function sendDueReminders(pool: Pool, send: Sender, now = new Date()): Promise<number> {
  const r = await pool.query(
    `with due as (
       select r.endpoint, (($1::timestamptz) at time zone r.tz) as local from push_reminders r
     )
     update push_reminders r set last_sent_on = due.local::date
     from due
     where r.endpoint = due.endpoint
       and extract(dow from due.local)::smallint = any(r.days)
       and extract(hour from due.local) * 60 + extract(minute from due.local) >= r.minute
       and extract(hour from due.local) * 60 + extract(minute from due.local) < r.minute + ${REMINDER_WINDOW_MIN}
       and (r.last_sent_on is null or r.last_sent_on < due.local::date)
     returning r.endpoint, r.tz, to_char(due.local, 'YYYY-MM-DD') as day`,
    [now.toISOString()],
  );
  let sent = 0;
  for (const row of r.rows) {
    const sub = await pool.query(
      `select s.endpoint, s.p256dh, s.auth, u.data -> 'sessions' as sessions
         from push_subscriptions s left join user_state u on u.user_id = s.user_id where s.endpoint = $1`,
      [row.endpoint],
    );
    const s = sub.rows[0];
    if (!s || trainedOn(s.sessions, row.day, row.tz)) continue;
    await deliver(pool, send, s, { title: "Time to train", body: "Your workout is ready when you are.", tag: "reminder", url: "/" }, 3600);
    sent++;
  }
  return sent;
}

/** Whether any workout in the synced log started on `day` in the user's time zone. */
export function trainedOn(sessions: unknown, day: string, tz: string): boolean {
  if (!Array.isArray(sessions)) return false;
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  return sessions.some((s) => {
    const at = s && typeof s === "object" ? (s as { startedAt?: unknown; status?: unknown }) : null;
    if (!at || typeof at.startedAt !== "string" || at.status === "archived") return false;
    const d = new Date(at.startedAt);
    return !Number.isNaN(d.getTime()) && local.format(d) === day;
  });
}

function webPushSender(config: PushConfig): Sender {
  return async (sub, payload, ttl) => {
    await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
      TTL: ttl,
      urgency: payload.tag === "rest" ? "high" : "normal",
      vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
    });
  };
}

let started = false;

/** Starts sending from this server process. Called once at boot. */
export function startPushLoop(pool: Pool, config: PushConfig) {
  if (started) return;
  started = true;
  const send = webPushSender(config);
  let busy = false;
  let lastReminders = 0;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await sendDueJobs(pool, send);
      if (Date.now() - lastReminders >= 30_000) {
        lastReminders = Date.now();
        await sendDueReminders(pool, send);
      }
    } catch (e) {
      console.warn(`[push] ${(e as Error).message}`);
    } finally {
      busy = false;
    }
  };
  setInterval(tick, 3_000).unref();
}
