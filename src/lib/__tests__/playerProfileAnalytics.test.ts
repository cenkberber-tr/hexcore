import { describe, expect, it } from "vitest";
import { computeGameInsights, computePlayerSummary, matchesQueueFilter } from "../playerProfileAnalytics";
import { useFavorites } from "../playerFavorites";
import { archiveSpecialMatches, getArchivedSpecialMatches, useSpecialMatchCache } from "../specialMatchCache";
import type { MatchDetail, MatchGame } from "../types";

function mkGame(overrides: Partial<MatchGame> & { stats?: Partial<MatchGame["participants"][0]["stats"]>; championId?: number }): MatchGame {
  const { stats, championId = 119, ...rest } = overrides;
  return {
    gameId: Math.floor(Math.random() * 1e9),
    gameCreation: Date.now(),
    gameDuration: 1800,
    gameMode: "CLASSIC",
    queueId: 420,
    mapId: 11,
    platformId: "TR1",
    participants: [
      {
        championId,
        spell1Id: 4,
        spell2Id: 7,
        stats: {
          win: true,
          kills: 10,
          deaths: 3,
          assists: 8,
          totalMinionsKilled: 240,
          neutralMinionsKilled: 10,
          goldEarned: 15000,
          totalDamageDealtToChampions: 32000,
          visionScore: 36,
          champLevel: 16,
          teamId: 100,
          teamPosition: "BOTTOM",
          damageDealtToTurrets: 5500,
          turretTakedowns: 3,
          firstBloodKill: true,
          gameEndedInSurrender: false,
          ...stats,
        },
      },
    ],
    ...rest,
  };
}

describe("playerProfileAnalytics", () => {
  it("computes role distribution, champion breakdown, streaks, and playstyle tags", () => {
    const games = [
      mkGame({ championId: 119, stats: { win: true, teamPosition: "BOTTOM" } }),
      mkGame({ championId: 119, stats: { win: true, teamPosition: "BOTTOM" } }),
      mkGame({ championId: 29, stats: { win: true, teamPosition: "BOTTOM" } }),
      mkGame({ championId: 24, stats: { win: false, teamPosition: "TOP", gameEndedInSurrender: true } }),
    ];
    const s = computePlayerSummary(games);
    expect(s.totalGames).toBe(4);
    expect(s.wins).toBe(3);
    expect(s.mainRole?.role).toBe("BOTTOM");
    expect(s.mainRole?.pct).toBe(75);
    expect(s.champions[0]?.championId).toBe(119);
    expect(s.champions[0]?.games).toBe(2);
    expect(s.tags.some((t) => t.id === "win-streak")).toBe(true);
    expect(s.tags.some((t) => t.id === "good-cs")).toBe(true);
    expect(s.tags.some((t) => t.id === "turret")).toBe(true);
    expect(s.patterns.some((p) => p.id === "surrender")).toBe(true);
  });

  it("calculates kill participation and per-match badges from cached MatchDetail", () => {
    const g = mkGame({ gameId: 777, stats: { kills: 12, deaths: 0, assists: 8, tripleKills: 1, totalDamageDealtToChampions: 42000 } });
    const d: MatchDetail = {
      gameId: 777,
      gameCreation: g.gameCreation,
      gameDuration: 1800,
      queueId: 420,
      gameMode: "CLASSIC",
      platformId: "TR1",
      participants: [
        { participantId: 1, teamId: 100, championId: 119, stats: g.participants[0]!.stats },
        { participantId: 2, teamId: 100, championId: 1, stats: { ...g.participants[0]!.stats, kills: 13, totalDamageDealtToChampions: 20000 } },
      ],
      participantIdentities: [
        { participantId: 1, player: { puuid: "p1", gameName: "Accelerate", tagLine: "999", profileIcon: 1, platformId: "TR1" } },
        { participantId: 2, player: { puuid: "p2", gameName: "Ally", tagLine: "TR1", profileIcon: 1, platformId: "TR1" } },
      ],
    };
    const ins = computeGameInsights(g, d, "p1");
    expect(ins.killParticipation).toBe(80); // (12+8) / (12+13) = 80%
    expect(ins.badges.some((b) => b.id === "triple")).toBe(true);
    expect(ins.badges.some((b) => b.id === "top-dmg")).toBe(true);
    expect(ins.badges.some((b) => b.id === "unstoppable")).toBe(true);
  });

  it("filters games cleanly by queue category including ARAM: Mayhem", () => {
    const solo = mkGame({ queueId: 420, gameMode: "CLASSIC" });
    const flex = mkGame({ queueId: 440, gameMode: "CLASSIC" });
    const normal = mkGame({ queueId: 400, gameMode: "CLASSIC" });
    const aram = mkGame({ queueId: 450, gameMode: "ARAM" });
    const mayhem = mkGame({ queueId: 2400, gameMode: "KIWI" });
    const arena = mkGame({ queueId: 1700, gameMode: "CHERRY" });

    expect(matchesQueueFilter(solo, "solo")).toBe(true);
    expect(matchesQueueFilter(solo, "flex")).toBe(false);
    expect(matchesQueueFilter(flex, "flex")).toBe(true);
    expect(matchesQueueFilter(normal, "normal")).toBe(true);
    expect(matchesQueueFilter(aram, "aram")).toBe(true);
    expect(matchesQueueFilter(mayhem, "mayhem")).toBe(true);
    expect(matchesQueueFilter(mayhem, "aram")).toBe(false);
    expect(matchesQueueFilter(arena, "arena")).toBe(true);
    expect([solo, mayhem].every((g) => matchesQueueFilter(g, "all"))).toBe(true);
  });

  it("toggles and syncs player favorites by Riot ID and PUUID", () => {
    useFavorites.setState({ items: [] });
    useFavorites.getState().toggle({ id: "Aslao#9999", puuid: "real-p-1", platformId: "TR1", profileIconId: 4779 });
    expect(useFavorites.getState().isFavorite("aslao#9999")).toBe(true);

    useFavorites.getState().syncIdentity("Aslao#9999", "NewAslao#TR1", { puuid: "real-p-1", profileIconId: 5000 });
    expect(useFavorites.getState().items[0]).toMatchObject({ id: "NewAslao#TR1", profileIconId: 5000 });
    expect(useFavorites.getState().isFavorite("NewAslao#TR1")).toBe(true);

    useFavorites.getState().toggle({ id: "NewAslao#TR1", puuid: "real-p-1" });
    expect(useFavorites.getState().items).toHaveLength(0);
  });

  it("archives and restores ARAM: Mayhem matches by real PUUID", () => {
    useSpecialMatchCache.setState({ byPuuid: {} });
    const mayhemGame = mkGame({ gameId: 9001, queueId: 2400, gameMode: "KIWI" });
    const normalGame = mkGame({ gameId: 9002, queueId: 400, gameMode: "CLASSIC" });
    archiveSpecialMatches("real-p-mayhem", [mayhemGame, normalGame]);

    const restored = getArchivedSpecialMatches("real-p-mayhem");
    expect(restored.map((g) => g.gameId)).toEqual([9001]);
  });
});
