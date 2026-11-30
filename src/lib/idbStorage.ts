import type { StateStorage } from "zustand/middleware";

// The store's storage on the web: IndexedDB, which has room for years of sets (localStorage tops out around 5 MB).
//
// - First read: if IndexedDB has nothing yet, the copy in localStorage moves over, and the localStorage copy is
//   removed only once IndexedDB has it.
// - Writes before the first read are ignored. Anything written then is the empty starting state, which the read
//   would replace anyway, and ignoring it means it can never overwrite the saved log.
// - If IndexedDB can't be opened (some private modes, blocked storage), everything stays in localStorage.
// - A failed write (storage full) is logged; the previous save stays intact.
// - Every request goes through one queue, in the order it was made, so a read never sees an older write's result
//   out of order.

const DB = "trainova";
const STORE = "kv";

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function openDb(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = idb.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
}

function local(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function createIdbStorage(idb: IDBFactory): StateStorage {
  let db: Promise<IDBDatabase | null> | null = null;
  const conn = () => (db ??= openDb(idb).catch(() => null));
  const loaded = new Set<string>();
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T,>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  };

  const put = async (d: IDBDatabase, name: string, value: string) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, name);
    await done(tx);
  };

  return {
    getItem: (name) =>
      enqueue(async () => {
        const d = await conn();
        const ls = local();
        if (!d) {
          loaded.add(name);
          return ls?.getItem(name) ?? null;
        }
        let stored: string | undefined;
        try {
          stored = (await request(d.transaction(STORE, "readonly").objectStore(STORE).get(name))) as string | undefined;
        } catch {
          // IndexedDB opened but can't be read: use localStorage from now on.
          db = Promise.resolve(null);
          loaded.add(name);
          return ls?.getItem(name) ?? null;
        }
        loaded.add(name);
        if (stored !== undefined) return stored;
        const legacy = ls?.getItem(name) ?? null;
        if (legacy !== null) {
          try {
            await put(d, name, legacy);
            ls?.removeItem(name);
          } catch {
            /* keep the localStorage copy */
          }
        }
        return legacy;
      }),
    setItem: (name, value) =>
      enqueue(async () => {
        if (!loaded.has(name)) return;
        const d = await conn();
        if (!d) return local()?.setItem(name, value);
        // No localStorage fallback here: the next read would still find the older IndexedDB copy.
        await put(d, name, value).catch((e) => console.warn("Saving failed:", e));
      }),
    removeItem: (name) =>
      enqueue(async () => {
        const d = await conn();
        if (d) {
          const tx = d.transaction(STORE, "readwrite");
          tx.objectStore(STORE).delete(name);
          await done(tx).catch(() => undefined);
        }
        local()?.removeItem(name);
      }),
  };
}
