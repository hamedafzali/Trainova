"use client";

import { useEffect } from "react";

// Keeps the screen on during a live workout, so the phone doesn't lock between
// sets. The browser drops the lock whenever the page is hidden, so it's taken
// again when the page comes back. Browsers without the Wake Lock API (older
// iOS) simply keep their normal timeout.

type Sentinel = { release: () => Promise<void>; released?: boolean };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<Sentinel> } };

export function useWakeLock(on: boolean): void {
  useEffect(() => {
    const api = typeof navigator !== "undefined" ? (navigator as WakeLockNavigator).wakeLock : undefined;
    if (!on || !api) return;
    let lock: Sentinel | null = null;
    let live = true;
    const take = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const l = await api.request("screen");
        if (live) lock = l;
        else void l.release().catch(() => {});
      } catch {
        // Denied (battery saver, not visible): the screen keeps its normal timeout.
      }
    };
    void take();
    document.addEventListener("visibilitychange", take);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
