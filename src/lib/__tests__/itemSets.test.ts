import { recommendedBlocks } from "@/lib/itemAdvice";
import { formatDecimal } from "@/lib/format";
import { describe, expect, it } from "vitest";
import {
  addBlock,
  addItem,
  appendSets,
  changeCount,
  exportSets,
  freeTitle,
  gridItems,
  importSets,
  moveBlock,
  moveItem,
  newItemSet,
  onMap,
  removeBlock,
  removeItem,
  setSlot,
  slotKey,
  slotOf,
  toggleMap,
  type ClientItem,
} from "../itemSets";

const it_ = (id: string, count = 1) => ({ id, count });
const base = () => addBlock(addBlock(newItemSet("A"), "one", [it_("1"), it_("2"), it_("3")]), "two", [it_("4")]);
const ids = (s: ReturnType<typeof base>) => s.blocks.map((b) => b.items.map((i) => i.id).join(""));

describe("item sets", () => {
  it("gives a taken name the next free number", () => {
    const sets = [newItemSet("New"), newItemSet("New (1)")];
    expect(freeTitle(sets, "New")).toBe("New (2)");
    expect(freeTitle(sets, "New (1)")).toBe("New (2)");
    expect(freeTitle(sets, "New", sets[0]!.uid)).toBe("New");
    expect(freeTitle(sets, "Other (7)")).toBe("Other (7)");
  });

  it("moves items within and between blocks", () => {
    expect(ids(moveItem(base(), { block: 0, index: 0 }, { block: 0, at: 3 }))).toEqual(["231", "4"]);
    expect(ids(moveItem(base(), { block: 0, index: 2 }, { block: 0, at: 0 }))).toEqual(["312", "4"]);
    expect(ids(moveItem(base(), { block: 0, index: 1 }, { block: 1, at: 0 }))).toEqual(["13", "24"]);
    const same = base();
    expect(moveItem(same, { block: 0, index: 1 }, { block: 0, at: 2 })).toBe(same);
  });

  it("adds at a place, and moves blocks only inside the list", () => {
    expect(ids(addItem(base(), 0, it_("9"), 1))).toEqual(["1923", "4"]);
    expect(moveBlock(base(), 0, 1).blocks.map((b) => b.type)).toEqual(["two", "one"]);
    expect(moveBlock(base(), 0, -1).blocks.map((b) => b.type)).toEqual(["one", "two"]);
  });

  it("stacks up to the item's limit and takes the last one out", () => {
    let s = changeCount(base(), 0, 0, 1, 2);
    expect(s.blocks[0]!.items[0]!.count).toBe(2);
    expect(changeCount(s, 0, 0, 1, 2)).toBe(s);
    s = changeCount(changeCount(s, 0, 0, -1, 2), 0, 0, -1, 2);
    expect(ids(s)).toEqual(["23", "4"]);
  });

  it("frees an item's slot only when it left every block", () => {
    let s = setSlot(addItem(base(), 1, it_("1")), "1", 4);
    s = removeItem(s, 0, 0);
    expect(slotOf(s, "1")).toBe(4);
    s = removeBlock(s, 1);
    expect(slotOf(s, "1")).toBeNull();
    expect(setSlot(setSlot(s, "2", 1), "2", 3).preferredItemSlots).toEqual([{ id: "2", preferredItemSlot: 3 }]);
  });

  it("treats no map as every map", () => {
    const all = { ...base(), associatedMaps: [] };
    expect(onMap(all, 12)).toBe(true);
    expect(toggleMap(all, 12).associatedMaps).toEqual([11]);
  });

  it("reads back what it shares, and the client's other shapes", () => {
    const s = base();
    const one = importSets(exportSets([s]));
    expect(one).toHaveLength(1);
    expect(one[0]!.title).toBe("A");
    expect(one[0]!.blocks.map((b) => b.items)).toEqual(s.blocks.map((b) => b.items));
    expect(exportSets([s])).not.toContain(s.uid);
    expect(importSets(exportSets([s, s]))).toHaveLength(2);
    expect(importSets(JSON.stringify({ itemSets: [s] }))).toHaveLength(1);
    expect(importSets('{"title":"x","associatedChampions":[],"associatedMaps":[],"blocks":[{"type":"b","items":[{"id":1001,"count":0}]}]}')[0]!.blocks[0]!.items).toEqual([it_("1001")]);
  });

  it("refuses what isn't a set", () => {
    for (const bad of ["", "nope", "null", "[]", "{}", '{"title":"x"}', '{"title":"x","associatedChampions":[],"associatedMaps":[],"blocks":[{"type":"b","items":[{"id":"abc"}]}]}']) expect(importSets(bad)).toEqual([]);
  });

  it("gives added sets names of their own", () => {
    expect(appendSets([newItemSet("A")], [newItemSet("A"), newItemSet("A")]).map((s) => s.title)).toEqual(["A", "A (1)", "A (2)"]);
  });

  it("filters, searches and sorts the items", () => {
    const item = (id: number, name: string, priceTotal: number, categories: string[], more: Partial<ClientItem> = {}): ClientItem => ({
      id,
      name,
      priceTotal,
      categories,
      description: "",
      active: false,
      inStore: true,
      from: [],
      to: [],
      maxStacks: 1,
      requiredChampion: "",
      requiredAlly: "",
      displayInItemSets: true,
      iconPath: "",
      ...more,
    });
    const items = [item(1, "Kılıç", 300, ["Damage"]), item(2, "Asa", 100, ["SpellDamage"], { description: "<b>büyü</b>" }), item(3, "Pençe", 200, ["Damage", "SpellVamp"]), item(4, "Eski", 1, ["Damage"], { inStore: false })];
    const run = (o: Partial<Parameters<typeof gridItems>[1]>) => gridItems(items, { query: "", filters: [], sort: "gold_asc", locale: "tr", ...o }).map((i) => i.id);
    expect(run({})).toEqual([2, 3, 1]);
    expect(run({ sort: "name_desc" })).toEqual([3, 1, 2]);
    expect(run({ filters: ["Damage", "LifeSteal"] })).toEqual([3]);
    expect(run({ query: "KILIÇ" })).toEqual([1]);
    expect(run({ query: "büyü" })).toEqual([2]);
  });

  it("names the item slots by their keys", () => {
    expect(slotKey("[1]", 0)).toBe("1");
    expect(slotKey("[Shift][q],[<Unbound>]", 0)).toBe("q");
    expect(slotKey("[<Unbound>]", 3)).toBe("5");
    expect(slotKey(undefined, 5)).toBe("7");
    expect(slotKey("[Button 4]", 1)).toBe("MB4");
  });
});

