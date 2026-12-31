// You and your friends by rank (/lol-social-leaderboard), and how far each moved in a week. The client
// only knows today's rank: Hexcore writes one down a day (hooks/useFriendRanks.ts) and compares. Pure.
import type { LadderEntry, LadderQueue } from "./leaderboards";

export interface FriendRow {
  puuid: string;
  gameName: string;
  tagLine: string;
  tier: string;
  division: string;
  leaguePoints: number;
  wins: number;
  isProvisional?: boolean;
  leaderboardPosition: number;
}

export interface FriendLadder {
  rowData?: FriendRow[];
}

export const friendLadderPath = (queue: LadderQueue) => `/lol-social-leaderboard/v1/social-leaderboard-data?queueType=${queue}`;

export type FriendEntry = LadderEntry & { tier: string; division?: string };

const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"];
const APEX = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"]);
const DIVISIONS = ["IV", "III", "II", "I"];

/** A rank as one number, in LP: a division is 100. Null without a rank. */
export function rankPoints(tier: string, division: string | undefined, lp: number): number | null {
  if (APEX.has(tier)) return TIERS.length * 400 + lp;
  const t = TIERS.indexOf(tier);
  const d = DIVISIONS.indexOf(division ?? "");
  return t < 0 || d < 0 ? null : t * 400 + d * 100 + lp;
}

const pointsOf = (r: FriendRow) => rankPoints(r.tier, r.division, r.leaguePoints);

/** Best first, numbered anew (the client sends the last one first); those without a rank are left out. */
export function friendEntries(data: FriendLadder | null | undefined): FriendEntry[] {
  return (data?.rowData ?? [])
    .filter((r) => r.puuid && pointsOf(r) !== null)
    .sort((a, b) => pointsOf(b)! - pointsOf(a)! || b.wins - a.wins)
    .map((r, i) => ({
      position: i + 1,
      puuid: r.puuid,
      riotId: r.gameName ? `${r.gameName}#${r.tagLine}` : null,
      leaguePoints: r.leaguePoints,
      wins: r.wins,
      losses: 0,
      tier: r.tier,
      division: APEX.has(r.tier) ? undefined : r.division,
    }));
}

const DAY = 86_400_000;
export const WEEK = 7 * DAY;

/** Per queue and player: the first rank seen on each of the last days, oldest first. */
export type RankHistory = Partial<Record<LadderQueue, Record<string, { at: number; points: number }[]>>>;

const dayOf = (at: number) => new Date(at).toDateString();

/** With today's ranks written down; the same object when nothing is new. */
export function writeDown(history: RankHistory, queue: LadderQueue, data: FriendLadder | null | undefined, now: number): RankHistory {
  const rows = (data?.rowData ?? []).filter((r) => r.puuid && pointsOf(r) !== null);
  const old = history[queue] ?? {};
  const fresh = rows.filter((r) => !old[r.puuid]?.some((x) => dayOf(x.at) === dayOf(now)));
  if (!fresh.length) return history;
  const next = { ...old };
  for (const r of fresh) next[r.puuid] = [...(old[r.puuid] ?? []), { at: now, points: pointsOf(r)! }];
  // One day more than the week, so there is always one to compare with.
  for (const [id, list] of Object.entries(next)) {
    const kept = list.filter((x) => now - x.at < WEEK + DAY);
    if (kept.length) next[id] = kept;
    else delete next[id];
  }
  return { ...history, [queue]: next };
}

/** LP won or lost since the oldest rank written down; null until there is one of an earlier day. */
export function weekChange(history: RankHistory, queue: LadderQueue, e: FriendEntry, now: number): { points: number; since: number } | null {
  const first = history[queue]?.[e.puuid]?.[0];
  const points = rankPoints(e.tier, e.division, e.leaguePoints);
  if (!first || points === null || dayOf(first.at) === dayOf(now)) return null;
  return { points: points - first.points, since: first.at };
}
