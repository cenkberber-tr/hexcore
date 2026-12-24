import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = new Map<string, string>();
const localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) };
// zustand's persist looks for it on the window.
vi.stubGlobal("window", { localStorage });
// What the Rust side answers on this computer.
const rust = vi.hoisted(() => ({ status: { license: null as unknown, admin: false } }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => rust.status }));
vi.mock("@/lib/lcu", () => ({ isTauri: () => true }));
vi.mock("@/stores/settings", () => ({ useSettings: () => undefined }));

const KEY = "hexcore.premium";
const forged = JSON.stringify({ state: { license: { id: "X", name: "me", lastDay: null }, admin: true, viewAs: "premium", tiers: { backup: "free" }, issued: [] }, version: 1 });

async function fresh() {
  vi.resetModules();
  const { usePremium, hasFeature } = await import("@/stores/premium");
  const { rehydrateStore } = await import("@/stores/persist");
  return { usePremium, hasFeature, rehydrateStore };
}

describe("premium store", () => {
  beforeEach(() => {
    saved.clear();
    rust.status = { license: null, admin: false };
  });
  it("opens nothing for an edited store, at the start or while running", async () => {
    saved.set(KEY, forged);
    const { usePremium, hasFeature, rehydrateStore } = await fresh();
    expect([usePremium.getState().admin, hasFeature("backup")]).toEqual([false, false]);
    await usePremium.getState().refresh();
    saved.set(KEY, forged);
    rehydrateStore(KEY);
    expect([usePremium.getState().admin, usePremium.getState().license, hasFeature("backup")]).toEqual([false, null, false]);
  });
  it("keeps a real code open when the UI inside the client saves the store", async () => {
    rust.status = { license: { id: "A1", name: "Ali", lastDay: null }, admin: false };
    const { usePremium, hasFeature, rehydrateStore } = await fresh();
    await usePremium.getState().refresh();
    expect(hasFeature("themes")).toBe(true);
    // What serveClientUi does with every store the client's UI writes (lib/clientBridge.ts).
    rehydrateStore(KEY);
    expect(hasFeature("themes")).toBe(true);
  });
  it("keeps the maintainer's computer admin the same way, and never saves either", async () => {
    rust.status = { license: null, admin: true };
    const { usePremium, rehydrateStore } = await fresh();
    await usePremium.getState().refresh();
    usePremium.getState().setViewAs("free");
    rehydrateStore(KEY);
    expect([usePremium.getState().admin, usePremium.getState().viewAs]).toEqual([true, "free"]);
    expect(Object.keys(JSON.parse(saved.get(KEY)!).state).sort()).toEqual(["issued", "tiers", "viewAs"]);
  });
});