describe("recommendedBlocks", () => {
  const o = (value: number[], play: number, win: number, pickRate: number) => ({ value, play, win, pickRate });
  const labels = { starter: "S", core: "C", boots: "B", others: "O", late: "L", rate: (n: string) => `${n}%` };
  it("makes the blocks best first, each item once, without what the shop no longer has", () => {
    const blocks = recommendedBlocks(
      {
        starter: [o([1055, 2003, 2003], 5000, 2600, 0.8)],
        core: [o([1, 2, 3], 5000, 2750, 0.5), o([1, 2, 4], 2000, 1000, 0.2), o([1, 99, 5], 1000, 480, 0.1)],
        boots: [o([3006], 6000, 3100, 0.9), o([3047], 500, 240, 0.05)],
        lastItems: [o([4], 900, 500, 0.1), o([6], 900, 490, 0.1), o([7], 900, 450, 0.1)],
      },
      (id) => id !== 99,
      labels,
    );
    expect(blocks.map((b) => [b.type, b.items.map((i) => `${i.id}x${i.count}`).join(" ")])).toEqual([
      ["S", "1055x1 2003x2"],
      [`C (${formatDecimal(55, 1)}%)`, "1x1 2x1 3x1"],
      ["B", "3006x1 3047x1"],
      ["O", "4x1 5x1"],
      ["L", "6x1 7x1"],
    ]);
  });
  it("has no empty blocks", () => {
    expect(recommendedBlocks({ starter: [], core: [], boots: [], lastItems: [] }, () => true, labels)).toEqual([]);
  });
});
