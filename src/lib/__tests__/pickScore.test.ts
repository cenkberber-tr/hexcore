import { describe, expect, it } from "vitest";
import type { DDChampion } from "../ddragon";
import type { MatchDetail } from "../types";
import { combineParts, matchPerformance, recommendChampions } from "../champRecommend";
import { guessLanes, type LaneMetaEntry } from "../draftMeta";
import type { Lane } from "../laneMeta";

const champ = (key: number, name: string, tags: string[], info = { attack: 5, defense: 5, magic: 5, difficulty: 5 }): DDChampion => ({
  id: name,
  key: String(key),
  name,
  title: "",
  blurb: "",
  tags,
  partype: "Mana",
  info,
});

const dd = new Map<number, DDChampion>([
  [4, champ(4, "Jinx", ["Marksman"], { attack: 9, defense: 2, magic: 1, difficulty: 6 })],
  [6, champ(6, "Vayne", ["Marksman", "Assassin"], { attack: 10, defense: 1, magic: 1, difficulty: 8 })],
  [7, champ(7, "Ziggs", ["Mage"], { attack: 2, defense: 4, magic: 9, difficulty: 4 })],
  [5, champ(5, "Ornn", ["Tank", "Fighter"], { attack: 5, defense: 9, magic: 3, difficulty: 5 })],
]);

let nextId = 1;
const match = (myChamp: number, win: boolean, kills = 5, deaths = 3, assists = 5): MatchDetail => ({
  gameId: nextId++,
  gameCreation: Date.now(),
  gameDuration: 1800,
  queueId: 420,
  gameMode: "CLASSIC",
  platformId: "TR1",
  participantIdentities: [
    { participantId: 1, player: { puuid: "me", gameName: "Me", tagLine: "TR1", profileIcon: 1, platformId: "TR1" } },
    { participantId: 2, player: { puuid: "x", gameName: "X", tagLine: "TR1", profileIcon: 1, platformId: "TR1" } },
  ],
  participants: [
    {
      participantId: 1,
      teamId: 100,
      championId: myChamp,
      stats: { win, kills, deaths, assists, totalMinionsKilled: 150, neutralMinionsKilled: 0, goldEarned: 11000, totalDamageDealtToChampions: 22000, visionScore: 20, champLevel: 15 },
    },
    {
      participantId: 2,
      teamId: 200,
      championId: 5,
      stats: { win: !win, kills: 2, deaths: 6, assists: 2, totalMinionsKilled: 120, neutralMinionsKilled: 0, goldEarned: 8000, totalDamageDealtToChampions: 9000, visionScore: 10, champLevel: 13 },
    },
  ],
});

describe("pick fit score", () => {
  it("does not let two lucky games beat a long, good record", () => {
    const details = [
      ...Array.from({ length: 36 }, (_, i) => match(4, i < 24)), // Jinx 24W 12L
      match(6, true),
      match(6, true), // Vayne 2W 0L
    ];
    const res = recommendChampions({
      pickableIds: [4, 6],
      takenIds: new Set(),
      allyIds: [],
      enemyIds: [],
      mastery: [],
      seasonDetails: details,
      myPuuid: "me",
      ddById: dd,
    });
    const fit = (id: number) => res.recommendations.find((r) => r.championId === id)!.fit;
    expect(fit(4)).toBeGreaterThan(fit(6));
    expect(res.recommendations[0]!.championId).toBe(4);
  });

  it("lifts a champion that counters the lane opponent this patch", () => {
    const res = recommendChampions({
      pickableIds: [4, 7],
      takenIds: new Set(),
      allyIds: [],
      enemyIds: [5],
      mastery: [],
      seasonDetails: [],
      myPuuid: "me",
      ddById: dd,
      lane: "bottom",
      intel: {
        enemyLanes: new Map([[5, "bottom" as Lane]]),
        counters: new Map([[5, { beatenBy: [{ championId: 7, winRate: 0.6, games: 500 }], beats: [{ championId: 4, winRate: 0.56, games: 400 }] }]]),
        synergies: new Map(),
      },
    });
    const all = [...res.recommendations, ...res.metaRecommendations];
    const ziggs = all.find((r) => r.championId === 7)!;
    const jinx = all.find((r) => r.championId === 4)!;
    expect(ziggs.parts.matchup!).toBeGreaterThan(60);
    expect(jinx.parts.matchup!).toBeLessThan(50);
    expect(ziggs.pros.some((p) => p.text.includes("Counters"))).toBe(true);
    expect(ziggs.laneOpponent?.enemyId).toBe(5);
  });

  it("combines only the parts that have data", () => {
    expect(combineParts({ personal: 80, performance: null, matchup: null, team: 80, meta: null })).toBe(80);
    expect(combineParts({ personal: 100, performance: 0, matchup: 50, team: 50, meta: 50 })).toBe(Math.round(0.32 * 100 + 0.25 * 50 + 0.15 * 50 + 0.15 * 50));
  });
});

/** A full 10-player match where player 1 (team 100) has the given line and everyone else an average one. */
const fullMatch = (k: number, d: number, a: number, dmg: number): MatchDetail => {
  const base = match(4, true);
  const others = Array.from({ length: 9 }, (_, i) => ({
    participantId: i + 2,
    teamId: i < 4 ? 100 : 200,
    championId: 10 + i,
    stats: { win: i < 4, kills: 4, deaths: 5, assists: 6, totalMinionsKilled: 150, neutralMinionsKilled: 0, goldEarned: 10000, totalDamageDealtToChampions: 18000, visionScore: 18, champLevel: 14 },
  }));
  return { ...base, participants: [{ ...base.participants[0]!, stats: { ...base.participants[0]!.stats, kills: k, deaths: d, assists: a, totalDamageDealtToChampions: dmg } }, ...others] };
};

describe("matchPerformance", () => {
  it("rates the best player of the lobby as MVP", () => {
    const perf = matchPerformance(fullMatch(12, 1, 9, 40000), 1)!;
    expect(perf.mvp).toBe(true);
    expect(perf.score).toBe(100);
    expect(matchPerformance(fullMatch(1, 9, 2, 6000), 1)!.mvp).toBe(false);
  });

  it("skips matches where the other players have no numbers", () => {
    const d = fullMatch(12, 1, 9, 40000);
    const empty = { ...d, participants: d.participants.map((p, i) => (i === 0 ? p : { ...p, stats: { ...p.stats, totalDamageDealtToChampions: 0, goldEarned: 0 } })) };
    expect(matchPerformance(empty, 1)).toBeNull();
    expect(matchPerformance(match(4, true), 1)).toBeNull();
  });
});

describe("guessLanes", () => {
  const entry = (championId: number, roleRate: number): LaneMetaEntry => ({ championId, tier: 2, rank: 1, winRate: 0.5, pickRate: 0.05, roleRate, isRip: false, games: 1000 });
  const meta = new Map<Lane, Map<number, LaneMetaEntry>>([
    ["middle", new Map([[42, entry(42, 0.6)], [711, entry(711, 0.95)]])],
    ["bottom", new Map([[42, entry(42, 0.4)]])],
  ]);

  it("gives each enemy its own lane, the most likely one overall", () => {
    // Corki (42) plays mid more often, but Vex (711) is a mid laner: Corki goes bot.
    const lanes = guessLanes([42, 711], meta);
    expect(lanes.get(711)).toBe("middle");
    expect(lanes.get(42)).toBe("bottom");
  });

  it("leaves a champion without data unplaced", () => {
    expect(guessLanes([999], meta).get(999)).toBeNull();
  });
});
