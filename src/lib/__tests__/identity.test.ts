import { describe, expect, it } from "vitest";
import type { CollectionChallenge } from "../challengeCollection";
import { borderTheme, draftPrefs, earnedBorders, eventBanners, groupIcons, groupTitles, groupTokens, inventoryDate, placeToken, titleItems, toSlots, type IdentityIcon, type IdentityTitle } from "../identity";

const icon = (id: number, x: Partial<IdentityIcon> = {}): IdentityIcon => ({ id, title: `i${id}`, description: "", rarity: 0, legacy: false, acquired: 0, ...x });
const challenge = (id: number, x: Partial<CollectionChallenge> = {}) =>
  ({ id, name: `c${id}`, currentLevel: "GOLD", percentile: 20, currentLevelAchievedTime: Date.UTC(2025, 5, id), currentValue: 0, currentThreshold: 0, nextThreshold: 0, ...x }) as CollectionChallenge;
const title = (id: number, x: Partial<IdentityTitle> = {}): IdentityTitle => ({
  itemId: id, contentId: `t${id}`, name: `t${id}`, iconPath: "", purchaseDate: "", titleAcquisitionType: "CHALLENGE", titleAcquisitionName: null, titleRequirementDescription: null, challengeTitleData: null, ...x,
});
const ofChallenge = (id: number, level = "GOLD") => ({ challengeName: "", challengeId: id, level });

describe("identity window", () => {
  it("reads the client's compact dates", () => {
    expect(inventoryDate("20261009T174252.000Z")).toBe(Date.UTC(2026, 9, 9, 17, 42, 52));
    expect(inventoryDate("2026-10-09T17:42:52Z")).toBe(Date.UTC(2026, 9, 9, 17, 42, 52));
    expect(inventoryDate("")).toBe(0);
  });

  it("groups icons by year, set, esports and tier", () => {
    const list = [
      icon(1),
      icon(2, { acquired: Date.UTC(2024, 5, 1), rarity: 2, set: { name: "Star", esports: false } }),
      icon(3, { acquired: Date.UTC(2026, 5, 1), set: { name: "T1", esports: true } }),
    ];
    expect(groupIcons(list, "all").map((g) => g.key)).toEqual(["year-2026", "year-2024", "undated"]);
    expect(groupIcons(list, "set").map((g) => g.items.map((i) => i.id))).toEqual([[2]]);
    expect(groupIcons(list, "esports").map((g) => g.items.map((i) => i.id))).toEqual([[3]]);
    expect(groupIcons(list, "tier").map((g) => g.key)).toEqual(["tier-2", "tier-0"]);
  });

  it("knows the level borders", () => {
    expect(earnedBorders(90)).toEqual([1, 30, 50, 75]);
    expect(borderTheme(1)).toBe(1);
    expect(borderTheme(58)).toBe(3);
    expect(borderTheme(900)).toBe(21);
  });

  it("orders tokens both ways and leaves out unearned ones", () => {
    const list = [challenge(1, { percentile: 0.5 }), challenge(2, { percentile: 30 }), challenge(3, { currentLevel: "NONE" })];
    expect(groupTokens(list, "RARITY", true).map((g) => g.key)).toEqual(["top-1", "top-50"]);
    expect(groupTokens(list, "RARITY", false).map((g) => g.key)).toEqual(["top-50", "top-1"]);
    // Up is the oldest first, as in the client.
    expect(groupTokens(list, "ACQUIRED", true)[0]!.items.map((c) => c.id)).toEqual([1, 2]);
    expect(groupTokens(list, "ACQUIRED", false)[0]!.items.map((c) => c.id)).toEqual([2, 1]);
  });

  it("puts a token on the banner once", () => {
    expect(placeToken(toSlots([5]), 1, 7)).toEqual([5, 7, null]);
    expect(placeToken([5, 7, null], 2, 5)).toEqual([5, 7, null]);
    expect(placeToken([5, 7, null], 0, null)).toEqual([null, 7, null]);
  });

  it("groups titles, yours first, and hides those that say nothing", () => {
    const all = [
      title(1, { challengeTitleData: ofChallenge(1) }),
      title(2, { challengeTitleData: ofChallenge(2) }),
      title(3, { titleAcquisitionType: "EVENT", titleAcquisitionName: "Event" }),
      title(4, { titleAcquisitionType: "DEFAULT" }),
      title(5, { challengeTitleData: ofChallenge(99) }),
      title(6, { titleAcquisitionType: "EVENT", titleAcquisitionName: "Event" }),
    ];
    const byId = new Map([1, 2].map((id) => [id, challenge(id, { percentile: id === 1 ? 0.7 : 4 })]));
    const items = titleItems(all, [all[0]!, all[2]!], byId, (x) => x.name);
    expect(items.map((i) => i.title.itemId)).toEqual([1, 2, 3, 6]);
    expect(groupTitles(items, "RARITY").map((g) => [g.key, g.items.map((i) => i.title.itemId)])).toEqual([
      ["top-1", [1]],
      ["other", [3]],
      ["unowned", [2, 6]],
    ]);
    expect(groupTitles(items, "SOURCE").map((g) => g.items.map((i) => i.title.itemId))).toEqual([[1, 2], [3, 6]]);
  });

  it("lists event banners, yours first, without Tencent's", () => {
    const b = (id: string, isOwned = false, isTencentOnly = false) => ({ isOwned, purchaseDate: "", items: [{ id, idSecondary: "", assetPath: "", isSelectable: true, isTencentOnly, localizedName: id }] });
    expect(eventBanners({ a: b("1", true), b: b("2", true), c: b("5"), d: b("9"), e: b("4", true), f: b("20", false, true) }, "TR").map((x) => x.id)).toEqual(["4", "9", "5"]);
  });

  it("sends only what was changed", () => {
    expect(draftPrefs({ iconId: 5 })).toBeNull();
    expect(draftPrefs({ tokens: [null, 7, null] })).toEqual({ challengeIds: [7] });
    expect(draftPrefs({ crest: { type: "prestige", level: 50 } })).toEqual({ crestBorder: "1", borderLevel: 50 });
    expect(draftPrefs({ crest: { type: "ranked" }, titleId: -1, bannerId: "2" })).toEqual({ titleId: -1, bannerAccent: "2", crestBorder: "2" });
  });
});
