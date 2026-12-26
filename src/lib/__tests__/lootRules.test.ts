import { describe, expect, it } from "vitest";
import {
  blockerOf, chancePercent, contentsOf, craftBody, craftCount, fillShare, fillSlots, limitPicks, massBatches, massBody, massProposal, openMultiple, pickEssence, pickTotal, sortLoot, splitMass, trackState,
  type LootOdds, type OddsNode,
} from "@/lib/lootRules";
import type { LootItem, LootRecipe } from "@/lib/types";

const item = (lootId: string, more: Partial<LootItem> = {}): LootItem =>
  ({ lootId, lootName: lootId, type: "SKIN_RENTAL", displayCategories: "SKIN", count: 1, rarity: "DEFAULT", itemDesc: lootId, localizedName: "", disenchantValue: 0, disenchantLootName: "", disenchantRecipeName: "", upgradeEssenceValue: 0, value: 0, tilePath: "", isRental: true, tags: "", ...more }) as LootItem;
const recipe = (type: string, slots: [string[], number][], more: Partial<LootRecipe> = {}): LootRecipe => ({ recipeName: "R", type, slots: slots.map(([lootIds, quantity]) => ({ lootIds, quantity })), ...more });
const bag = (...items: LootItem[]) => new Map(items.map((i) => [i.lootId, i]));
const name = (i: LootItem) => i.itemDesc;

describe("recipes", () => {
  it("fills an upgrade with the shard and its essence", () => {
    const shard = item("S");
    const fills = fillSlots(recipe("UPGRADE", [[["S"], 1], [["CURRENCY_cosmetic"], 1520]]), shard, bag(shard, item("CURRENCY_cosmetic", { count: 760 })));
    expect(craftBody(fills)).toEqual(["S", "CURRENCY_cosmetic"]);
    expect(craftCount(fills)).toBe(0);
    expect(fillShare(fills)).toBe(0.75);
    expect(blockerOf(recipe("UPGRADE", []), shard, fills)).toEqual({ kind: "missing", lootId: "CURRENCY_cosmetic", short: 760 });
  });
  it("crafts a material recipe as often as the material allows", () => {
    const frag = item("MATERIAL_key_fragment", { type: "MATERIAL", count: 10 });
    const fills = fillSlots(recipe("FORGE", [[["MATERIAL_key_fragment"], 3]]), frag, bag(frag));
    expect(craftCount(fills)).toBe(3);
  });
  it("leaves a key slot empty when no key is owned", () => {
    const chest = item("CHEST_generic", { type: "CHEST", count: 2 });
    const r = recipe("OPEN", [[["CHEST_generic"], 1], [[], 1]]);
    const fills = fillSlots(r, chest, bag(chest));
    expect(craftCount(fills)).toBe(0);
    expect(blockerOf(r, chest, fills)).toEqual({ kind: "empty" });
  });
  it("waits for a choice between several candidates, and takes it", () => {
    const token = item("TOKEN");
    const r = recipe("FORGE", [[["TOKEN"], 1], [["A", "B"], 1]]);
    const inv = bag(token, item("A"), item("B"));
    expect(craftCount(fillSlots(r, token, inv))).toBe(0);
    expect(blockerOf(r, token, fillSlots(r, token, inv))).toBeNull();
    expect(craftBody(fillSlots(r, token, inv, { 1: "B" }))).toEqual(["TOKEN", "B"]);
  });
  it("shares one item between two slots", () => {
    const a = item("A", { count: 3 });
    const fills = fillSlots(recipe("FORGE", [[["A"], 1], [["A"], 1]]), a, bag(a));
    expect(craftCount(fills)).toBe(1);
  });
  it("warns before unlocking something owned or without its champion", () => {
    const up = recipe("UPGRADE", [[["S"], 1]]);
    expect(blockerOf(up, item("S", { redeemableStatus: "ALREADY_OWNED" }), [])?.kind).toBe("owned");
    expect(blockerOf(up, item("S", { redeemableStatus: "CHAMPION_NOT_OWNED" }), [])?.kind).toBe("champion");
  });
  it("offers to open up to ten at once, except single-only chests", () => {
    expect(openMultiple({ recipeName: "CHEST_generic_OPEN" }, 34)).toBe(10);
    expect(openMultiple({ recipeName: "CHEST_generic_OPEN" }, 4)).toBe(4);
    expect(openMultiple({ recipeName: "CHEST_generic_OPEN" }, 1)).toBe(0);
    expect(openMultiple({ recipeName: "CHEST_661_OPEN" }, 5)).toBe(0);
    expect(openMultiple({ recipeName: "X", singleOpen: true }, 5)).toBe(0);
  });
});

