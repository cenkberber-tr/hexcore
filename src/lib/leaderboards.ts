// Top players: the League client's own Master / Grandmaster / Challenger ladders (the client's
// server, needs League open), and the best players of one champion on any server from OP.GG.
import { invoke } from "@tauri-apps/api/core";
import { lcu } from "./lcu";
import { parseOpggTree, platformToOpggRegion } from "./externalProfile";

export type ApexTier = "CHALLENGER" | "GRANDMASTER" | "MASTER";
export type LadderQueue = "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";

export interface LadderEntry {
  position: number;
  puuid: string;
  /** "Name#TAG" once known (the ladder itself may only carry PUUIDs). */
  riotId: string | null;
  leaguePoints: number;
  wins: number;
  losses: number;
}

interface ApexStanding {
  puuid?: string;
  summonerName?: string;
  gameName?: string;
  tagLine?: string;
  leaguePoints?: number;
  wins?: number;
  losses?: number;
  position?: number;
}

/** A tier's ladder on the client's server, best first. */
export async function fetchApexLadder(queue: LadderQueue, tier: ApexTier): Promise<LadderEntry[]> {
  const raw = await lcu.get<{ divisions?: { standings?: ApexStanding[] }[] }>(`/lol-ranked/v1/apex-leagues/${queue}/${tier}`);
  const standings = (raw?.divisions ?? []).flatMap((d) => d.standings ?? []);
  const first = Math.min(...standings.map((s, i) => s.position || i + 1));
  return standings
    .filter((s) => s.puuid)
    .map((s, i) => ({
      position: s.position || i + 1,
      puuid: s.puuid!,
      riotId: s.gameName && s.tagLine ? `${s.gameName}#${s.tagLine}` : null,
      leaguePoints: s.leaguePoints ?? 0,
      wins: s.wins ?? 0,
      losses: s.losses ?? 0,
    }))
    // The client's positions lag behind LP changes: order by LP and number from the tier's first place.
    .sort((a, b) => b.leaguePoints - a.leaguePoints || a.position - b.position)
    .map((r, i) => ({ ...r, position: first + i }));
}

/** Names looked up this session (the ladders are opened again and again). */
const nameCache = new Map<string, string>();

/**
 * Riot IDs for ladder rows that came without one: asked of the client 8 at a time, one batch
 * after another. It rejects long lists (400) and throttles many single requests (429).
 */
export async function resolveLadderNames(rows: LadderEntry[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const todo: string[] = [];
  for (const r of rows) {
    if (r.riotId) continue;
    const cached = nameCache.get(r.puuid);
    if (cached) out.set(r.puuid, cached);
    else todo.push(r.puuid);
  }
  for (let i = 0; i < todo.length; i += 8) {
    const batch = todo.slice(i, i + 8);
    const found = await lcu.post<{ puuid?: string; gameName?: string; tagLine?: string }[]>("/lol-summoner/v2/summoners/puuid", batch).catch(() => null);
    for (const s of Array.isArray(found) ? found : []) {
      if (s?.puuid && s.gameName && s.tagLine) {
        const id = `${s.gameName}#${s.tagLine}`;
        nameCache.set(s.puuid, id);
        out.set(s.puuid, id);
      }
    }
  }
  return out;
}

/**
 * OP.GG's champion name from the English one: "Nunu & Willump" → NUNU_WILLUMP, "Kai'Sa" → KAISA,
 * "Dr. Mundo" → DR_MUNDO, "Renata Glasc" → RENATA_GLASC.
 */
export function opggChampionName(englishName: string): string {
  return englishName
    .replace(/['.’]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
}

export interface ChampionLeader {
  rank: number;
  /** OP.GG region of the player ("TR", "EUW"), for the worldwide list. */
  region: string;
  riotId: string;
  puuid?: string;
  profileIconId: number;
  level: number;
  /** Solo/Duo (else Flex) tier, division and LP. */
  tier?: string;
  division?: number;
  lp?: number;
  /** Games on the champion. */
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
}

const iconFromUrl = (url: unknown) => Number(/profileIcon(\d+)/.exec(String(url ?? ""))?.[1] ?? 29);

type Node = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The best players of a champion on a server (OP.GG, Master+ first). */
export async function fetchChampionLeaders(platformOrRegion: string, englishChampionName: string): Promise<ChampionLeader[]> {
  const region = platformToOpggRegion(platformOrRegion);
  const text = await invoke<string>("opgg_champion_leaderboard", {
    region,
    champion: opggChampionName(englishChampionName),
  });
  const root = parseOpggTree(text) as Node | null;
  const list = (root?.leaderboard as Node[] | undefined) ?? [];
  return list
    .map((row): ChampionLeader | null => {
      const s = row.summoner as Node | undefined;
      const gameName = String(s?.game_name ?? "").trim();
      const tag = String(s?.tagline ?? "").trim();
      if (!gameName || !tag) return null;
      const stats = (s?.league_stats as Node[] | undefined) ?? [];
      const solo = stats.find((q) => q.game_type === "SOLORANKED") ?? stats.find((q) => q.game_type === "FLEXRANKED");
      const tierInfo = solo?.tier_info as Node | undefined;
      const champ = row.most_champion_stat as Node | undefined;
      return {
        rank: num(row.rank),
        region,
        riotId: `${gameName}#${tag}`,
        puuid: typeof s?.puuid === "string" ? s.puuid : undefined,
        profileIconId: iconFromUrl(s?.profile_image_url),
        level: num(s?.level),
        tier: typeof tierInfo?.tier === "string" ? tierInfo.tier : undefined,
        division: num(tierInfo?.division) || undefined,
        lp: tierInfo ? num(tierInfo.lp) : undefined,
        games: num(champ?.play),
        wins: num(champ?.win),
        kills: num(champ?.kill),
        deaths: num(champ?.death),
        assists: num(champ?.assist),
      };
    })
    .filter((x): x is ChampionLeader => x !== null)
    .sort((a, b) => a.rank - b.rank);
}

/** Every server OP.GG ranks (its own region codes). */
export const OPGG_LEADERBOARD_REGIONS = ["KR", "EUW", "NA", "EUNE", "TR", "BR", "JP", "LAN", "LAS", "OCE", "RU", "ME", "SG", "TW", "VN", "PH", "TH"];

/**
 * The best players of a champion on every server: each server's list, four servers at a time
 * (OP.GG has no worldwide one). Servers that fail are left out.
 */
export async function fetchChampionLeadersWorld(englishChampionName: string, onProgress?: (done: number, total: number) => void): Promise<ChampionLeader[]> {
  const all: ChampionLeader[] = [];
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < OPGG_LEADERBOARD_REGIONS.length) {
        const region = OPGG_LEADERBOARD_REGIONS[next++]!;
        all.push(...(await fetchChampionLeaders(region, englishChampionName).catch(() => [])));
        onProgress?.(++done, OPGG_LEADERBOARD_REGIONS.length);
      }
    }),
  );
  return all;
}

