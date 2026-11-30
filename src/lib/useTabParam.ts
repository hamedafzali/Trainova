"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * The active tab, kept in `?tab=` so a tab can be linked to and survives a
 * reload. The default tab leaves the URL clean. Writes use
 * history.replaceState, so switching tabs adds no history entry and makes no
 * server request. The tab itself is local state: useSearchParams doesn't
 * reliably pick up a replaceState, which left the old tab on screen.
 */
export function useTabParam<K extends string>(keys: readonly K[], fallback: K): [K, (k: K) => void] {
  const params = useSearchParams();
  const raw = params.get("tab");
  const fromUrl = keys.includes(raw as K) ? (raw as K) : fallback;
  const [tab, setLocal] = useState<K>(fromUrl);
  // A real navigation (a link to ?tab=…) still wins.
  useEffect(() => setLocal(fromUrl), [fromUrl]);
  const setTab = useCallback(
    (k: K) => {
      setLocal(k);
      const url = new URL(window.location.href);
      if (k === fallback) url.searchParams.delete("tab");
      else url.searchParams.set("tab", k);
      window.history.replaceState(window.history.state, "", url);
    },
    [fallback],
  );
  return [tab, setTab];
}
