// Profile Analysis › Progress: how a player's numbers move from week to week (month to month over
// more than a year). A single week is a handful of games and jumps about, so the line is the average
// of the last few, and the week itself only a dot. Pure.
import type { MatchGame } from "./types";
import { tk } from "@/i18n";

export type ProgressMetric = "wins" | "kda" | "cs" | "vision" | "damage" | "deaths";

export const PROGRESS: Record<ProgressMetric, { label: string; digits: number; percent?: boolean; /** Fewer is better. */ low?: boolean; /** Only Summoner's Rift games count. */ rift?: boolean }> = {
  wins: { label: tk("Win rate"), digits: 0, percent: true },
  kda: { label: tk("KDA"), digits: 2 },
  cs: { label: tk("CS per minute"), digits: 1, rift: true },
  vision: { label: tk("Vision per minute"), digits: 2, rift: true },
  damage: { label: tk("Damage per minute"), digits: 0 },
  deaths: { label: tk("Deaths a game"), digits: 1, low: true },
};

export interface Step {
  /** The first moment of the week or month. */
  start: number;
  games: number;
  wins: number;
  /** The week's own value; null without games that count. */
  own: number | null;
  /** The average of this week and the ones before it (`WINDOW`), by games. */
  line: number | null;
}

export interface Progress {
  by: "week" | "month";
  steps: Step[];
  /** The line's end, and the average of everything shown. */
  now: number | null;
  usual: number | null;
}

/** Weeks (or months) the line averages. */
export const WINDOW = { week: 4, month: 3 } as const;
const DAY = 86_400_000;
const YEAR = 370 * DAY;

function startOf(at: number, by: "week" | "month"): number {
  const d = new Date(at);
  if (by === "month") return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  // Monday first; through the calendar, so a clock change moves nothing.
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
}
const nextStart = (start: number, by: "week" | "month") => {
  const d = new Date(start);
  return by === "month" ? new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getTime();
};

const isRift = (g: MatchGame) => g.mapId === 11 && g.gameMode !== "CHERRY";

/** What a metric adds up: `sum` over `per`, so any span's value is one division. */
function parts(g: MatchGame, metric: ProgressMetric): [sum: number, per: number] {
  const s = g.participants[0]!.stats;
  const min = g.gameDuration / 60;
  switch (metric) {
    case "wins":
      return [s.win ? 100 : 0, 1];
    case "kda":
      return [s.kills + s.assists, s.deaths];
    case "cs":
      return [s.totalMinionsKilled + s.neutralMinionsKilled, min];
    case "vision":
      return [s.visionScore ?? 0, min];
    case "damage":
      return [s.totalDamageDealtToChampions, min];
    case "deaths":
      return [s.deaths, 1];
  }
}

const value = (list: MatchGame[], metric: ProgressMetric): number | null => {
  if (!list.length) return null;
  let [sum, per] = [0, 0];
  for (const g of list) {
    const [a, b] = parts(g, metric);
    sum += a;
    per += b;
  }
  // Without a single death every kill and assist counts, as elsewhere.
  return sum / (metric === "kda" ? Math.max(1, per) : per);
};

export function progressOf(games: MatchGame[], metric: ProgressMetric): Progress {
  const played = games.filter((g) => g.gameDuration >= 300 && g.participants[0] && g.gameCreation > 0).sort((a, b) => a.gameCreation - b.gameCreation);
  if (!played.length) return { by: "week", steps: [], now: null, usual: null };
  const by = played[played.length - 1]!.gameCreation - played[0]!.gameCreation > YEAR ? "month" : "week";
  const counted = PROGRESS[metric].rift ? played.filter(isRift) : played;
  const groups = new Map<number, { all: MatchGame[]; counted: MatchGame[] }>();
  // Weeks without a game keep their place, or the line would hide a break.
  const last = startOf(played[played.length - 1]!.gameCreation, by);
  for (let at = startOf(played[0]!.gameCreation, by); at <= last; at = nextStart(at, by)) groups.set(at, { all: [], counted: [] });
  for (const g of played) groups.get(startOf(g.gameCreation, by))?.all.push(g);
  for (const g of counted) groups.get(startOf(g.gameCreation, by))?.counted.push(g);
  const list = [...groups];
  const steps = list.map(([start, { all, counted: own }], i): Step => {
    const window = list.slice(Math.max(0, i - WINDOW[by] + 1), i + 1).flatMap(([, x]) => x.counted);
    return { start, games: all.length, wins: all.filter((g) => g.participants[0]!.stats.win).length, own: value(own, metric), line: value(window, metric) };
  });
  return { by, steps, now: [...steps].reverse().find((s) => s.line !== null)?.line ?? null, usual: value(counted, metric) };
}

/** Whether the line's end is better (1) or worse (-1) than usual; 0 when the shown numbers are the same. */
export function trendOf(p: Progress, metric: ProgressMetric): -1 | 0 | 1 {
  if (p.now === null || p.usual === null) return 0;
  const d = Number(p.now.toFixed(PROGRESS[metric].digits)) - Number(p.usual.toFixed(PROGRESS[metric].digits));
  return d === 0 ? 0 : d > 0 !== !!PROGRESS[metric].low ? 1 : -1;
}