export type LeaderSort = "score" | "games" | "winRate" | "rank";

const TIER_ORDER = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];

/** One number for a rank: tier, then division (I best), then LP. */
export function rankScore(l: Pick<ChampionLeader, "tier" | "division" | "lp">): number {
  const tier = TIER_ORDER.indexOf((l.tier ?? "").toUpperCase());
  if (tier < 0) return -1;
  const division = tier >= 7 ? 0 : 4 - (l.division ?? 4);
  return tier * 100_000 + division * 10_000 + (l.lp ?? 0);
}

/**
 * The order of a list:
 * - games: games on the champion, most first (ties: win rate);
 * - winRate: win rate, highest first, among players with at least 20 games (the rest after them);
 * - rank: tier, division and LP, highest first.
 */
export function sortLeaders(list: ChampionLeader[], by: LeaderSort, avg: ChampionAverage | null = null): ChampionLeader[] {
  const wr = (l: ChampionLeader) => (l.games > 0 ? l.wins / l.games : 0);
  const sorted = [...list];
  if (by === "score") sorted.sort((a, b) => leaderScore(b, avg) - leaderScore(a, avg) || b.games - a.games);
  else if (by === "games") sorted.sort((a, b) => b.games - a.games || wr(b) - wr(a));
  else if (by === "winRate") sorted.sort((a, b) => Number(b.games >= 20) - Number(a.games >= 20) || wr(b) - wr(a) || b.games - a.games);
  else sorted.sort((a, b) => rankScore(b) - rankScore(a) || b.games - a.games);
  return sorted;
}

export interface ChampionAverage {
  winRate: number;
  kda: number;
}

/** A champion's ranked win rate and KDA over every lane (OP.GG), the yardstick for the score. */
export async function fetchChampionAverage(englishChampionName: string): Promise<ChampionAverage | null> {
  try {
    const text = await invoke<string>("opgg_champion_average", { champion: opggChampionName(englishChampionName) });
    const root = parseOpggTree(text) as Node | null;
    const avg = ((root?.data as Node | undefined)?.summary as Node | undefined)?.average_stats as Node | undefined;
    const winRate = num(avg?.win_rate);
    const kda = num(avg?.kda);
    return winRate > 0 && kda > 0 ? { winRate, kda } : null;
  } catch {
    return null;
  }
}

/**
 * The League of Graphs ranking score, as far as OP.GG's season totals allow:
 * - each tier up multiplies by 5 (a division is a quarter of a tier; from the player's current
 *   rank, not each game's average enemy tier);
 * - a win rate 1.5× the champion's average multiplies by 2 (2.25× by 4, and so on);
 * - a KDA 2× the champion's average multiplies by 3;
 * - under 20 games: not ranked (0); 20 to 80 games: scaled by games / 80.
 * Not computable from these totals: the 30-day part, per-game enemy tiers and Flex games
 * counting 0.4.
 */
export function leaderScore(l: ChampionLeader, avg: ChampionAverage | null): number {
  if (l.games < 20) return 0;
  const tier = TIER_ORDER.indexOf((l.tier ?? "").toUpperCase());
  const steps = tier < 0 ? 0 : tier + (tier >= 7 ? 0 : (4 - (l.division ?? 4)) / 4);
  let score = 5 ** steps;
  if (avg) {
    const wr = l.wins / l.games;
    const kda = (l.kills + l.assists) / Math.max(1, l.deaths);
    if (wr > 0) score *= 2 ** (Math.log(wr / avg.winRate) / Math.log(1.5));
    if (kda > 0) score *= 3 ** (Math.log(kda / avg.kda) / Math.log(2));
  }
  if (l.games < 80) score *= l.games / 80;
  return score;
}
