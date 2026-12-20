import { describe, expect, it } from "vitest";
import { challengeCards, challengeGain, challengeGroups, challengeMap, gameChallenges, gameMastery, mapNameOf, masteryRing, milestoneGrades, passRing, xpRing, type GameChallenge, type MasteryUpdate } from "@/lib/progression";

const challenge = (id: number, category: string, level: string, extra: Partial<GameChallenge> = {}): GameChallenge => ({
  id,
  name: String(id),
  category,
  currentLevel: level,
  previousLevel: level,
  currentValue: 10,
  previousValue: 8,
  currentThreshold: 0,
  nextThreshold: 100,
  priority: 1,
  ...extra,
});

describe("challenge cards", () => {
  it("gives each card its own category first and shows none twice", () => {
    const list = [challenge(1, "VETERANCY", "GOLD"), challenge(2, "TEAMWORK", "GOLD"), challenge(3, "EXPERTISE", "GOLD"), challenge(4, "IMAGINATION", "GOLD")];
    expect(challengeCards(list).map((c) => c.id)).toEqual([2, 3, 4, 1]);
  });
  it("puts a level gained before the rest", () => {
    const list = [challenge(1, "TEAMWORK", "GOLD"), challenge(2, "VETERANCY", "GOLD", { previousLevel: "SILVER", priority: 2 })];
    expect(challengeCards(list, 1)[0]!.id).toBe(2);
    expect(challengeGroups(list)).toMatchObject({ upgraded: [{ id: 2 }], progressed: [{ id: 1 }] });
  });
  it("puts top levels without a next one first, as the client does", () => {
    const list = [challenge(1, "IMAGINATION", "GRANDMASTER"), challenge(2, "IMAGINATION", "MASTER", { nextThreshold: 0, priority: 0.1 })];
    expect(challengeCards(list).map((c) => c.id)).toEqual([2, 1]);
  });
  it("leaves capstones out and writes what was gained", () => {
    expect(gameChallenges({ a: challenge(1, "TEAMWORK", "GOLD", { isCapstone: true }), b: challenge(2, "TEAMWORK", "GOLD") })).toHaveLength(1);
    expect(challengeGain(challenge(1, "TEAMWORK", "GOLD"))).toBe("+2");
    expect(challengeGain(challenge(1, "TEAMWORK", "GOLD", { isReverseDirection: true, currentValue: 5 }))).toBe("-3");
  });
  it("names the only map a challenge is earned on", () => {
    expect(challengeMap(["ARAM", "KIWI", "KIWI_JADE"])).toBe("aram");
    expect(challengeMap(["CLASSIC", "ARAM"])).toBeNull();
    expect(challengeMap([])).toBeNull();
  });
});

describe("progression rings", () => {
  const banner = { trackProgressNextReward: { currentLevel: 86, currentXP: 357, nextLevelXP: 500 }, rewardTrackProgress: { passProgress: 43357 } };
  it("starts the pass ring again when a level was gained", () => {
    const ring = passRing(banner, 43357 - 834)!;
    expect(ring).toMatchObject({ gained: 834, levelUp: true, from: 0, level: 86 });
    expect(ring.to).toBeCloseTo(71.4);
  });
  it("keeps what was there before otherwise", () => {
    expect(passRing(banner, 43357 - 57)).toMatchObject({ gained: 57, levelUp: false, from: 60 });
  });
  const mastery: MasteryUpdate = {
    championId: 223,
    championLevel: 6,
    championLevelUp: false,
    championPointsGained: 1240,
    championPointsSinceLastLevelBeforeGame: 1580,
    championPointsUntilNextLevelBeforeGame: 9420,
    championPointsUntilNextLevelAfterGame: 8180,
    milestoneGrades: ["S"],
    seasonMilestone: { requireGradeCounts: { "S-": 2 } },
  };
  it("measures mastery against the whole level", () => {
    const ring = masteryRing(mastery);
    expect(ring.from).toBeCloseTo((1580 / 11000) * 100);
    expect(ring.to).toBeCloseTo((2820 / 11000) * 100);
    expect(masteryRing({ ...mastery, championLevelUp: true, championPointsUntilNextLevelBeforeGame: 240, championPointsUntilNextLevelAfterGame: 9000 })).toMatchObject({ from: 0, to: 10, levelUp: true });
  });
  it("takes the full notice of this game, else the end-of-game service's own names", () => {
    const eog = { gameId: 9, championId: 63, level: 3, hasLeveledUp: false, grade: "S", pointsGained: 1169, pointsSinceLastLevelBeforeGame: 662, pointsUntilNextLevelBeforeGame: 5938, pointsUntilNextLevelAfterGame: 4654 };
    expect(gameMastery(9, { ...mastery, gameId: 9 }, eog)?.championLevel).toBe(6);
    expect(gameMastery(9, { ...mastery, gameId: 8 }, eog)).toMatchObject({ championLevel: 3, championPointsGained: 1169, playerGrade: "S" });
    expect(gameMastery(9, null, { ...eog, gameId: 8 })).toBeUndefined();
  });
  it("ticks off the milestone's grades", () => {
    expect(milestoneGrades(mastery)).toEqual([
      { letter: "S", done: true },
      { letter: "S", done: false },
    ]);
  });
  it("reads the summoner level from the end-of-game block", () => {
    expect(xpRing({ experienceEarned: 100, experienceTotal: 300, nextLevelXp: 400 })).toEqual({ from: 50, to: 75, levelUp: false });
    expect(xpRing({})).toBeNull();
  });
});

it("names the map as the client's header does", () => {
  const names = [{ MapId: 12, MapNameBase: "Howling Abyss", Mutators: [{ MapNameOverride: "Butcher's Bridge", Mutator: { ExpandedMutator: "MapSkin_HA_Bilgewater" } }] }];
  expect(mapNameOf(names, 12, [])).toBe("Howling Abyss");
  expect(mapNameOf(names, 12, ["mapskin_ha_bilgewater"])).toBe("Butcher's Bridge");
  expect(mapNameOf(names, 99, [])).toBeUndefined();
});
