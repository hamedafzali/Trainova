"use client";

import { useEffect } from "react";
import { listenForInstall } from "@/lib/install";
import { watchRestForPush } from "@/lib/push";

/** Registers the offline service worker once on the client, listens for the install prompt, and hands a running rest to web push when the app is hidden. */
export function ServiceWorker() {
  useEffect(() => {
    listenForInstall();
    watchRestForPush();
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline support is best-effort */
    });
  }, []);
  return null;
}
