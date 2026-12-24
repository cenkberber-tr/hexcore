// IndexedDB and localStorage in memory, as much of them as the stores use.
import { vi } from "vitest";

export function installFakeStorage() {
  const stores = new Map<string, Map<string, unknown>>();
  const storage = new Map<string, string>();
  let initialized = false;

  const db = {
    createObjectStore(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
    },
    transaction(name: string) {
      const map = stores.get(name) ?? new Map<string, unknown>();
      stores.set(name, map);
      return {
        objectStore() {
          return {
            get(key: string) {
              const req: { result?: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                req.result = map.get(key);
                req.onsuccess?.();
              });
              return req;
            },
            put(value: unknown, key: string) {
              map.set(key, value);
            },
            delete(key: string) {
              map.delete(key);
            },
            clear() {
              map.clear();
            },
          };
        },
      };
    },
  };

  const fakeIndexedDB = {
    open() {
      const req: {
        result: typeof db;
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
      } = {
        result: db,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      queueMicrotask(() => {
        if (!initialized) {
          initialized = true;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };

  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
    },
  };

  vi.stubGlobal("indexedDB", fakeIndexedDB);
  vi.stubGlobal("window", fakeWindow);

  return { stores, storage };
}
