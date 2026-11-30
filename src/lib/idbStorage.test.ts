import { beforeEach, describe, expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createIdbStorage } from "./idbStorage";

const KEY = "trainova-2026-06";
let idb: IDBFactory;

beforeEach(() => {
  idb = new IDBFactory();
  localStorage.clear();
});

describe("IndexedDB store storage", () => {
  it("moves the localStorage copy over on first read, then drops it", async () => {
    localStorage.setItem(KEY, '{"state":{"sets":[1]}}');
    const s = createIdbStorage(idb);
    expect(await s.getItem(KEY)).toBe('{"state":{"sets":[1]}}');
    expect(localStorage.getItem(KEY)).toBeNull();
    // A fresh page load reads it from IndexedDB.
    expect(await createIdbStorage(idb).getItem(KEY)).toBe('{"state":{"sets":[1]}}');
  });

  it("ignores writes made before the first read", async () => {
    localStorage.setItem(KEY, "saved");
    const s = createIdbStorage(idb);
    await s.setItem(KEY, "empty seed");
    expect(await s.getItem(KEY)).toBe("saved");
  });

  it("keeps writes in order and survives a reload", async () => {
    const s = createIdbStorage(idb);
    expect(await s.getItem(KEY)).toBeNull();
    void s.setItem(KEY, "a");
    void s.setItem(KEY, "b");
    expect(await s.getItem(KEY)).toBe("b");
    expect(await createIdbStorage(idb).getItem(KEY)).toBe("b");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("removes from both places", async () => {
    const s = createIdbStorage(idb);
    await s.getItem(KEY);
    await s.setItem(KEY, "x");
    localStorage.setItem(KEY, "old");
    await s.removeItem(KEY);
    expect(await createIdbStorage(idb).getItem(KEY)).toBeNull();
  });

  it("stays on localStorage when IndexedDB can't be opened", async () => {
    const broken = {
      open: () => {
        const r = {} as IDBOpenDBRequest & { error: Error };
        queueMicrotask(() => {
          Object.defineProperty(r, "error", { value: new Error("denied") });
          r.onerror?.(new Event("error"));
        });
        return r;
      },
    } as unknown as IDBFactory;
    localStorage.setItem(KEY, "saved");
    const s = createIdbStorage(broken);
    expect(await s.getItem(KEY)).toBe("saved");
    await s.setItem(KEY, "newer");
    expect(localStorage.getItem(KEY)).toBe("newer");
  });
});
