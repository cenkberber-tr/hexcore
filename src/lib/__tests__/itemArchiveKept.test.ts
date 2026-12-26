// The list of removed items is kept only when no patch it needs was missing.
import { afterEach, expect, it, vi } from "vitest";
import { removedItems } from "../itemArchive";

const kept = new Map<string, unknown>();
const later = (result?: unknown) => {
  const req = { result, onsuccess: null as null | (() => void) };
  queueMicrotask(() => req.onsuccess?.());
  return req;
};
const store = { get: (k: string) => later(kept.get(k)), put: (v: unknown, k: string) => void kept.set(k, v), openCursor: () => later(null) };
vi.stubGlobal("indexedDB", { open: () => later({ transaction: () => ({ objectStore: () => store }) }) });
vi.stubGlobal("IDBKeyRange", { bound: () => null });
afterEach(() => kept.clear());

const item = (name: string) => ({ name, description: "", tags: [], maps: { "11": true }, gold: { base: 0, total: 1000, sell: 700, purchasable: true } });
const files: Record<string, unknown> = { "16.2.1": { "1": item("New") }, "16.1.1": { "1": item("New"), "2": item("Gone") } };
const answer = (broken: string, status: number) =>
  vi.stubGlobal("fetch", async (url: string) => {
    const v = url.split("/cdn/")[1]!.split("/")[0]!;
    if (v === broken && !status) throw new TypeError("Failed to fetch");
    return v === broken ? { ok: false, status } : { ok: true, status: 200, json: async () => ({ data: files[v] }) };
  });
const versions = ["16.2.1", "16.1.1", "15.24.1"];
const list = () => [...kept.keys()].filter((k) => k.startsWith("removed"));

it.each([
  ["a patch didn't come", 0, 0],
  ["the server failed", 500, 0],
  ["a patch has no file at all", 403, 1],
])("%s", async (_name, status, saved) => {
  answer("15.24.1", status);
  expect((await removedItems(versions, "en_US", ["New"])).map((i) => i.item.name)).toEqual(["Gone"]);
  expect(list()).toHaveLength(saved);
});