describe("list order", () => {
  const mythic = item("CURRENCY_mythic", { type: "CURRENCY", itemDesc: "Mythic" });
  const a = item("a", { itemDesc: "Ahri", redeemableStatus: "ALREADY_OWNED", tags: "legacy,rarity_epic", value: 1350 });
  const b = item("b", { itemDesc: "Brand", redeemableStatus: "REDEEMABLE_RENTAL", tags: "rarity_legendary", value: 1820, count: 3 });
  const c = item("c", { itemDesc: "Zed", redeemableStatus: "REDEEMABLE", value: 520 });
  const ids = (sort: Parameters<typeof sortLoot>[1], selected?: (i: LootItem) => number) => sortLoot([c, b, mythic, a], sort, { name, selected }).map((i) => i.lootId);
  it("keeps Mythic Essence first", () => {
    for (const s of ["alpha", "value", "rarity", "redeemable", "count"] as const) expect(ids(s)[0]).toBe("CURRENCY_mythic");
  });
  it("sorts by name, value, rarity, what can be activated, picks and count", () => {
    expect(ids("alpha").slice(1)).toEqual(["a", "b", "c"]);
    expect(ids("value").slice(1)).toEqual(["b", "a", "c"]);
    expect(ids("rarity").slice(1)).toEqual(["b", "a", "c"]);
    expect(ids("redeemable").slice(1)).toEqual(["c", "b", "a"]);
    expect(ids("selected", (i) => (i.lootId === "c" ? 2 : 0)).slice(1)).toEqual(["c", "a", "b"]);
    expect(ids("count").slice(1)).toEqual(["b", "a", "c"]);
  });
});

describe("contents", () => {
  const node = (label: string, dropRate: number, children: OddsNode[] = [], more: Partial<OddsNode> = {}): OddsNode => ({ label, lootId: "", dropRate, quantity: 1, lootOrder: 0, children, ...more });
  const odds: LootOdds = {
    recipeName: "CHEST_generic_OPEN",
    guaranteedToContain: [node("Loot", 1, [node("Emote", 0.1, [node("Mystery Emote", 1)], { lootOrder: 2 }), node("Skin shard", 0.5, [], { lootOrder: 1 })])],
    chanceToContain: [node("10 Mythic Essence", 0.0268, [node("10 Mythic Essence", 1, [node("Mythic Essence", 1, [], { quantity: 10 })])], { lootOrder: 1 }), node("Chest and key", 0.1, [node("Key", 1), node("Chest", 1)], { lootOrder: 2 })],
  };
  it("tells a draw from a bundle and folds repeated names", () => {
    const { always, maybe } = contentsOf(odds);
    expect(always[0]).toMatchObject({ pick: "one", chance: 1 });
    expect(always[0]!.children.map((c) => c.label)).toEqual(["Skin shard", "Emote"]);
    expect(maybe[0]).toMatchObject({ label: "10 Mythic Essence", chance: 0.0268 });
    expect(maybe[0]!.children).toHaveLength(1);
    expect(maybe[1]).toMatchObject({ pick: "all" });
  });
  it("never rounds a small chance to 0", () => {
    expect(chancePercent(0.0268)).toBe(2.68);
    expect(chancePercent(0.0004)).toBe(0.04);
    expect(chancePercent(0.115)).toBe(11.5);
    expect(chancePercent(0.00005)).toBe(0.005);
  });
});

