"use client";

import { useEffect, useState } from "react";
import { useRestTimer } from "./restTimer";

// Web push on this browser: "rest's over" while the app is in the background, and workout reminders.
//
// - Accounts only: the server sends the pushes, so it has to know whose browser this is.
// - iOS only delivers web push to an app added to the Home Screen.
// - What this browser has turned on lives in localStorage; the server keeps its own copy with the subscription, and
//   `syncPush` sends it again on every visit to Profile, which also repairs a subscription the server dropped.

const KEY = "trainova-push";

export interface ReminderPrefs {
  days: number[]; // 0 = Sunday
  minute: number; // minutes after midnight
}

export interface PushPrefs {
  endpoint: string;
  rest: boolean;
  reminder: ReminderPrefs | null;
}

export type PushSupport = "unsupported" | "install-first" | "blocked" | "ready";

function readPrefs(): PushPrefs | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && typeof v.endpoint === "string" ? v : null;
  } catch {
    return null;
  }
}

function writePrefs(p: PushPrefs | null) {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (ios && !standalone) return "install-first";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return "ready";
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  // The worker is only registered in production builds; don't wait forever in dev.
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
}

async function send(path: string, method: "POST" | "DELETE", body: unknown, keepalive = false): Promise<Response> {
  return fetch(path, { method, keepalive, credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

function reminderBody(r: ReminderPrefs | null) {
  return r ? { ...r, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } : null;
}

/** Asks for permission, subscribes, and saves `prefs` on the server. Throws a message to show on failure. */
export async function enablePush(prefs: Omit<PushPrefs, "endpoint">): Promise<PushPrefs> {
  const keyRes = await fetch("/api/push/key");
  if (!keyRes.ok) throw new Error("Notifications aren't available on this server yet.");
  const { publicKey } = (await keyRes.json()) as { publicKey: string };
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked. Allow them in your settings.");
  const reg = await registration();
  if (!reg) throw new Error("Notifications need the installed app.");
  let sub: PushSubscription;
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
  } catch {
    throw new Error("This browser couldn't sign up for notifications. Try again later.");
  }
  const res = await send("/api/push/subscription", "POST", { subscription: sub.toJSON(), reminder: reminderBody(prefs.reminder) });
  if (!res.ok) throw new Error("Couldn't turn on notifications. Try again.");
  const saved = { ...prefs, endpoint: sub.endpoint };
  writePrefs(saved);
  return saved;
}

/** Saves changed preferences for a browser that's already subscribed. */
export async function updatePush(prefs: PushPrefs): Promise<PushPrefs> {
  if (!prefs.rest && !prefs.reminder) {
    await disablePush();
    return prefs;
  }
  return enablePush(prefs);
}

/** Unsubscribes this browser. */
export async function disablePush() {
  const prefs = readPrefs();
  if (!prefs) return;
  writePrefs(null);
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  await sub?.unsubscribe().catch(() => undefined);
  await send("/api/push/subscription", "DELETE", { endpoint: prefs.endpoint }).catch(() => undefined);
}

/** Re-sends this browser's subscription; a stale one (keys rotated, server dropped it) is replaced. */
export async function syncPush(): Promise<PushPrefs | null> {
  const prefs = readPrefs();
  if (!prefs || pushSupport() !== "ready" || Notification.permission !== "granted") return prefs;
  try {
    return await enablePush(prefs);
  } catch {
    return prefs;
  }
}

/** This browser's notification settings, null when off. */
export function usePushPrefs(): [PushPrefs | null, (p: PushPrefs | null) => void] {
  const [prefs, setPrefs] = useState<PushPrefs | null>(null);
  useEffect(() => {
    setPrefs(readPrefs());
    void syncPush().then(setPrefs);
  }, []);
  return [prefs, setPrefs];
}

let watching = false;

/**
 * While a rest is running and the app goes to the background, ask the server to push when it ends; coming back
 * cancels it (the timer on screen takes over). Call once on the client.
 */
export function watchRestForPush() {
  if (watching || typeof document === "undefined") return;
  watching = true;
  let scheduled: string | null = null;
  document.addEventListener("visibilitychange", () => {
    const prefs = readPrefs();
    if (document.visibilityState === "hidden") {
      const endsAt = useRestTimer.getState().endsAt;
      if (!prefs?.rest || !endsAt || endsAt - Date.now() < 3000) return;
      scheduled = prefs.endpoint;
      void send("/api/push/rest", "POST", { endpoint: prefs.endpoint, at: endsAt }, true).catch(() => undefined);
    } else if (scheduled) {
      const endpoint = scheduled;
      scheduled = null;
      void send("/api/push/rest", "DELETE", { endpoint }, true).catch(() => undefined);
    }
  });
}
