import { describe, expect, it } from "vitest";
import { artLevel, closest, countLevels, friendsToCompare, groupRows, nextReward, ofNext, onMap, requirements, retiresIn, sections, sortChallenges, type CollectionChallenge } from "@/lib/challengeCollection";

const NOW = Date.UTC(2026, 11, 20);
const DAY = 86_400_000;
const make = (id: number, extra: Partial<CollectionChallenge> = {}) =>
  ({
    id,
    name: String(id),
    category: "EXPERTISE",
    currentLevel: "GOLD",
    nextLevel: "PLATINUM",
    currentValue: 0,
    currentThreshold: 0,
    nextThreshold: 100,
    percentile: 0,
    isCapstone: false,
    parentId: 0,
    childrenIds: [],
    capstoneGroupId: 0,
    currentLevelAchievedTime: 0,
    retireTimestamp: 0,
    gameModes: [],
    availableIds: [],
    completedIds: [],
    ...extra,
  }) as unknown as CollectionChallenge;
const ids = (list: CollectionChallenge[]) => list.map((c) => c.id);

describe("challenge orders", () => {
  it("puts the nearest to the next level first, counted from the level it has", () => {
    const list = [make(1, { currentValue: 60, currentThreshold: 50 }), make(2, { currentValue: 40 }), make(3, { currentValue: 90, isCapstone: true })];
    expect(ids(sortChallenges(list, "CLOSEST", undefined, NOW))).toEqual([2, 1]);
    expect(ids(closest([...list, make(4), make(5, { currentValue: 99, category: "LEGACY" })], 5, NOW))).toEqual([2, 1]);
  });
  it("puts the rarest first and those without a share last", () => {
    expect(ids(sortChallenges([make(1), make(2, { percentile: 20 }), make(3, { percentile: 2 })], "RARITY", undefined, NOW))).toEqual([3, 2, 1]);
  });
  it("heads levels from the highest down, and rarity by its step", () => {
    const list = [make(1, { currentLevel: "NONE" }), make(2, { currentLevel: "MASTER", percentile: 3 })];
    expect(sections(list, "LEVEL", undefined, NOW).map((s) => s.key)).toEqual(["MASTER", "NONE"]);
    expect(sections(list, "RARITY", undefined, NOW).map((s) => s.heading)).toEqual([{ by: "top", percent: 5 }, { by: "other" }]);
  });
});

describe("the group view", () => {
  it("shows capstones, then groups, then the single ones left", () => {
    const list = [make(11), make(99), make(10, { isCapstone: true, capstoneGroupId: 10, parentId: 1, childrenIds: [11] }), make(1, { isCapstone: true, capstoneGroupId: 2, parentId: 2, childrenIds: [10] })];
    expect(groupRows(list, NOW).map((r) => (r.kind === "title" ? r.title : r.kind === "loose" ? r.ids : r.challenge.id))).toEqual(["capstones", 1, "groups", 10, "retired", [99]]);
  });
});

describe("a challenge's details", () => {
  it("finds the next title on the way up", () => {
    const title = { category: "TITLE", name: "T", quantity: 1 };
    const c = make(1, { thresholds: { GOLD: { value: 1, rewards: [title] }, PLATINUM: { value: 2, rewards: [{ category: "CHALLENGE_POINTS", name: "", quantity: 5 }] }, MASTER: { value: 9, rewards: [title] } } });
    expect(nextReward(c)?.level).toBe("MASTER");
    expect(nextReward(make(1))).toBeNull();
  });
  it("fills its bar to the next level's total and draws an unranked one as the level ahead", () => {
    expect(ofNext(make(1, { currentValue: 150 }))).toBe(1);
    expect(ofNext(make(1, { currentValue: 50, valueMapping: "RANK" }))).toBe(0);
    expect(artLevel({ currentLevel: "NONE", nextLevel: "IRON" })).toBe("iron");
  });
  it("says when it retires only in the last 30 days", () => {
    expect(retiresIn({ retireTimestamp: NOW + 3.5 * DAY }, NOW)).toBe(3);
    expect(retiresIn({ retireTimestamp: NOW + 40 * DAY }, NOW)).toBeNull();
    expect(retiresIn({ retireTimestamp: NOW - DAY }, NOW)).toBeNull();
  });
  it("compares with friends at the same level first, else above, else below", () => {
    const at = (...l: string[]) => make(1, { friendsAtLevels: l.map((level) => ({ level, friends: [level] })) });
    expect(friendsToCompare(at("IRON", "GOLD", "MASTER"))).toEqual({ where: "equal", puuids: ["GOLD"] });
    expect(friendsToCompare(at("IRON", "MASTER"))?.where).toBe("above");
    expect(friendsToCompare(at())).toBeNull();
  });
  it("counts levels and keeps one map's challenges", () => {
    expect(countLevels([make(1), make(2), make(3, { currentLevel: "NONE" })])).toEqual([{ level: "NONE", count: 1 }, { level: "GOLD", count: 2 }]);
    expect(onMap(make(1, { gameModes: ["CLASSIC", "SWIFTPLAY"] }), "classic")).toBe(true);
    expect(onMap(make(1), "aram")).toBe(false);
  });
});

describe("what has to be collected", () => {
  const all = new Map([[-1, "None"], [1, "Annie"], [2, "Olaf"], [3, "Galio"]]);
  it("uses the challenge's own list, or everything when it has none", () => {
    expect(requirements({ availableIds: [2, 1], completedIds: [2] }, all).map((x) => [x.name, x.done])).toEqual([["Annie", false], ["Olaf", true]]);
    expect(requirements({ availableIds: [], completedIds: [] }, all)).toHaveLength(3);
  });
});
