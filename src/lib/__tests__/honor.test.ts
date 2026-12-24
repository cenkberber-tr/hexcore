import { describe, expect, it } from "vitest";
import {
  candidateSplashUrl,
  cardEntranceDelay,
  formatCountdown,
  HONOR_ASSETS,
  normalizeBallot,
  votesRemaining,
  votingSlots,
} from "../honor";

describe("honor voting logic", () => {
  it("normalizes modern and legacy ballots and returns null when empty", () => {
    expect(normalizeBallot(null)).toBeNull();
    expect(normalizeBallot({ gameId: 1, eligibleAllies: [], eligibleOpponents: [] })).toBeNull();

    const modern = normalizeBallot({
      gameId: 42,
      eligibleAllies: [{ puuid: "a1", championId: 64 }],
      eligibleOpponents: [{ puuid: "e1", championId: 157 }],
      honoredPlayers: [{ recipientPuuid: "a1" }, { recipientPuuid: "a1" }],
      votePool: { votes: 3 },
    });
    expect(modern).toEqual({
      gameId: 42,
      allies: [{ puuid: "a1", championId: 64 }],
      opponents: [{ puuid: "e1", championId: 157 }],
      honoredPuuids: ["a1"],
      totalVotes: 3,
    });

    const legacy = normalizeBallot({
      gameId: 7,
      eligiblePlayers: [{ puuid: "p1", championId: 103 }],
      votePool: { votes: 9 },
    });
    expect(legacy?.allies).toHaveLength(1);
    expect(legacy?.totalVotes).toBe(4);
  });

  it("tracks remaining votes and slot states", () => {
    expect(votesRemaining(3, 1)).toBe(2);
    expect(votesRemaining(1, 3)).toBe(0);
    expect(votingSlots(3, 2)).toEqual([true, true, false]);
    expect(votingSlots(3, 0)).toEqual([false, false, false]);
  });

  it("formats countdown and calculates staggered entrance delays", () => {
    expect(formatCountdown(40_000)).toBe("00:40");
    expect(formatCountdown(65_000)).toBe("01:05");
    expect(formatCountdown(-500)).toBe("00:00");
    expect(cardEntranceDelay(1, 4, false)).toBeLessThan(cardEntranceDelay(0, 4, false));
    expect(cardEntranceDelay(2, 5, true)).toBeGreaterThan(cardEntranceDelay(1, 4, false));
  });

  it("resolves role icons and splash art URLs", () => {
    expect(HONOR_ASSETS.roleIcon("MIDDLE")).toContain("roleicon_middle.png");
    expect(HONOR_ASSETS.roleIcon("utility")).toContain("roleicon_utility.png");
    expect(HONOR_ASSETS.roleIcon("NONE")).toBeNull();

    expect(candidateSplashUrl({ puuid: "1", championId: 103 })).toBe(
      "https://cdn.communitydragon.org/latest/champion/103/splash-art/centered/skin/0",
    );
    expect(
      candidateSplashUrl({
        puuid: "1",
        championId: 103,
        skinSplashPath: "/lol-game-data/assets/v1/champion-splashes/103/103001.jpg",
      }),
    ).toBe("https://cdn.communitydragon.org/latest/champion/103/splash-art/centered/skin/1");
  });

  it("shows the champion in the middle whichever cut of the splash the client names", () => {
    const skins = "lol-game-data/assets/ASSETS/Characters/Caitlyn/Skins";
    const of = (path: string) => candidateSplashUrl({ puuid: "1", championId: 51, skinSplashPath: path }).split("/champion/")[1];
    for (const cut of ["uncentered", "centered", "tile"]) {
      expect(of(`/${skins}/Skin13/Images/caitlyn_splash_${cut}_13.jpg`)).toBe("51/splash-art/centered/skin/13");
      expect(of(`${skins}/Base/Images/caitlyn_splash_${cut}_0.jpg`)).toBe("51/splash-art/centered/skin/0");
    }
    expect(of("/lol-game-data/assets/v1/champion-splashes/uncentered/51/51022.jpg")).toBe("51/splash-art/centered/skin/22");
    expect(of("/something/else.jpg")).toBe("51/splash-art/centered/skin/0");
  });
});
