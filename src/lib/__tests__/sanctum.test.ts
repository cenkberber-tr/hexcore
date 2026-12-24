import { describe, expect, it } from "vitest";
import { introKey, MYTHIC_ESSENCE_ID, pityLeft, rollCards, sanctumPath, sparkOffer, tableOf, type SanctumContent, type SanctumDrop, type SanctumOdds } from "@/lib/sanctum";

const drop = (nodeId: string, more: Partial<SanctumDrop> = {}): SanctumDrop => ({ nodeId, itemInstanceId: nodeId, type: "ENTITLEMENT", quantity: 1, odds: 1, tier: 3, isChaseItem: false, bundleParentNodeId: "", bundledCurrencyNodeIds: [], ...more });
const essence = (nodeId: string, quantity: number, tier: number) => drop(nodeId, { itemInstanceId: MYTHIC_ESSENCE_ID, type: "CURRENCY", quantity, tier });

const skin = drop("skin", { tier: 1, isChaseItem: true, bundleParentNodeId: "b" });
const border = drop("border", { tier: 1, isChaseItem: true, bundleParentNodeId: "b" });
const ahri = drop("ahri", { tier: 2, odds: 0.7 });
const akali = drop("akali", { tier: 2, odds: 0.9 });
const icon = drop("icon", { bundledCurrencyNodeIds: ["plus"] });
const plus = essence("plus", 2, 3);
const all = [skin, border, ahri, akali, icon, plus, essence("many", 130, 1), essence("few", 20, 2)];
const odds = { nodeIdToDropDetailsMap: Object.fromEntries(all.map((d) => [d.nodeId, d])) } as unknown as SanctumOdds;
const names: Record<string, SanctumContent> = {
  skin: { kind: "skin", id: 1, name: "Skin" },
  border: { kind: "icon", id: 2, name: "Border" },
  ahri: { kind: "skin", id: 3, name: "Ahri" },
  akali: { kind: "skin", id: 4, name: "Akali" },
  icon: { kind: "icon", id: 5, name: "Icon" },
};
const look = (id: string) => names[id];
const none = () => false;

describe("The Sanctum", () => {
  it("lists currency first, then what isn't owned, the likelier first", () => {
    expect(tableOf([ahri, akali, essence("few", 20, 2)], odds, look, none).map((r) => r.key)).toEqual(["few", "akali", "ahri"]);
    expect(tableOf([ahri, akali], odds, look, (c) => c.id === 4).map((r) => [r.key, r.owned])).toEqual([["ahri", false], ["akali", true]]);
  });
  it("shows the parts of an S-tier bundle, and other bundles as one", () => {
    expect(tableOf([skin, border], odds, look, none)).toHaveLength(2);
    const [one, ...rest] = tableOf([{ ...border, tier: 2 }, { ...skin, tier: 2 }], odds, look, none);
    expect(rest).toEqual([]);
    expect([one!.key, one!.bundled.map((r) => r.key)]).toEqual(["skin", ["border"]]);
  });
  it("adds the essence that comes with an item", () => {
    expect(tableOf([icon], odds, look, none)[0]!.bonus).toBe(2);
  });
  it("draws one card per roll", () => {
    const one = rollCards(["icon", "plus"], 1, odds, look, none);
    expect(one.map((r) => [r.key, r.bonus])).toEqual([["icon", 2]]);
    const cards = rollCards(["icon", "plus", "icon", "plus", "skin", "border", "ahri"], 4, odds, look, none);
    expect(cards.map((r) => [r.key, r.bonus])).toEqual([["icon", 2], ["icon", 2], ["ahri", 0], ["skin", 0]]);
    expect(cards[3]!.bundled.map((r) => r.key)).toEqual(["border"]);
    expect(rollCards(["ahri", "unknown"], 1, odds, look, none)).toHaveLength(1);
  });
  it("draws a bundle that came twice as two cards", () => {
    expect(rollCards(["skin", "border", "skin", "border"], 2, odds, look, none).map((r) => r.key)).toEqual(["skin", "skin"]);
  });
  it("opens with the clip of the best card", () => {
    expect(introKey(rollCards(["icon", "skin"], 2, odds, look, none), true)).toBe("introTierOneMultiWebmPath");
    expect(introKey(rollCards(["ahri"], 1, odds, look, none), false)).toBe("introTierTwoWebmPath");
    expect(introKey(rollCards(["icon"], 1, odds, look, none), false)).toBe("introTierThreeWebmPath");
  });
  it("counts to the guaranteed reward, the next roll at least", () => {
    expect([pityLeft(40, 0), pityLeft(40, 39), pityLeft(40, 41)]).toEqual([40, 1, 1]);
  });
  it("takes a bare folder for no file", () => {
    expect([sanctumPath("/lol-game-data/assets/"), sanctumPath(""), sanctumPath("/a/b.WEBM", ".webm"), sanctumPath("/a/b.jpg", ".webm")]).toEqual([null, null, "/a/b.WEBM", null]);
  });
  it("never guesses a spark's price", () => {
    const entry = { purchaseLimits: [{ ruleId: "r", remaining: 250 }], purchaseUnits: [{ paymentOptions: [{ payments: [{ delta: 400, finalDelta: 390 }] }] }] };
    expect(sparkOffer(entry, { r: { availableTokens: 12, refill: "x" } })).toEqual({ price: 390, full: 400, left: 12, refill: "x" });
    expect(sparkOffer(entry, undefined)).toEqual({ price: 390, full: 400, left: 250, refill: null });
    expect(sparkOffer({ purchaseUnits: [] }, {})).toBeNull();
  });
});
