// Profile Analysis › Hours: when a player plays and how it goes then, by this computer's clock, and
// what a run of games one after another does to them. Pure.
import type { MatchGame } from "./types";

export interface Tally {
  games: number;
  wins: number;
}

export interface Times {
  /** [day][hour], Monday first. */
  grid: Tally[][];
  days: Tally[];
  hours: Tally[];
  games: number;
  /** Seconds in games. */
  played: number;
}

const empty = (): Tally => ({ games: 0, wins: 0 });
const add = (x: Tally, win: boolean) => {
  x.games++;
  if (win) x.wins++;
};
const counted = (games: MatchGame[]) => games.filter((g) => g.gameDuration >= 300 && g.participants[0]);
const won = (g: MatchGame) => !!g.participants[0]!.stats.win;

export function timesOf(games: MatchGame[]): Times {
  const out: Times = { grid: Array.from({ length: 7 }, () => Array.from({ length: 24 }, empty)), days: Array.from({ length: 7 }, empty), hours: Array.from({ length: 24 }, empty), games: 0, played: 0 };
  for (const g of counted(games)) {
    const d = new Date(g.gameCreation);
    const day = (d.getDay() + 6) % 7;
    const win = won(g);
    add(out.grid[day]![d.getHours()]!, win);
    add(out.days[day]!, win);
    add(out.hours[d.getHours()]!, win);
    out.games++;
    out.played += g.gameDuration;
  }
  return out;
}

/** Three hours in a row with the best and the worst rate; the day goes on past midnight. Few games name none. */
export const SPAN = 3;
export function spans(t: Times, least = 10): { best: (Tally & { from: number }) | null; worst: (Tally & { from: number }) | null } {
  const all = t.hours
    .map((_, from) => {
      const sum = { from, ...empty() };
      for (let i = 0; i < SPAN; i++) {
        const h = t.hours[(from + i) % 24]!;
        sum.games += h.games;
        sum.wins += h.wins;
      }
      return sum;
    })
    .filter((s) => s.games >= least);
  if (all.length < 2) return { best: null, worst: null };
  const by = [...all].sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games);
  const [best, worst] = [by[0]!, by[by.length - 1]!];
  return best.wins / best.games - worst.wins / worst.games < 0.03 ? { best: null, worst: null } : { best, worst };
}

/** A longer break than this starts a new sitting. */
const BREAK_MS = 60 * 60_000;
export interface Sittings {
  count: number;
  /** Games in one, on average, and the most. */
  average: number;
  longest: number;
  /** The first game of a sitting, the second… the last entry is every later one. */
  nth: Tally[];
  /** The next game of the same sitting after a win, a defeat, and two defeats in a row. */
  afterWin: Tally;
  afterLoss: Tally;
  afterTwo: Tally;
}
export const NTH = 5;

export function sittingsOf(games: MatchGame[]): Sittings {
  const sorted = counted(games).sort((a, b) => a.gameCreation - b.gameCreation);
  const runs: MatchGame[][] = [];
  for (const g of sorted) {
    const run = runs[runs.length - 1];
    const before = run?.[run.length - 1];
    if (run && before && g.gameCreation - (before.gameCreation + before.gameDuration * 1000) < BREAK_MS) run.push(g);
    else runs.push([g]);
  }
  const out: Sittings = { count: runs.length, average: runs.length ? sorted.length / runs.length : 0, longest: Math.max(0, ...runs.map((r) => r.length)), nth: Array.from({ length: NTH }, empty), afterWin: empty(), afterLoss: empty(), afterTwo: empty() };
  for (const run of runs)
    run.forEach((g, i) => {
      const win = won(g);
      add(out.nth[Math.min(i, NTH - 1)]!, win);
      if (!i) return;
      const last = won(run[i - 1]!);
      add(last ? out.afterWin : out.afterLoss, win);
      if (i > 1 && !last && !won(run[i - 2]!)) add(out.afterTwo, win);
    });
  return out;
}
