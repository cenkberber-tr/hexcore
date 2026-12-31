// A player's games as the live game panel counts them: only what it adds up, in this mode or in
// all of them, over the last 30 days or the season. They come from Riot's match history service
// (the client's own list doesn't answer in time for ten players at once), page by page, two
// players at a time. They are kept (lib/liveHistoryStore): next time only the new ones are asked for.
import type { Lane } from "./laneMeta";
import { ARENA_QUEUES, REMAKE_S, type LivePlayer, type LiveRank, type LiveRecent, type LiveRecord, RECENT_GAMES } from "./liveGame";
import { seasonStartMs } from "@/lib/season";
import { readHistory, writeHistory, type SavedHistory } from "./liveHistoryStore";
import { fetchSgpRows } from "./matchAnalytics";

/** One finished game of a player. */
export interface HistoryRow {
  id: number;
  /** When it began (epoch ms). */
  at: number;
  queueId: number;
  championId: number;
  /** Where they played, on Summoner's Rift. */
  lane?: Lane;
  seconds: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
}

export interface LiveHistory {
  /** Newest first. */
  rows: HistoryRow[];
  /** Every game since then is in `rows` (epoch ms). */
  since: number;
}

export interface LiveScope {
  mode: "all" | "this";
  period: "month" | "season";
}

const MONTH_MS = 30 * 86_400_000;
export const scopeStart = (period: LiveScope["period"], now: number) => (period === "month" ? now - MONTH_MS : seasonStartMs(now));

/** Normal games on Summoner's Rift count as one mode: draft, blind, Quickplay and Swiftplay. */
const NORMALS = new Set([400, 430, 480, 490]);
/** ARAM: Mayhem is played in more than one queue, and so was every kind of Arena. */
const MAYHEMS = new Set([2400, 2410, 3270]);
const ONE_MODE = [NORMALS, MAYHEMS, ARENA_QUEUES];
export const sameMode = (a: number, b: number) => a === b || ONE_MODE.some((m) => m.has(a) && m.has(b));

/** Custom and practice games (no queue) and remakes don't count. */
const counts = (r: HistoryRow) => r.queueId > 0 && r.seconds >= REMAKE_S;

export interface ScopedNumbers {
  /** On the champion played now. */
  champion: LiveRecord;
  /** On every champion. */
  all: LiveRecord;
  /** All of the period's games are in; until then the numbers still grow. */
  whole: boolean;
}

export function numbersOf(h: LiveHistory, championId: number, queueId: number, scope: LiveScope, now: number): ScopedNumbers {
  const from = scopeStart(scope.period, now);
  const empty = (): LiveRecord => ({ games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 });
  const add = (to: LiveRecord, r: HistoryRow) => {
    to.games++;
    to.wins += r.win ? 1 : 0;
    to.kills += r.kills;
    to.deaths += r.deaths;
    to.assists += r.assists;
  };
  const out: ScopedNumbers = { champion: empty(), all: empty(), whole: h.since <= from };
  for (const r of h.rows) {
    if (r.at < from || !counts(r) || (scope.mode === "this" && !sameMode(r.queueId, queueId))) continue;
    add(out.all, r);
    if (r.championId === championId) add(out.champion, r);
  }
  return out;
}

const RANKED: Record<LiveRank["queue"], number> = { solo: 420, flex: 440 };
type Ranked<T> = Record<LiveRank["queue"], T>;

/** Won and lost in a ranked queue this season; null until all of the season's games are in. */
export function rankedRecord(h: LiveHistory | undefined, queue: LiveRank["queue"], now: number): { games: number; wins: number } | null {
  const from = scopeStart("season", now);
  if (!h || h.since > from) return null;
  const rows = h.rows.filter((r) => r.at >= from && r.queueId === RANKED[queue] && counts(r));
  return { games: rows.length, wins: rows.filter((r) => r.win).length };
}

/** Numbers of games; null: not known (yet). */
export interface GameCount extends Ranked<number | null> {
  all: number | null;
  /** Older games of the period are still coming. */
  more: boolean;
}

