// zustand's persist, plus a registry of the stores that use it, so a store can be read again
// from localStorage when something else wrote it: in client mode the UI inside the client
// changes settings, and the Hexcore app (which runs the automation) takes them over here.
import { persist as zustandPersist } from "zustand/middleware";
import type { StoreApi } from "zustand";

const stores = new Map<string, StoreApi<unknown> & { persist?: { rehydrate: () => unknown } }>();

export const persist = ((config: Parameters<typeof zustandPersist>[0], options: Parameters<typeof zustandPersist>[1]) => {
  const creator = zustandPersist(config, options);
  return (set: never, get: never, api: StoreApi<unknown>) => {
    const state = (creator as (...a: unknown[]) => unknown)(set, get, api);
    stores.set(options.name, api as never);
    return state;
  };
}) as unknown as typeof zustandPersist;

/** Reads the store saved under this localStorage key again, if there is one. */
export function rehydrateStore(key: string) {
  void stores.get(key)?.persist?.rehydrate();
}
