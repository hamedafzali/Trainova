"use client";

import { useCallback, useEffect, useState } from "react";

// Asking the browser to keep this site's storage. Without it, a browser may
// clear localStorage under storage pressure, and Safari clears it for sites
// left unused for weeks (unless the app is on the Home Screen). Chrome and
// Safari answer without asking the person; Firefox shows a prompt, so this is
// only asked once there is something worth keeping.

export type DurableState = "kept" | "not-kept" | "unsupported" | "unknown";

function api(): StorageManager | null {
  return typeof navigator !== "undefined" && navigator.storage && typeof navigator.storage.persist === "function"
    ? navigator.storage
    : null;
}

export async function storageKept(): Promise<DurableState> {
  const s = api();
  if (!s || typeof s.persisted !== "function") return "unsupported";
  try {
    return (await s.persisted()) ? "kept" : "not-kept";
  } catch {
    return "unknown";
  }
}

/** Asks the browser to keep this site's data; resolves to where that stands now. */
export async function keepStorage(): Promise<DurableState> {
  const s = api();
  if (!s) return "unsupported";
  try {
    return (await s.persist()) ? "kept" : "not-kept";
  } catch {
    return "unknown";
  }
}

/** Where durable storage stands, plus a way to ask for it. `ask` only asks when there's something to keep. */
export function useDurableStorage(ask = false): [DurableState, () => Promise<void>] {
  const [state, setState] = useState<DurableState>("unknown");
  useEffect(() => {
    let live = true;
    (async () => {
      let st = await storageKept();
      if (ask && st === "not-kept") st = await keepStorage();
      if (live) setState(st);
    })();
    return () => {
      live = false;
    };
  }, [ask]);
  const request = useCallback(async () => setState(await keepStorage()), []);
  return [state, request];
}