/** How many games someone played, whatever the panel is set to. `official`: the games each rank of the season is made of; `exact`: from the client itself, so nothing else counts. */
export function gameCounts(h: LiveHistory | undefined, official: Ranked<number>, now: number, exact = false): Record<LiveScope["period"], GameCount> {
  const count = (period: LiveScope["period"]): GameCount => {
    const from = scopeStart(period, now);
    const more = !!h && h.since > from;
    if (!h || more) return { all: null, solo: null, flex: null, more };
    const rows = h.rows.filter((r) => r.at >= from && counts(r));
    const of = (queueId: number) => rows.filter((r) => r.queueId === queueId).length;
    return { all: rows.length, solo: of(RANKED.solo), flex: of(RANKED.flex), more };
  };
  const season = count("season");
  // The rank's own count is there before the last page is in, and right where a page is missing.
  const best = (queue: LiveRank["queue"]) => (exact && official[queue]) || Math.max(season[queue] ?? 0, official[queue]) || season[queue];
  const [solo, flex] = [best("solo"), best("flex")];
  return { month: count("month"), season: { ...season, solo, flex, all: season.all === null ? null : Math.max(season.all, (solo ?? 0) + (flex ?? 0)) } };
}

/** The last games with a lane that say where someone plays. */
const LANE_GAMES = 50;
/** Fewer say nothing. */
const LANE_ENOUGH = 10;

export interface LanesPlayed {
  /** How many games it is told from. */
  games: number;
  /** Where they play most, and a second lane played nearly as often. Empty: too few games. */
  mains: Lane[];
  /** On the lane they have now. */
  here: { games: number; wins: number };
  /** Their own lane, one they play now and then, or one they hardly ever play; null: not known. */
  fit: "main" | "some" | "rare" | null;
}

export function lanesPlayed(h: LiveHistory, lane: Lane | null | undefined): LanesPlayed {
  const rows = h.rows.filter((r) => r.lane && counts(r)).slice(0, LANE_GAMES);
  const by = new Map<Lane, number>();
  for (const r of rows) by.set(r.lane!, (by.get(r.lane!) ?? 0) + 1);
  const known = rows.length >= LANE_ENOUGH;
  const mains = known ? [...by].sort((a, b) => b[1] - a[1]).slice(0, 2).filter(([, n], i) => i === 0 || n / rows.length >= 0.25).map(([l]) => l) : [];
  const on = rows.filter((r) => r.lane === lane);
  const fit = !known || !lane ? null : mains.includes(lane) ? "main" : on.length / rows.length < 0.1 ? "rare" : "some";
  return { games: rows.length, mains, here: { games: on.length, wins: on.filter((r) => r.win).length }, fit };
}

/** Queues that can give a lane nobody asked for: Draft Pick and both ranked ones. */
const FILLS = new Set([400, 420, 440]);
/** A lane they hardly ever play, in a queue that fills: the game itself doesn't tell, so it stays a guess. */
export const looksFilled = (p: Pick<LivePlayer, "laneGuess">, queueId: number, lanes: LanesPlayed | undefined): boolean => FILLS.has(queueId) && !p.laneGuess && lanes?.fit === "rare";

/** The last games, in any mode. */
export function lastGames(h: LiveHistory, championId: number): LiveRecent {
  const out: LiveRecent = { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, results: [], onChampion: 0, championWins: 0 };
  for (const r of h.rows.filter(counts).slice(0, RECENT_GAMES)) {
    out.games++;
    out.wins += r.win ? 1 : 0;
    out.kills += r.kills;
    out.deaths += r.deaths;
    out.assists += r.assists;
    out.results.push(r.win);
    if (r.championId !== championId) continue;
    out.onChampion++;
    out.championWins += r.win ? 1 : 0;
  }
  return out;
}

/** Whether there is anyone whose games can be asked for: only the client's own server has them. */
export const hasHistories = (players: LivePlayer[]) => players.some((p) => !!p.puuid || !!p.history);

const PAGE = 50;
/** More than anyone looks at in a game; a season longer than this is counted up to here. */
const MOST = 1500;
const KEEP_MS = 10 * 60_000;
const AT_ONCE = 2;
/** The first page of a player whose games are kept: mostly there are only a few new ones. */
const FIRST = 20;
const OVERLAP = 5;

interface Held extends LiveHistory {
  startedAt: number;
  /** Where the next page begins. */
  next: number;
  running: Promise<void> | null;
  /** From this computer, until the new games reach it. */
  saved: SavedHistory | null;
  ready: Promise<void> | null;
}
const held = new Map<string, Held>();

let free = AT_ONCE;
const queue: (() => void)[] = [];
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (free > 0) free--;
  else await new Promise<void>((go) => queue.push(go));
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else free++;
  }
}

export const heldHistory = (puuid: string): LiveHistory | undefined => {
  const h = held.get(puuid);
  return h && h.rows.length + h.next > 0 && Date.now() - h.startedAt < KEEP_MS ? { rows: h.rows, since: h.since } : undefined;
};

