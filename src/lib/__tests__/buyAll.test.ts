import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lcu, LcuError } from "../lcu";
import { buyAll, type StoreCategory, type StoreItem } from "../store";

const line = (key: string, category: StoreCategory = "WARD_SKIN", quantity = 1) => ({
  item: { key, itemId: 1, name: key, category, inventoryType: category, stackable: quantity > 1, prices: { IP: 100 } } as unknown as StoreItem,
  currency: "IP" as const,
  price: 100,
  quantity,
});

describe("buying what is in the cart", () => {
  let balance = 1000;
  let sentAt: number[] = [];
  let walletMs = 5;
  let answer: (n: number) => void = () => {};
  const bought: string[] = [];
  const failed: string[] = [];
  const run = async (lines: ReturnType<typeof line>[], stop?: () => boolean) => {
    const end = buyAll(lines, (l, e) => (e ? failed : bought).push(l.item.name), stop);
    await vi.runAllTimersAsync();
    return end;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    balance = 1000;
    sentAt = [];
    walletMs = 5;
    bought.length = failed.length = 0;
    answer = () => void (balance -= 100);
    vi.spyOn(lcu, "get").mockImplementation((async () => {
      await new Promise((r) => setTimeout(r, walletMs));
      return { lol_blue_essence: balance };
    }) as never);
    vi.spyOn(lcu, "post").mockImplementation((async () => {
      sentAt.push(Date.now());
      answer(sentAt.length);
    }) as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("pauses between purchases, one unit at a time", async () => {
    expect(await run([line("a"), line("b", "WARD_SKIN", 2)])).toBe("done");
    expect(bought).toEqual(["a", "b", "b"]);
    expect(sentAt[1]! - sentAt[0]!).toBeGreaterThanOrEqual(1500);
    expect(sentAt[2]! - sentAt[1]!).toBeGreaterThanOrEqual(1500);
  });
  it("stops sending while the client is slow to answer", async () => {
    walletMs = 3000;
    expect(await run([line("a"), line("b")])).toBe("behind");
    expect(sentAt).toHaveLength(1);
  });
  it("buys a champion before its skin and chroma", async () => {
    await run([line("chroma", "RECOLOR"), line("skin", "CHAMPION_SKIN"), line("champion", "CHAMPION")]);
    expect(bought).toEqual(["champion", "skin", "chroma"]);
  });
  it("goes on after a refusal", async () => {
    answer = (n) => {
      if (n === 1) throw new LcuError("no", 400, {});
      balance -= 100;
    };
    expect(await run([line("a"), line("b")])).toBe("done");
    expect([failed, bought]).toEqual([["a"], ["b"]]);
  });
  it("counts a purchase without an answer as bought when the wallet says so", async () => {
    answer = (n) => {
      balance -= 100;
      if (n === 1) throw new Error("timeout");
    };
    expect(await run([line("a"), line("b")])).toBe("done");
    expect(bought).toEqual(["a", "b"]);
    expect(sentAt).toHaveLength(2);
  });
  it("never sends again when it can't tell", async () => {
    answer = () => {
      throw new Error("timeout");
    };
    expect(await run([line("a", "WARD_SKIN", 3), line("b")])).toBe("unclear");
    expect(sentAt).toHaveLength(1);
  });
  it("stops when asked to", async () => {
    expect(await run([line("a"), line("b")], () => sentAt.length === 1)).toBe("stopped");
    expect(bought).toEqual(["a"]);
  });
});