describe("Multi-Disenchant", () => {
  const shard = (id: string, count: number, more: Partial<LootItem> = {}) =>
    item(id, { count, disenchantRecipeName: "SKIN_RENTAL_disenchant", disenchantLootName: "CURRENCY_cosmetic", disenchantValue: 100, ...more });
  const recipes = new Set(["SKIN_RENTAL_disenchant", "CHAMPION_RENTAL_disenchant"]);
  const champ = shard("C", 2, { displayCategories: "CHAMPION", disenchantRecipeName: "CHAMPION_RENTAL_disenchant", disenchantLootName: "CURRENCY_champion", redeemableStatus: "ALREADY_OWNED" });
  it("takes owned shards whole and keeps one of each duplicate", () => {
    const groups = massProposal([shard("one", 1), shard("dupe", 3), champ, shard("other", 5, { disenchantRecipeName: "else" })], recipes, ["CHEST", "CHAMPION", "SKIN"]);
    expect(groups.map((g) => [g.id, g.picks.map((p) => [p.item.lootId, p.quantity])])).toEqual([["CHAMPION", [["C", 2]]], ["SKIN", [["dupe", 2]]]]);
  });
  it("stops at the limit, commonest first", () => {
    const picks = limitPicks([{ item: shard("epic", 9, { tags: "rarity_epic" }), quantity: 8 }, { item: shard("plain", 9), quantity: 4 }], 10);
    expect(picks.map((p) => [p.item.lootId, p.quantity])).toEqual([["plain", 4], ["epic", 6]]);
    expect(pickTotal(picks)).toBe(10);
    expect(pickEssence(picks)).toEqual([["CURRENCY_cosmetic", 1000]]);
    expect(massBody(picks)[0]).toEqual({ recipeName: "SKIN_RENTAL_disenchant", lootNames: ["plain"], repeat: 4 });
  });
  it("sends one by one what the client's mass disenchant doesn't take", () => {
    const picks = [{ item: shard("a", 3), quantity: 3 }, { item: { ...shard("b", 2), disenchantRecipeName: "other" }, quantity: 2 }];
    const names = new Set([picks[0]!.item.disenchantRecipeName]);
    const ids = (s: ReturnType<typeof splitMass>) => [s.together.map((p) => p.item.lootId), s.single.map((p) => p.item.lootId)];
    expect(ids(splitMass(picks, names, true))).toEqual([["a"], ["b"]]);
    expect(ids(splitMass(picks, names, false))).toEqual([[], ["a", "b"]]);
  });
  it("splits more than the limit into batches", () => {
    const batches = massBatches([{ item: shard("a", 70), quantity: 70 }, { item: shard("b", 45), quantity: 45 }], 50);
    expect(batches.map(pickTotal)).toEqual([50, 50, 15]);
    const all = batches.flat().reduce<Record<string, number>>((n, p) => ({ ...n, [p.item.lootId]: (n[p.item.lootId] ?? 0) + p.quantity }), {});
    expect(all).toEqual({ a: 70, b: 45 });
  });
});

describe("loot milestones", () => {
  const track = { id: "t", milestones: [{ id: "m2", threshold: 25, rewards: [] }, { id: "m1", threshold: 10, rewards: [] }], repeat: { repeatCount: -1 } };
  it("knows what is reached, ready and taken", () => {
    const s = trackState(track, { counterValue: 12, completedLoops: 1, readyToClaimMilestones: [] });
    expect(s).toMatchObject({ value: 12, goal: 25, next: 25, loops: 1, repeats: true, claimable: 0 });
    expect(s.steps.map((x) => x.state)).toEqual(["claimed", "ahead"]);
    expect(trackState(track, { counterValue: 25, completedLoops: 0, readyToClaimMilestones: ["m1", "m2"] })).toMatchObject({ next: null, claimable: 2 });
  });
});