const newest = (rows: HistoryRow[]) => rows.sort((a, b) => b.at - a.at);
const joined = (a: HistoryRow[], b: HistoryRow[]) => {
  const ids = new Set(a.map((r) => r.id));
  return newest([...a, ...b.filter((r) => !ids.has(r.id))]);
};

const TRIES = 3;
/**
 * A page of games. Now and then the service gives one without the games in it, or one it gave before: counted
 * as read, its games would be missing for good. Such a page is asked for again, and is an error in the end.
 */
async function goodPage(puuid: string, start: number, count: number, known: HistoryRow[]): Promise<{ rows: HistoryRow[]; raw: number }> {
  const ids = new Set(known.map((r) => r.id));
  for (let i = 1; ; i++) {
    const page = await fetchSgpRows(puuid, start, count);
    const fresh = page.rows.some((r) => !ids.has(r.id));
    // The end of a history can be all known: a few games are read twice.
    if (page.rows.length === page.raw && (fresh || page.raw <= OVERLAP)) return page;
    if (i < TRIES) continue;
    // Single games the service has nothing on are left out.
    if (fresh) return page;
    throw new Error("match history: a page without its games");
  }
}

/** The next page into `h`. Once it reaches a game kept from before, everything kept is in too. */
async function nextPage(puuid: string, h: Held): Promise<void> {
  const count = h.saved ? FIRST : PAGE;
  const page = await goodPage(puuid, h.next, count, h.rows);
  const start = h.next;
  h.next += page.raw;
  h.rows = joined(h.rows, page.rows);
  const oldest = page.rows.reduce((least, r) => Math.min(least, r.at), Infinity);
  h.since = page.raw < count || h.next >= MOST ? 0 : Math.min(h.since, oldest);
  const { saved } = h;
  if (!saved) return;
  const at = page.rows.findIndex((r) => r.id === saved.rows[0]!.id);
  if (at >= 0) {
    h.rows = joined(h.rows, saved.rows);
    h.since = Math.min(h.since, saved.since);
    // A few games are read twice rather than one left out.
    h.next = Math.max(h.next, start + at + saved.raw - OVERLAP);
    h.saved = null;
  } else if (h.since <= saved.rows[0]!.at) h.saved = null;
}

/**
 * Loads a player's games back to `from`, telling after each page; what this computer kept shows at
 * once. Stops when `on` turns false; throws when a page can't be had.
 */
export async function loadHistory(puuid: string, from: number, tell: (h: LiveHistory) => void, on: () => boolean): Promise<void> {
  let h = held.get(puuid);
  if (!h || Date.now() - h.startedAt >= KEEP_MS) held.set(puuid, (h = { rows: [], since: Infinity, startedAt: Date.now(), next: 0, running: null, saved: null, ready: null }));
  const mine = h;
  mine.ready ??= readHistory(puuid, scopeStart("season", Date.now()))
    .catch(() => null)
    .then((saved) => void (mine.saved = saved));
  await mine.ready;
  if (on() && mine.saved) tell({ rows: joined(mine.rows, mine.saved.rows), since: Infinity });
  let asked = false;
  while (on() && mine.since > from) {
    // One asker at a time: the page another one waits for is taken from it.
    mine.running ??= inTurn(async () => {
      if (on()) await nextPage(puuid, mine);
    }).finally(() => (mine.running = null));
    asked = true;
    await mine.running;
    if (on() && mine.next > 0) tell({ rows: mine.saved ? joined(mine.rows, mine.saved.rows) : mine.rows, since: mine.since });
  }
  // Not half of it: what lies between the new games and the kept ones would be missing for good.
  if (asked && mine.since <= from && mine.rows.length) void writeHistory(puuid, { rows: mine.rows, since: mine.since, raw: mine.next }).catch(() => undefined);
}

/** Asked again after these when a page couldn't be had: Arena's eighteen players are a lot at once. */
const AGAIN = [10_000, 30_000];

/** `loadHistory`, going on from where it failed. */
export async function loadHistoryPatiently(puuid: string, from: number, tell: (h: LiveHistory) => void, on: () => boolean): Promise<void> {
  for (const ms of AGAIN) {
    try {
      return await loadHistory(puuid, from, tell, on);
    } catch {
      await new Promise((go) => setTimeout(go, ms));
      if (!on()) return;
    }
  }
  await loadHistory(puuid, from, tell, on);
}

export const forgetHistories = () => held.clear();
