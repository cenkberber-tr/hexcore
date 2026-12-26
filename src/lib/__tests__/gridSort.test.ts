import { afterEach, beforeEach, expect, it, vi } from "vitest";

const saved = new Map<string, string>();
beforeEach(() => {
  saved.clear();
  vi.resetModules();
  const localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", { localStorage });
});
afterEach(() => vi.unstubAllGlobals());

const start = async () => (await import("@/stores/gridSort")).useGridSort;

it("keeps the grid's order after a restart", async () => {
  expect((await start()).getState().sort).toBe("recommended");
  (await start()).getState().setSort("name");
  vi.resetModules();
  expect((await start()).getState().sort).toBe("name");
});

it("takes a saved order it doesn't know for none", async () => {
  saved.set("hexcore.grid-sort", JSON.stringify({ state: { sort: "price" }, version: 1 }));
  expect((await start()).getState().sort).toBe("recommended");
});
