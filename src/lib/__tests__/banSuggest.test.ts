import { describe, expect, it } from "vitest";
import { banThreats, championRecords } from "../banSuggest";
import type { MatchDetail } from "../types";

const ME = "me-puuid";

function game(id: number, myWin: boolean, enemies: number[], opts: { queueId?: number; duration?: number } = {}): MatchDetail {
  const stats = (win: boolean) => ({
    win,
    kills: 0,
    deaths: 0,
    assists: 0,
    totalMinionsKilled: 0,
    neutralMinionsKilled: 0,
    goldEarned: 0,
    totalDamageDealtToChampions: 0,
    visionScore: 0,
    champLevel: 1,
  });
  return {
    gameId: id,
    gameDuration: opts.duration ?? 1800,
    gameCreation: id,
    queueId: opts.queueId ?? 420,
    gameMode: "CLASSIC",
    platformId: "TR1",
    participants: [
      { participantId: 1, teamId: 100, championId: 222, stats: stats(myWin) },
      { participantId: 2, teamId: 100, championId: 412, stats: stats(myWin) },
      ...enemies.map((c, i) => ({ participantId: 6 + i, teamId: 200, championId: c, stats: stats(!myWin) })),
    ],
    participantIdentities: [
      { participantId: 1, player: { gameName: "Me", tagLine: "TR1", puuid: ME, profileIcon: 1, platformId: "TR1" } },
      { participantId: 2, player: { gameName: "Ally", tagLine: "TR1", puuid: "ally", profileIcon: 1, platformId: "TR1" } },
    ],
  };
}

describe("banThreats", () => {
  it("ranks enemy champions by your win rate against them, ignoring allies, remakes and other maps", () => {
    const details = [
      game(1, false, [10, 20]),
      game(2, false, [10, 20]),
      game(3, true, [10, 20]),
      game(4, false, [10]),
      game(5, true, [20]),
      game(6, false, [20], { duration: 200 }), // remake
      game(7, false, [20], { queueId: 450 }), // ARAM
      game(8, false, [30]),
      game(9, false, [30]),
    ];
    const t = banThreats(details, [ME], 2);
    expect(t.map((x) => x.championId)).toEqual([30, 10, 20]);
    expect(t[0]).toMatchObject({ games: 2, wins: 0, winRate: 0 });
    expect(t[1]).toMatchObject({ games: 4, wins: 1, winRate: 25 });
    expect(t[2]).toMatchObject({ games: 4, wins: 2, winRate: 50 });
    // The ally's champion (412) never counts as a threat.
    expect(t.some((x) => x.championId === 412)).toBe(false);
  });

  it("needs a known puuid and enough games", () => {
    expect(banThreats([game(1, false, [10])], [undefined])).toEqual([]);
    expect(banThreats([game(1, false, [10])], [ME], 3)).toEqual([]);
  });
});

describe("championRecords", () => {
  it("counts your own games and wins with each champion, without remakes", () => {
    const r = championRecords([game(1, true, [10]), game(2, false, [10]), game(3, true, [10], { duration: 200 })], [undefined, ME]);
    expect([...r]).toEqual([[222, { games: 2, wins: 1 }]]);
  });
  it("is empty when it can't tell which player is you", () => {
    expect(championRecords([game(1, true, [10])], ["someone"]).size).toBe(0);
  });
});
