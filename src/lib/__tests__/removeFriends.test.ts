import { describe, expect, it } from "vitest";
import { removeFriends } from "@/lib/removeFriends";

/** A client that answers at once and takes friends off later; `deaf` ignores the first request for some. */
function client(ids: string[], late: number, deaf: string[] = []) {
  const on = new Set(ids);
  const asked = new Map<string, number>();
  return {
    on,
    asked,
    remove: async (id: string) => {
      asked.set(id, (asked.get(id) ?? 0) + 1);
      if (deaf.includes(id) && asked.get(id) === 1) return;
      setTimeout(() => on.delete(id), late);
    },
    list: async () => [...on],
  };
}
const ids = Array.from({ length: 9 }, (_, i) => `f${i}`);

describe("removeFriends", () => {
  it("counts by the list, not by the answers", async () => {
    const c = client(ids, 20);
    const seen: number[] = [];
    expect(await removeFriends(ids, { ...c, every: 5, quiet: 100, onProgress: (n) => seen.push(n) })).toBe(9);
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBe(9);
    expect([...c.asked.values()].every((n) => n === 1)).toBe(true);
  });

  it("asks again for whoever stays on the list", async () => {
    const c = client(ids, 2, ["f3", "f7"]);
    expect(await removeFriends(ids, { ...c, every: 5, quiet: 30 })).toBe(9);
    expect(c.asked.get("f3")).toBe(2);
    expect(c.asked.get("f0")).toBe(1);
  });

  it("gives up after its rounds and says how many went", async () => {
    const on = new Set(ids);
    const n = await removeFriends(ids, { remove: async (id) => void (id !== "f1" && on.delete(id)), list: async () => [...on], every: 2, quiet: 6, rounds: 2 });
    expect(n).toBe(8);
  });

  it("ends when stopped", async () => {
    let stop = false;
    const c = client(ids, 5000);
    setTimeout(() => (stop = true), 20);
    expect(await removeFriends(ids, { ...c, every: 5, quiet: 5000, stopped: () => stop })).toBe(0);
  });
});
