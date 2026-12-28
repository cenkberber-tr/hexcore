import { describe, expect, it } from "vitest";
import { bannerHeight, canShow, challengeUps, honorNews, masteryScene, masteryUp, rankUps } from "@/lib/celebrations";

const mail = (actionType: string, level: number, checkpoint = 0) => honorNews({ mailId: "m1", message: JSON.stringify({ actionType, currentState: { level, checkpoint } }) });

describe("champion mastery", () => {
  it("celebrates a level-up past the first, once per game", () => {
    const n = { gameId: 7, championId: 103, championLevel: 6, championLevelUp: true };
    expect(masteryUp(n)).toEqual({ kind: "mastery", key: "mastery:7", championId: 103, level: 6 });
    expect(masteryUp({ ...n, championLevelUp: false })).toBeNull();
    expect(masteryUp({ ...n, championLevel: 1 })).toBeNull();
    // What the client answers when there is nothing.
    expect(masteryUp({ gameId: 0, championId: 0, championLevel: 0, championLevelUp: false })).toBeNull();
  });

  it("plays the video of the level before, and draws the numbers from 10 on", () => {
    expect(masteryScene(6)).toMatchObject({ video: 5, textAt: 6, plateBefore: null, plateAfter: null });
    expect(masteryScene(10)).toMatchObject({ video: 9, plateBefore: null, plateAfter: 10, plateAt: 9.4 });
    expect(masteryScene(27)).toMatchObject({ video: 10, plateBefore: 26, plateAfter: 27, plateAt: 3.2 });
  });
});

describe("a new rank", () => {
  const n = { id: 1, gameId: 9, displayType: "VIGNETTE", notifyReason: "LEAGUE_PROMOTED", queueType: "RANKED_FLEX_SR", tier: "MASTER", division: "NA", leaguePoints: 5 };
  it("knows which crest it comes from", () => {
    expect(rankUps([n])[0]).toMatchObject({ kind: "ranked", tier: "MASTER", from: "DIAMOND", nameAt: 6.1 });
    expect(rankUps([{ ...n, tier: "GOLD", division: "IV" }])[0]).toMatchObject({ from: "SILVER", nameAt: 5.3 });
    expect(rankUps([{ ...n, tier: "GOLD", division: "II" }])[0]).toMatchObject({ from: "GOLD", nameAt: 4.4 });
    expect(rankUps([{ ...n, tier: "GOLD", division: "II", notifyReason: "COMPLETED_PROVISIONALS" }])[0]).toMatchObject({ from: null, nameAt: 4.3 });
    expect(rankUps([{ ...n, displayType: "TOAST" }, { ...n, notifyReason: "LEAGUE_DEMOTED" }])).toEqual([]);
  });
  it("shows while the client waits for it, and never over the honor vote", () => {
    expect(canShow("ranked", "PreEndOfGame", "ranked-celebration")).toBe(true);
    expect(canShow("ranked", "PreEndOfGame", "honor-vote")).toBe(false);
    expect(canShow("challenge", "PreEndOfGame", "ranked-celebration")).toBe(false);
  });
});

describe("challenge level", () => {
  it("takes only celebrations, with the categories' levels", () => {
    const [c, ...rest] = challengeUps([
      { id: 1, level: "GOLD", displayType: "TOAST" },
      { id: 2, level: "gold", displayType: "VIGNETTE", categoryChallenges: { 4: { currentLevel: "GOLD", previousLevel: "SILVER" }, 5: { currentLevel: "BRONZE", previousLevel: "NONE" } } },
    ]);
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ key: "challenge:2", level: "GOLD" });
    expect(c!.tiles.teamwork).toEqual({ from: "SILVER", to: "GOLD" });
    expect(c!.tiles.collection).toEqual({ from: "BRONZE", to: "BRONZE" });
    expect(c!.tiles.expertise).toEqual({ from: "IRON", to: "IRON" });
    expect(challengeUps(undefined)).toEqual([]);
  });
});

describe("honor", () => {
  it("celebrates levels, unlocks and checkpoints", () => {
    expect(mail("LEVEL_UP", 3)).toMatchObject({ kind: "honor", scene: "levelup", level: 3 });
    expect(mail("REWARDS_UNLOCKED", 0)).toMatchObject({ kind: "honor", scene: "unlock" });
    expect(mail("CHECKPOINT_REACHED", 4, 2)).toMatchObject({ kind: "honor", scene: "checkpoint", checkpoint: 2 });
    expect(mail("LEVEL_UP", 5)).toHaveProperty("emblem.title");
  });

  it("tells the rest in a small box", () => {
    for (const a of ["DEMOTION", "DEMOTION_WARNING", "REDEMPTION_COMPLETE"]) expect(mail(a, 2)).toMatchObject({ kind: "note", mailId: "m1" });
    expect(mail("RECLIMB_CHECKPOINT_REACHED", 1, 2)).toMatchObject({ kind: "note" });
  });

  it("names the last checkpoint's next level", () => {
    const body = (c: number) => (mail("CHECKPOINT_REACHED", 3, c) as { body: string }).body;
    expect(new Set([body(1), body(2), body(3)]).size).toBe(3);
    expect(body(3)).toContain("4");
  });

  it("leaves out what it doesn't know", () => {
    expect([mail("", 3), mail("SOMETHING", 3), mail("LEVEL_UP", -1), mail("REWARDS_UNLOCKED", 4), honorNews({ mailId: "x", message: "no json" })]).toEqual([null, null, null, null, null]);
  });
});

describe("when and how large", () => {
  it("waits outside the client's own phases", () => {
    expect([canShow("mastery", "EndOfGame"), canShow("challenge", "EndOfGame"), canShow("honor", "Matchmaking"), canShow("mastery", "InProgress"), canShow("mastery", undefined)]).toEqual([true, false, false, false, false]);
  });

  it("opens wider for the higher honor levels", () => {
    const h = (level: number) => bannerHeight(mail("LEVEL_UP", level)!);
    expect([h(3), h(4), h(5)]).toEqual([195, 137, 104]);
  });
});
