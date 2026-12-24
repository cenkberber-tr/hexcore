import { describe, expect, it } from "vitest";
import { backgroundFor, mostPlayedChampion } from "@/lib/autoBackground";
import { honorEmblem, honorLines, honorShowsLock } from "@/lib/honorTexts";
import { bannerLevel, tournamentName, trophyTier } from "@/lib/clashArt";
import { divisionMarks, tierRewards } from "@/lib/rankedRewards";
import { challengesRetire, rankedNotices, seasonEndingIn } from "@/lib/rankedNotices";
import { badNameCharacter } from "@/lib/highlights";
import { playerItemSet } from "@/lib/itemSets";
import { terminatedLabel } from "@/lib/matchOverview";

const DAY = 86_400_000;

describe("most played champion as background", () => {
  it("takes the champion played most, the recent one on a tie", () => {
    expect(mostPlayedChampion([{ championId: 3 }, { championId: 1 }, { championId: 1 }, { championId: 3 }, { championId: 7 }])).toBe(3);
    expect(mostPlayedChampion([])).toBeNull();
  });
  it("keeps any skin of that champion", () => {
    expect(backgroundFor(103, 103027)).toBeNull();
    expect(backgroundFor(103, 1000)).toBe(103000);
    expect(backgroundFor(103, undefined)).toBe(103000);
    expect(backgroundFor(null, 1000)).toBeNull();
  });
});

describe("honor", () => {
  it("picks the emblem and the lock", () => {
    expect(honorEmblem({ honorLevel: 5, checkpoint: -1 })).toMatch(/emblem_5\.png$/);
    expect(honorEmblem({ honorLevel: 3, checkpoint: 2 })).toMatch(/emblem_3-2\.png$/);
    expect(honorEmblem({ honorLevel: 3, checkpoint: 2, rewardsLocked: true })).toMatch(/emblem_3-0\.png$/);
    expect(honorEmblem({ honorLevel: 0, checkpoint: 0, rewardsLocked: true })).toMatch(/emblem_0_locked\.png$/);
    expect(honorShowsLock({ honorLevel: 1, checkpoint: 0 })).toBe(true);
    expect(honorShowsLock({ honorLevel: 2, checkpoint: 0 })).toBe(false);
  });
  it("adds the way back at the lowest levels", () => {
    expect(honorLines({ honorLevel: 0, checkpoint: 1 })).toHaveLength(2);
    expect(honorLines({ honorLevel: 3, checkpoint: 1 })).toHaveLength(1);
  });
});

describe("clash names", () => {
  it("names themes, tiers and levels", () => {
    expect(tournamentName("Shadow_Isles")).not.toBe(tournamentName("Something_New"));
    expect(tournamentName("MSI2026")).toBe(tournamentName("MSI2021"));
    expect(tournamentName("EOS2023")).toContain("2023");
    expect(trophyTier(4)).toContain("IV");
    expect(bannerLevel("EOS2023", 1)).not.toBe(bannerLevel("Zaun", 1));
    expect(bannerLevel("Zaun", 0)).toBe("");
  });
});

describe("ranked window", () => {
  it("marks the divisions passed", () => {
    expect(divisionMarks("GOLD", "GOLD", "II")).toEqual(["completed", "completed", "current", "future"]);
    expect(divisionMarks("IRON", "GOLD", "II")).toEqual(Array(4).fill("completed"));
    expect(divisionMarks("EMERALD", "GOLD", "II")).toEqual(Array(4).fill("future"));
    expect(divisionMarks("IRON", undefined, undefined)).toEqual(Array(4).fill("future"));
    expect(divisionMarks("MASTER", "GOLD", "II")).toEqual([]);
  });
  it("gives each tier its rewards", () => {
    expect([tierRewards("IRON").length, tierRewards("GOLD").length, tierRewards("CHALLENGER").length]).toEqual([3, 4, 5]);
  });
});

describe("ranked news", () => {
  const flex = { queueType: "RANKED_FLEX_SR", tier: "EMERALD", division: "I", leaguePoints: 75 };
  it("tells the same news about a queue once, with everything lost", () => {
    const list = rankedNotices([
      { ...flex, id: 1, notifyReason: "LEAGUE_POINTS_UPDATE_SKIPPED_FULL_PARTY", changeReason: "INACTIVITY", leaguePointsDelta: -50 },
      { ...flex, id: 2, notifyReason: "LEAGUE_POINTS_UPDATE_SKIPPED_FULL_PARTY", changeReason: "INACTIVITY", leaguePointsDelta: -50 },
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]!.ids).toEqual([1, 2]);
    expect(list[0]!.body[0]).toContain("100");
  });
  it("leaves out other games' queues and plain LP changes", () => {
    expect(rankedNotices([{ ...flex, id: 1, queueType: "RANKED_TFT", notifyReason: "LEAGUE_PROMOTED" }, { ...flex, id: 2, notifyReason: "LEAGUE_POINTS_GAINED" }])).toEqual([]);
    expect(rankedNotices(undefined)).toEqual([]);
  });
  it("tells good from bad", () => {
    const moods = rankedNotices([{ ...flex, id: 1, notifyReason: "LEAGUE_PROMOTED" }, { ...flex, id: 2, notifyReason: "LEAGUE_DEMOTED" }]).map((n) => n.mood);
    expect(moods).toEqual(["good", "bad"]);
  });
  it("speaks of the season's end in its last two weeks", () => {
    expect(seasonEndingIn(20 * DAY, 0)).toBeNull();
    expect(seasonEndingIn(3 * DAY, 0)).toBe(3);
    expect(seasonEndingIn(DAY, 2 * DAY)).toBeNull();
  });
  it("speaks of the challenges only in the year's last split", () => {
    const season = { seasonStart: Date.UTC(2026, 6, 29), seasonEnd: Date.UTC(2027, 0, 6) };
    const now = Date.UTC(2026, 11, 22);
    expect(challengesRetire({ ...season, metadata: { currentSplit: 3, totalSplit: 3 } }, now)?.year).toBe(2026);
    expect(challengesRetire({ ...season, metadata: { currentSplit: 2, totalSplit: 3 } }, now)).toBeNull();
    expect(challengesRetire({ ...season, metadata: { currentSplit: 3, totalSplit: 3 } }, now - 60 * DAY)).toBeNull();
  });
});

describe("smaller things", () => {
  it("finds a character a file name can't have", () => {
    expect(badNameCharacter("a:b", '<>:"/\\|?*')).toBe(":");
    expect(badNameCharacter("pentakill", '<>:"/\\|?*')).toBeNull();
  });
  it("makes an item set of a player's items", () => {
    const set = playerItemSet("X's Ahri", "Items", [3020, 0, 1056, 1056], 11, 103);
    expect(set.blocks[0]!.items).toEqual([{ id: "3020", count: 1 }, { id: "1056", count: 2 }]);
    expect([set.associatedChampions, set.associatedMaps]).toEqual([[103], [11]]);
  });
  it("says why a game was cut off", () => {
    expect(terminatedLabel("Abort_AntiCheatExit")).not.toBe(terminatedLabel(undefined));
  });
});
