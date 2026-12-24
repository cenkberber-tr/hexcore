// The numbers behind Profile Analysis' comparison of two players and its weekly summary. Pure: both
// work on matches that are already there.
import { computePlayerSummary, type ChampRowStat, type PlayerProfileSummary } from "./playerProfileAnalytics";
import type { MatchGame } from "./types";
import { tk } from "@/i18n";

export interface PlayerNumbers {
  summary: PlayerProfileSummary;
  /** Per minute, null without games to count. */
  damage: number | null;
  /** Summoner's Rift only, as minions and vision mean little elsewhere. */
  cs: number | null;
  vision: number | null;
}

export function numbersOf(games: MatchGame[]): PlayerNumbers {
  const summary = computePlayerSummary(games);
  const sum = { min: 0, damage: 0, riftMin: 0, cs: 0, vision: 0 };
  for (const g of games) {
    const s = g.participants[0]?.stats;
    // Remakes count nowhere (as in the summary).
    if (!s || g.gameDuration < 300) continue;
    const min = g.gameDuration / 60;
    sum.min += min;
    sum.damage += s.totalDamageDealtToChampions ?? 0;
    if (g.mapId !== 11) continue;
    sum.riftMin += min;
    sum.cs += (s.totalMinionsKilled ?? 0) + (s.neutralMinionsKilled ?? 0);
    sum.vision += s.visionScore ?? 0;
  }
  const per = (n: number, min: number) => (min > 0 ? n / min : null);
  return { summary, damage: per(sum.damage, sum.min), cs: per(sum.cs, sum.riftMin), vision: per(sum.vision, sum.riftMin) };
}

/** Kills and assists for each death; without a death, all of them. */
export const kdaOf = (s: PlayerProfileSummary) => (s.totalGames ? (s.avgKills + s.avgAssists) / Math.max(s.avgDeaths, 1 / s.totalGames) : null);

export interface CompareRow {
  id: string;
  label: string;
  values: [number | null, number | null];
  digits: number;
  percent?: boolean;
  /** Which player is ahead, 0 or 1; null: even, or not something to be ahead in. */
  ahead: 0 | 1 | null;
}

const ROWS: { id: string; label: string; digits: number; percent?: boolean; low?: boolean; plain?: boolean; of: (n: PlayerNumbers) => number | null }[] = [
  { id: "games", label: tk("Games"), digits: 0, plain: true, of: (n) => n.summary.totalGames },
  { id: "wins", label: tk("Win rate"), digits: 0, percent: true, of: (n) => n.summary.winRate },
  { id: "kda", label: tk("KDA"), digits: 2, of: (n) => kdaOf(n.summary) },
  { id: "kills", label: tk("Kills"), digits: 1, of: (n) => n.summary.avgKills },
  { id: "deaths", label: tk("Deaths"), digits: 1, low: true, of: (n) => n.summary.avgDeaths },
  { id: "assists", label: tk("Assists"), digits: 1, of: (n) => n.summary.avgAssists },
  { id: "kp", label: tk("Kill participation"), digits: 0, percent: true, of: (n) => n.summary.avgKillParticipation },
  { id: "damage", label: tk("Damage per minute"), digits: 0, of: (n) => n.damage },
  { id: "cs", label: tk("CS per minute"), digits: 1, of: (n) => n.cs },
  { id: "vision", label: tk("Vision per minute"), digits: 2, of: (n) => n.vision },
];

export function compareRows(a: PlayerNumbers, b: PlayerNumbers): CompareRow[] {
  return ROWS.map((r) => {
    const values = [a, b].map((n) => (n.summary.totalGames ? r.of(n) : null)) as [number | null, number | null];
    const shown = values.map((v) => (v === null ? null : Number(v.toFixed(r.digits))));
    const [x, y] = shown;
    // Ahead only where the numbers on screen differ.
    const ahead = r.plain || x == null || y == null || x === y ? null : x > y !== !!r.low ? 0 : 1;
    return { id: r.id, label: r.label, digits: r.digits, percent: r.percent, values, ahead };
  });
}

/** The champions both play, the ones they share most first. */
export function sharedChampions(a: PlayerProfileSummary, b: PlayerProfileSummary, most = 5): { championId: number; rows: [ChampRowStat, ChampRowStat] }[] {
  const of = new Map(b.champions.map((c) => [c.championId, c]));
  return a.champions
    .flatMap((c) => (of.has(c.championId) ? [{ championId: c.championId, rows: [c, of.get(c.championId)!] as [ChampRowStat, ChampRowStat] }] : []))
    .sort((x, y) => Math.min(y.rows[0].games, y.rows[1].games) - Math.min(x.rows[0].games, x.rows[1].games))
    .slice(0, most);
}

/* ---- The week ---- */

const DAYS = 7;

export interface Week {
  now: PlayerNumbers;
  before: PlayerNumbers;
  /** Seven days, the last one today. */
  days: { start: number; wins: number; losses: number }[];
  /** Hours in games. */
  hours: [number, number];
}

/** Midnight `ago` days before `now`, by the calendar (a day of a clock change isn't 24 hours). */
function midnight(now: number, ago: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ago).getTime();
}

export function weekOf(games: MatchGame[], now: number): Week {
  const from = midnight(now, DAYS - 1);
  const before = midnight(now, 2 * DAYS - 1);
  const sorted = [...games].sort((a, b) => b.gameCreation - a.gameCreation);
  const mine = sorted.filter((g) => g.gameCreation >= from && g.gameCreation <= now);
  const last = sorted.filter((g) => g.gameCreation >= before && g.gameCreation < from);
  const hours = (list: MatchGame[]) => list.reduce((n, g) => n + g.gameDuration, 0) / 3600;
  const days = Array.from({ length: DAYS }, (_, i) => {
    const start = midnight(now, DAYS - 1 - i);
    const end = midnight(now, DAYS - 2 - i);
    const played = mine.filter((g) => g.gameCreation >= start && g.gameCreation < end && g.gameDuration >= 300);
    const wins = played.filter((g) => g.participants[0]?.stats.win).length;
    return { start, wins, losses: played.length - wins };
  });
  return { now: numbersOf(mine), before: numbersOf(last), days, hours: [hours(mine), hours(last)] };
}
