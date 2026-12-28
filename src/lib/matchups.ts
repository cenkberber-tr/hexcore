// Profile Analysis › Matchups: how a player does against each champion across their own position.
// Summoner's Rift only, as nothing else has positions. Pure.
import { isCustomMatch } from "./countedGames";
import { findMyParticipantInDetail, matchDetailToSummary, type PlayerIdentity } from "./seasonMatchLoader";
import type { MatchDetail, MatchGame } from "./types";

export const LANES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
export type Lane = (typeof LANES)[number];

export interface LaneGame {
  game: MatchGame;
  lane: Lane;
  mine: number;
  enemy: number;
  win: boolean;
  /** Gold and minions a minute more than the opponent at the end; null where a source leaves them out. */
  gold: number | null;
  cs: number | null;
}

export interface Matchup {
  enemy: number;
  games: number;
  wins: number;
  winRate: number;
  kda: number;
  gold: number | null;
  cs: number | null;
  /** Newest first. */
  list: LaneGame[];
}

const laneOf = (p: { stats: { teamPosition?: string } }) => LANES.find((l) => l === (p.stats.teamPosition ?? "").toUpperCase());

/** `unknown`: games in a position whose opponent no source tells. */
export function laneGames(details: MatchDetail[], identity: PlayerIdentity): { games: LaneGame[]; unknown: number } {
  const out: LaneGame[] = [];
  let unknown = 0;
  for (const d of details) {
    if (d.gameDuration < 300 || isCustomMatch(d)) continue;
    const me = findMyParticipantInDetail(d, identity);
    const lane = me && laneOf(me);
    if (!me || !lane) continue;
    // Two in one position (a source's guess, a swap): nobody can say who stood opposite.
    const opposite = d.participants.filter((p) => p.teamId !== me.teamId && laneOf(p) === lane);
    const them = opposite[0];
    const game = matchDetailToSummary(d, identity);
    if (!game || game.mapId !== 11) continue;
    if (opposite.length !== 1 || !them?.championId) {
      unknown++;
      continue;
    }
    const min = d.gameDuration / 60;
    const farm = (p: typeof me) => p.stats.totalMinionsKilled + p.stats.neutralMinionsKilled;
    out.push({
      game,
      lane,
      mine: me.championId,
      enemy: them.championId,
      win: !!me.stats.win,
      gold: me.stats.goldEarned > 0 && them.stats.goldEarned > 0 ? me.stats.goldEarned - them.stats.goldEarned : null,
      cs: farm(me) > 0 && farm(them) > 0 ? (farm(me) - farm(them)) / min : null,
    });
  }
  return { games: out.sort((a, b) => b.game.gameCreation - a.game.gameCreation), unknown };
}

const mean = (list: (number | null)[]) => {
  const known = list.filter((n): n is number => n !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
};

/** By the champion across, most met first. */
export function matchupsOf(games: LaneGame[]): Matchup[] {
  const by = new Map<number, LaneGame[]>();
  for (const g of games) by.set(g.enemy, [...(by.get(g.enemy) ?? []), g]);
  return [...by]
    .map(([enemy, list]) => {
      const wins = list.filter((g) => g.win).length;
      const sum = (of: (s: MatchGame["participants"][number]["stats"]) => number) => list.reduce((n, g) => n + of(g.game.participants[0]!.stats), 0);
      return { enemy, games: list.length, wins, winRate: (wins / list.length) * 100, kda: sum((s) => s.kills + s.assists) / Math.max(1, sum((s) => s.deaths)), gold: mean(list.map((g) => g.gold)), cs: mean(list.map((g) => g.cs)), list };
    })
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);
}

/** Fewer meetings than this name nobody a good or a bad matchup. */
export const MATCHUP_MIN = 3;
/** Games at the player's usual rate mixed in, so 3 of 3 doesn't beat 14 of 16. */
const PRIOR = 4;

/** The best and the worst, each only past the player's usual win rate. */
export function extremes(list: Matchup[], n = 5): { best: Matchup[]; worst: Matchup[] } {
  const games = list.reduce((s, m) => s + m.games, 0);
  const usual = games ? list.reduce((s, m) => s + m.wins, 0) / games : 0;
  const sure = (m: Matchup) => (m.wins + PRIOR * usual) / (m.games + PRIOR) - usual;
  const known = list.filter((m) => m.games >= MATCHUP_MIN).map((m) => ({ m, d: sure(m) }));
  return {
    best: known.filter((x) => x.d > 0.001).sort((a, b) => b.d - a.d).slice(0, n).map((x) => x.m),
    worst: known.filter((x) => x.d < -0.001).sort((a, b) => a.d - b.d).slice(0, n).map((x) => x.m),
  };
}
