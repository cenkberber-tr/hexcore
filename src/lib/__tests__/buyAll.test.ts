import { afterEach, beforeEach, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ money: 1000, bought: [] as number[], answer: (_id: number): "ok" | "refuse" | "silence" | "silent-ok" => "ok" }));
vi.mock("../lcu", () => {
  class LcuError extends Error {
    constructor(message: string, public status?: number) {
      super(message);
    }
  }
  const get = async () => ({ RP: client.money, lol_blue_essence: 0, lol_mythic_essence: 0 });
  const post = async (_path: string, body: { items: { itemKey: { itemId: number } }[] }) => {
    const id = body.items[0]!.itemKey.itemId;
    const a = client.answer(id);
    if (a === "ok" || a === "silent-ok") {
      client.money -= 10;
      client.bought.push(id);
    }
    if (a === "refuse") throw new LcuError("no", 400);
    if (a !== "ok") throw "The client did not answer";
  };
  return { LcuError, isTauri: () => false, lcu: { get, post } };
});

import { buyAll, type CartLine } from "../store";

const line = (itemId: number) => ({ currency: "RP", price: 10, item: { key: `S${itemId}`, itemId, inventoryType: "CHAMPION_SKIN", subInventoryType: "", category: "CHAMPION_SKIN", prices: { RP: 10 } } }) as unknown as CartLine;
const lines = (n: number) => Array.from({ length: n }, (_, i) => line(i + 1));
async function run(n: number, stop: () => boolean = () => false) {
  const told: number[] = [];
  const failed: number[] = [];
  const p = buyAll(lines(n), (l, e) => void (e && failed.push(l.item.itemId)), stop, { item: (l) => told.push(l.item.itemId) });
  await vi.runAllTimersAsync();
  return { end: await p, told, failed };
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(client, { money: 1000, bought: [], answer: () => "ok" });
});
afterEach(() => void vi.useRealTimers());

it("buys every item once, and says which one it is at", async () => {
  const r = await run(20);
  expect(r.end).toBe("done");
  expect(client.bought).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  expect(r.told).toEqual(client.bought);
});
it("goes on after a refusal, and stops where it is told", async () => {
  client.answer = (id) => (id === 2 ? "refuse" : "ok");
  expect(await run(4)).toMatchObject({ end: "done", failed: [2] });
  client.bought = [];
  expect((await run(10, () => client.bought.length >= 3)).end).toBe("stopped");
  expect(client.bought).toEqual([1, 3, 4]);
});
it("never sends a purchase without an answer again: the wallet tells", async () => {
  client.answer = (id) => (id === 2 ? "silent-ok" : "ok");
  expect(await run(3)).toMatchObject({ end: "done", failed: [] });
  expect(client.bought).toEqual([1, 2, 3]);
  Object.assign(client, { bought: [], answer: (id: number) => (id === 2 ? "silence" : "ok") });
  expect(await run(3)).toMatchObject({ end: "unclear", failed: [2] });
  expect(client.bought).toEqual([1]);
});
