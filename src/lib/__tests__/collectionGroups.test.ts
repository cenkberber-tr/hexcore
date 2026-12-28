import { describe, expect, it } from "vitest";
import { filterItems, groupItems, layoutRows, sortFor, type GroupItem, type GroupLabels } from "../collectionGroups";

const labels: GroupLabels = { purchased: (y) => `P${y}`, released: (y) => `R${y}`, others: "Others", tier: (r) => `T${r}`, locale: "en" };
const item = (id: number, o: Partial<GroupItem> = {}): GroupItem => ({ id, name: `Item ${id}`, owned: false, bought: 0, released: 0, year: 0, available: false, rarity: 0, ...o });
const shape = (g: ReturnType<typeof groupItems>) => g.map((x) => [x.title, x.items.map((i) => i.id)]);

describe("collection groups", () => {
  it("keeps the sort only where the group has it", () => {
    expect(sortFor("wards", "all", "released")).toBe("alpha");
    expect(sortFor("icons", "set", "owned")).toBe("owned");
    expect(sortFor("wards", "champion", "x")).toBe("acquired");
  });

  it("filters: owned, then available, then everything", () => {
    const all = [item(1, { owned: true }), item(2, { available: true }), item(3)];
    const ids = (u: boolean, x: boolean) => filterItems(all, "", u, x).map((i) => i.id);
    expect(ids(false, true)).toEqual([1]);
    expect(ids(true, false)).toEqual([1, 2]);
    expect(ids(true, true)).toEqual([1, 2, 3]);
    expect(filterItems([item(1, { owned: true, champion: { id: 1, name: "Annie" } })], "ann", false, false)).toHaveLength(1);
  });

  it("groups by purchase year, newest first, undated last", () => {
    const at = (y: number) => new Date(y, 5, 1).getTime();
    const g = groupItems([item(1, { bought: 0 }), item(2, { bought: at(2024) }), item(3, { bought: at(2026) })], "mine", "acquired", labels);
    expect(shape(g)).toEqual([["P2026", [3]], ["P2024", [2]], ["Others", [1]]]);
  });

  it("groups by tier, rarest first, owned first inside", () => {
    const g = groupItems([item(1), item(2, { rarity: 4 }), item(3, { rarity: 4, owned: true })], "tier", "tier", labels);
    expect(shape(g)).toEqual([["T4", [3, 2]], ["T0", [1]]]);
    expect(g[0]).toMatchObject({ tier: 4, owned: 1, total: 2 });
  });

  it("sorts sets and leaves out icons with none", () => {
    const list = [item(1, { set: "A" }), item(2, { set: "B", owned: true }), item(3, { set: "B" }), item(4, { set: "C", owned: true }), item(5), item(6, { set: "E", esports: true })];
    expect(groupItems(list, "set", "owned", labels).map((g) => g.title)).toEqual(["B", "C", "A"]);
    expect(groupItems(list, "set", "complete", labels).map((g) => g.title)).toEqual(["C", "B", "A"]);
    expect(groupItems([item(7, { set: null })], "set", "alpha", labels)[0]!.title).toBe("Others");
  });

  it("puts chromas under their skin, inside the set", () => {
    const g = groupItems([item(1, { set: "S", parent: "Skin X" }), item(2, { set: "S", parent: "Skin Y" })], "set", "alpha", labels);
    expect(g.map((x) => [x.title, x.major, x.items.length, x.total])).toEqual([["S", true, 0, 2], ["Skin X", false, 1, 1], ["Skin Y", false, 1, 1]]);
  });

  it("orders champions by mastery, those without last", () => {
    const of = (id: number, name: string) => item(id, { champion: { id, name } });
    expect(groupItems([of(1, "Annie"), of(2, "Olaf"), of(3, "Zed")], "champion", "mastery", labels, [3, 2]).map((g) => g.title)).toEqual(["Zed", "Olaf", "Annie"]);
  });

  it("places rows", () => {
    const g = groupItems([1, 2, 3].map((n) => item(n, { name: "x" + n })), "all", "alpha", labels);
    const { rows, height } = layoutRows(g, 2, 100, 48);
    expect(rows.map((r) => r.top)).toEqual([0, 48, 148]);
    expect(height).toBe(248);
  });

  it("heads each universe with its story, its sets under it, and leaves out those with none", () => {
    const g = groupItems([item(1, { set: "S", universe: { name: "Star Guardian", description: "Stars" } }), item(2, { set: "X" })], "set", "universe", labels);
    expect(g.map((x) => [x.title, x.note])).toEqual([["Star Guardian", "Stars"], ["S", undefined]]);
  });

  it("puts the favorites first, also those you don't have", () => {
    const list = [item(1, { name: "A", owned: true }), item(2, { name: "B", owned: true }), item(3, { name: "C" }), item(4, { name: "D" })];
    const starred = new Set([2, 3]);
    const shown = filterItems(list, "", false, false, starred);
    const g = groupItems(shown, "favorites", "alpha", { ...labels, favorites: "Favorites" }, [], starred);
    expect(g.map((x) => [x.title, x.items.map((i) => i.id)])).toEqual([["Favorites", [2, 3]], ["Others", [1]]]);
    expect(groupItems(filterItems(list, "", false, false), "favorites", "alpha", labels).map((x) => x.key)).toEqual(["others"]);
  });
});
