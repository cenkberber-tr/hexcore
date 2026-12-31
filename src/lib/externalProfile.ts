// External Cloudflare-free profile and match-history engine powered by
// OP.GG Public MCP (https://mcp-api.op.gg/mcp) and U.GG GraphQL (https://u.gg/api).
// Provides full profile stats, previous-season badges, average enemy tier,
// paginated matches, and encounter checking both offline and as an online fallback.
import { invoke } from "@tauri-apps/api/core";
import { extractEncounter, mergePastNameSources, normalizePastNameRecords, primeMatchDetailCache, isLegacyNameTime, type EncounterMatch, type PastNameCoverage, type PastNameRecord, type PastNameScanResult, type PastNameSource } from "./matchAnalytics";
import type { ChampRowStat } from "./playerProfileAnalytics";
import { currentSeasonYear } from "./season";
import { findSeenPuuid } from "./seenPlayers";
import type { MatchDetail, MatchGame, RankedQueue } from "./types";
import { ROMAN_NUM, canonicalPlatform, externalPuuid, platformToOpggRegion, platformToUggRegion } from "@/lib/external/regions";
import type { AverageTierInfo, ExternalMatchesPage, ExternalProfile, LpHistoryPoint, PreviousSeasonBadge } from "@/lib/external/types";
import { deduplicatePreviousSeasons } from "@/lib/external/seasons";
import { mergeRankedQueue } from "@/lib/external/lpSeries";
import { extractIconFromUrl, normalizeDivision, normalizeTierName, parseOpggMatches, parseOpggProfile } from "@/lib/external/opggPage";
import { type UggMatchSummary, mapUggQueue, normalizeUggMatch, normalizeUggProfile, uggMatchMeta } from "@/lib/external/ugg";
import { type OpggV3GameJson, type OpggV3ProfileJson, normalizeOpggV3Games, normalizeOpggV3Profile, opggPlayer } from "@/lib/external/opggV3";
export { platformToUggRegion, platformToOpggRegion, canonicalPlatform, externalPuuid } from "@/lib/external/regions";
export type { PreviousSeasonPeak, PreviousSeasonBadge, LpHistoryPoint, AverageTierInfo, ExternalProfile, ExternalMatchesPage } from "@/lib/external/types";
export { displaySeasonLabel, normalizeSeasonLabel, deduplicatePreviousSeasons } from "@/lib/external/seasons";
export { mergeRankedQueue, buildSeasonLpSeries } from "@/lib/external/lpSeries";
export { parseOpggTree, extractIconFromUrl, parseOpggProfile, computeAverageTier, parseOpggMatches } from "@/lib/external/opggPage";
export type { OpggNode } from "@/lib/external/opggPage";
export { normalizeUggProfile, registerExternalMatchMeta, seedUggMatchMetaForPlayer, hasUggMatchMeta, hasFullDetailStats, normalizeUggMatchDetail, normalizeUggBuildDeepDive, fetchPlayerMatchBuild, fetchUggMatchDetail, normalizeUggMatch } from "@/lib/external/ugg";
export type { UggMatchSummary, PlayerBuildDeepDive } from "@/lib/external/ugg";
export { opggPlayer, normalizeOpggV3Profile, normalizeOpggV3Games } from "@/lib/external/opggV3";

/**
 * Merge OP.GG full-scoreboard matches with U.GG paginated matches, keeping OP.GG's
 * richer 10-player stats when both providers report the same game (OP.GG uses opaque
 * hashed game IDs, so matching pairs by champion + timestamp + duration).
 */
/** True when an OP.GG item (whose created_at is match end time) and a U.GG item refer to the same match. */
export function sameExternalMatch(
  a: { gameId: number; championId?: number; gameCreation: number; gameDuration: number; queueId?: number },
  b: { gameId: number; championId?: number; gameCreation: number; gameDuration: number; queueId?: number },
): boolean {
  if (a.gameId === b.gameId) return true;
  if (a.queueId && b.queueId && a.queueId !== b.queueId) return false;
  if (a.championId !== undefined && b.championId !== undefined && a.championId !== b.championId) return false;
  if (Math.abs(a.gameDuration - b.gameDuration) > 15) return false;
  const durMs = Math.max(a.gameDuration, b.gameDuration) * 1000;
  return (
    Math.abs(a.gameCreation - b.gameCreation) <= 180_000 ||
    Math.abs(a.gameCreation - durMs - b.gameCreation) <= 180_000 ||
    Math.abs(a.gameCreation + durMs - b.gameCreation) <= 180_000
  );
}
/**
 * Merge OP.GG full-scoreboard matches with U.GG paginated matches, keeping OP.GG's
 * richer 10-player stats when both providers report the same game (OP.GG uses opaque
 * hashed game IDs and end-of-game timestamps, so match by champion + duration + start/end window).
 */
export function mergeExternalGames(
  opggItems: { game: MatchGame; detail: MatchDetail }[],
  uggItems: { game: MatchGame; detail: MatchDetail }[],
): MatchGame[] {
  const merged = [...opggItems];
  for (const ug of uggItems) {
    const matchIdx = merged.findIndex((og) =>
      sameExternalMatch(
        {
          gameId: og.game.gameId,
          championId: og.game.participants[0]?.championId,
          gameCreation: og.game.gameCreation,
          gameDuration: og.game.gameDuration,
        },
        {
          gameId: ug.game.gameId,
          championId: ug.game.participants[0]?.championId,
          gameCreation: ug.game.gameCreation,
          gameDuration: ug.game.gameDuration,
        },
      ),
    );
    if (matchIdx >= 0) {
      const matchedOp = merged[matchIdx]!;
      // Prefer U.GG's 10-player roster & real Riot gameId when OP.GG returned only a 1-player stub.
      if (matchedOp.detail.participants.length < 2 && ug.detail.participants.length >= 2) {
        merged[matchIdx] = ug;
      } else {
        // Carry over U.GG's matchId & version so OP.GG-sourced games can still open Build & Runes deep dives.
        const ugMeta = uggMatchMeta.get(ug.game.gameId);
        if (ugMeta && !uggMatchMeta.has(matchedOp.game.gameId)) {
          uggMatchMeta.set(matchedOp.game.gameId, {
            ...ugMeta,
            gameId: matchedOp.game.gameId,
            uggMatchId: ugMeta.uggMatchId ?? ug.game.gameId,
          });
        }
      }
    } else {
      merged.push(ug);
    }
  }
  merged.sort((a, b) => b.game.gameCreation - a.game.gameCreation);
  for (const item of merged) {
    primeMatchDetailCache(item.detail);
  }
  return merged.map((x) => x.game);
}
function isNetworkOrServerError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /failed to fetch|network|timeout|timed out|econnrefused|enotfound|dns|socket|status 5\d\d|502|503|504/i.test(
    msg,
  );
}
export async function fetchExternalProfile(
  gameName: string,
  tagLine: string,
  platformOrRegion: string,
  puuidHint?: string,
): Promise<ExternalProfile> {
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const uggRegion = platformToUggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);

  let targetName = gameName;
  let targetTag = tagLine;
  let puuidFallbackProfile: ExternalProfile | null = null;
  if (puuidHint && !puuidHint.startsWith("ext:")) {
    try {
      const byP = await invoke<OpggV3ProfileJson | null>("opgg_v3_by_puuid", {
        region: opggRegion,
        puuid: puuidHint,
      });
      if (byP?.game_name && byP?.tagline) {
        targetName = byP.game_name;
        targetTag = byP.tagline;
        puuidFallbackProfile = normalizeOpggV3Profile(byP, {
          gameName: targetName,
          tagLine: targetTag,
          platformId,
        });
      }
    } catch {
      /* continue with Riot ID lookup */
    }
  }

  const [opV3Res, opMcpRes, ugRes] = await Promise.allSettled([
    opggPlayer(opggRegion, targetName, targetTag).then((raw) => normalizeOpggV3Profile(raw, { gameName: targetName, tagLine: targetTag, platformId })),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_get_summoner_profile",
      region: opggRegion,
      gameName: targetName,
      tagLine: targetTag,
    }).then((txt) => parseOpggProfile(txt, { gameName: targetName, tagLine: targetTag, platformId })),
    invoke<unknown>("ugg_profile", {
      regionId: uggRegion,
      gameName: targetName,
      tagLine: targetTag,
      seasonYear: currentSeasonYear(),
    }).then((raw) => normalizeUggProfile(raw, { gameName: targetName, tagLine: targetTag, platformId })),
  ]);

  const opV3 = (opV3Res.status === "fulfilled" ? opV3Res.value : null) ?? puuidFallbackProfile;
  const opMcp = opMcpRes.status === "fulfilled" ? opMcpRes.value : null;
  const ug = ugRes.status === "fulfilled" ? ugRes.value : null;

  if (!opV3 && !opMcp && !ug) {
    if (
      opV3Res.status === "rejected" &&
      opMcpRes.status === "rejected" &&
      ugRes.status === "rejected" &&
      (isNetworkOrServerError(opV3Res.reason) ||
        isNetworkOrServerError(opMcpRes.reason) ||
        isNetworkOrServerError(ugRes.reason))
    ) {
      throw new Error("NETWORK_ERROR");
    }
    throw new Error("PLAYER_NOT_FOUND");
  }

  const collectPreviousNames = (...lists: (string[] | undefined)[]): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    const activeLow = (opV3?.gameName || opMcp?.gameName || ug?.gameName || targetName).trim().toLowerCase();
    for (const list of lists) {
      for (const n of list ?? []) {
        const clean = n.trim();
        const low = clean.toLowerCase();
        if (!clean || low === activeLow || seen.has(low)) continue;
        seen.add(low);
        out.push(clean);
      }
    }
    return out;
  };

  const soloQueue = mergeRankedQueue(mergeRankedQueue(opV3?.soloQueue, opMcp?.soloQueue), ug?.soloQueue);
  const flexQueue = mergeRankedQueue(mergeRankedQueue(opV3?.flexQueue, opMcp?.flexQueue), ug?.flexQueue);
  const previousSeasons = deduplicatePreviousSeasons(
    ug?.previousSeasons ?? [],
    opV3?.previousSeasons ?? [],
    opMcp?.previousSeasons ?? [],
  );
  const flexPreviousSeasons = deduplicatePreviousSeasons(
    ug?.flexPreviousSeasons ?? [],
    opV3?.flexPreviousSeasons ?? [],
    opMcp?.flexPreviousSeasons ?? [],
  );
  const lpHistory = opMcp?.lpHistory?.length ? opMcp.lpHistory : opV3?.lpHistory?.length ? opV3.lpHistory : ug?.lpHistory;
  const flexLpHistory = opMcp?.flexLpHistory?.length
    ? opMcp.flexLpHistory
    : opV3?.flexLpHistory?.length
      ? opV3.flexLpHistory
      : ug?.flexLpHistory;
  const currentSeasonHigh = opMcp?.currentSeasonHigh;
  const flexSeasonHigh = opMcp?.flexSeasonHigh;
  const previousNames = collectPreviousNames(opV3?.previousNames, opMcp?.previousNames);

  if (opV3?.puuid && !opV3.puuid.startsWith("ext:") && !LCU_UUID_RE.test(opV3.puuid)) {
    recordKnownOpggPuuid(opggRegion, opV3.gameName || targetName, opV3.tagLine || targetTag, opV3.puuid);
  }
  if (opMcp?.puuid && !opMcp.puuid.startsWith("ext:") && !LCU_UUID_RE.test(opMcp.puuid)) {
    recordKnownOpggPuuid(opggRegion, opMcp.gameName || targetName, opMcp.tagLine || targetTag, opMcp.puuid);
  }

  if (!opV3 && !opMcp) return ug!;

  return {
    source: ug && (opV3 || opMcp) ? "combined" : "opgg",
    gameName: opV3?.gameName || opMcp?.gameName || ug?.gameName || targetName,
    tagLine: opV3?.tagLine || opMcp?.tagLine || ug?.tagLine || targetTag,
    platformId,
    region: opggRegion,
    puuid: opV3?.puuid || opMcp?.puuid || ug?.puuid || externalPuuid(targetName, targetTag),
    profileIconId: opV3?.profileIconId || opMcp?.profileIconId || ug?.profileIconId || 29,
    summonerLevel: opV3?.summonerLevel || opMcp?.summonerLevel || ug?.summonerLevel || 0,
    soloQueue,
    flexQueue,
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
    ...(lpHistory ? { lpHistory } : {}),
    ...(flexLpHistory ? { flexLpHistory } : {}),
    ...(currentSeasonHigh ? { currentSeasonHigh } : {}),
    ...(flexSeasonHigh ? { flexSeasonHigh } : {}),
    ...(previousNames.length ? { previousNames } : {}),
    updatedAt: opV3?.updatedAt ?? opMcp?.updatedAt,
    renewableAt: opV3?.renewableAt ?? opMcp?.renewableAt,
  };
}
export interface UggMatchesResponse {
  totalNumMatches?: number;
  finishedMatchSummaries?: boolean;
  matchSummaries?: UggMatchSummary[];
}
const UGG_PAGE_TTL_MS = 5 * 60_000;
const UGG_RETRY_MS = 1500;
const uggPageCache = new Map<string, { at: number; task: Promise<UggMatchesResponse> }>();
/**
 * One page of U.GG match summaries, cached for 5 minutes (and de-duplicated while in flight)
 * so the season loader, past-name scan and LP timeline share the same requests. A page that fails
 * is asked for once more: one hiccup among dozens would leave the whole read incomplete.
 */
function fetchUggMatchesPage(regionId: string, gameName: string, tagLine: string, page: number): Promise<UggMatchesResponse> {
  const key = `${regionId}:${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}:${page}`;
  const hit = uggPageCache.get(key);
  if (hit && Date.now() - hit.at < UGG_PAGE_TTL_MS) return hit.task;
  const ask = () => invoke<UggMatchesResponse>("ugg_matches", { regionId, gameName, tagLine, page });
  const task = ask().catch(async () => {
    await new Promise((r) => setTimeout(r, UGG_RETRY_MS));
    return ask();
  });
  uggPageCache.set(key, { at: Date.now(), task });
  task.catch(() => uggPageCache.delete(key));
  return task;
}
/** One ranked match in a player's LP timeline (U.GG). */
export interface LpTimelineEntry {
  timestamp: number;
  queueId: number;
  durationSec: number;
  win: boolean;
  /** Real LP change, when U.GG knows it. */
  lpDelta?: number;
  /** Division reached by this match (promotion), when U.GG recorded one. */
  promotedTo?: { tier: string; division: string };
}
const UGG_TIER_CODES: Record<string, string> = {
  I: "IRON",
  B: "BRONZE",
  S: "SILVER",
  G: "GOLD",
  P: "PLATINUM",
  E: "EMERALD",
  D: "DIAMOND",
  M: "MASTER",
  GM: "GRANDMASTER",
  C: "CHALLENGER",
};
/** Convert U.GG match summaries into ranked LP timeline entries (Solo/Duo and Flex only). */
export function uggSummariesToLpTimeline(summaries: UggMatchSummary[]): LpTimelineEntry[] {
  const out: LpTimelineEntry[] = [];
  const seen = new Set<number>();
  for (const m of summaries) {
    if (!m?.matchId || seen.has(m.matchId) || !m.matchCreationTime) continue;
    const { queueId } = mapUggQueue(m.queueType);
    if (queueId !== 420 && queueId !== 440) continue;
    seen.add(m.matchId);
    const raw = m.lpInfo?.lp;
    // U.GG uses 0 for "unknown" and large negative sentinels (e.g. -9992) for placement games.
    const lpDelta = typeof raw === "number" && raw !== 0 && Math.abs(raw) <= 200 ? raw : undefined;
    const promoTier = UGG_TIER_CODES[(m.lpInfo?.promotedTo?.tier ?? "").trim().toUpperCase()];
    const promoDiv = (m.lpInfo?.promotedTo?.rank ?? "").trim().toUpperCase();
    out.push({
      timestamp: m.matchCreationTime,
      queueId,
      durationSec: m.matchDuration ?? 0,
      win: !!m.win,
      ...(lpDelta !== undefined ? { lpDelta } : {}),
      ...(promoTier ? { promotedTo: { tier: promoTier, division: normalizeDivision(promoDiv, promoTier) } } : {}),
    });
  }
  return out.sort((a, b) => a.timestamp - b.timestamp);
}
/** Each ranked match of a list with what it did to the rank, by game id; only what U.GG really knows. */
export function lpByGame(games: MatchGame[], timeline: LpTimelineEntry[] | undefined): Map<number, LpTimelineEntry> {
  const out = new Map<number, LpTimelineEntry>();
  const known = (timeline ?? []).filter((e) => e.lpDelta !== undefined || e.promotedTo);
  if (!known.length) return out;
  for (const g of games) {
    if (g.queueId !== 420 && g.queueId !== 440) continue;
    const won = g.participants[0]?.stats.win;
    let best: LpTimelineEntry | undefined;
    for (const e of known) {
      if (e.win !== won || !sameExternalMatch(g, { gameId: 0, gameCreation: e.timestamp, gameDuration: e.durationSec, queueId: e.queueId })) continue;
      if (!best || Math.abs(e.timestamp - g.gameCreation) < Math.abs(best.timestamp - g.gameCreation)) best = e;
    }
    if (best) out.set(g.gameId, best);
  }
  return out;
}
/** A ranked LP timeline; `complete` when no page of it is missing. */
export interface LpTimeline {
  timeline: LpTimelineEntry[];
  complete: boolean;
}
/**
 * All U.GG pages of a player's match summaries, converted into a ranked LP timeline. With a complete
 * `known` one only the pages newer than it are read; the matches on them replace its own, since U.GG
 * can add a match's LP later.
 */
export async function fetchLpTimeline(
  gameName: string,
  tagLine: string,
  platformId: string,
  opts: { maxPages?: number; signal?: AbortSignal; known?: LpTimeline } = {},
): Promise<LpTimeline> {
  const name = gameName.trim();
  const tag = tagLine.trim();
  if (!name || !tag || !platformId) return { timeline: [], complete: false };
  const known = opts.known?.complete ? opts.known : undefined;
  const knownNewest = known?.timeline[known.timeline.length - 1]?.timestamp ?? 0;
  let oldest = Number.POSITIVE_INFINITY;
  const regionId = platformToUggRegion(platformId);
  const all: UggMatchSummary[] = [];
  for (let page = 1; page <= (opts.maxPages ?? 40); page++) {
    let res: UggMatchesResponse;
    try {
      if (opts.signal?.aborted) throw new Error("aborted");
      res = await fetchUggMatchesPage(regionId, name, tag, page);
    } catch {
      // Half of the new part would leave a gap before the known one: that one stays as it was.
      return known ?? { timeline: uggSummariesToLpTimeline(all), complete: false };
    }
    const list = res?.matchSummaries ?? [];
    all.push(...list);
    for (const m of list) if (m.matchCreationTime > 0) oldest = Math.min(oldest, m.matchCreationTime);
    if (!list.length || res.finishedMatchSummaries === true || oldest <= knownNewest) break;
  }
  const fresh = uggSummariesToLpTimeline(all);
  return { timeline: known ? [...known.timeline.filter((e) => e.timestamp < oldest), ...fresh] : fresh, complete: true };
}
const LCU_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const opggPuuidCache = new Map<string, string>();
const knownOpggPuuids = new Set<string>();
function recordKnownOpggPuuid(opggRegion: string, gameName: string, tagLine: string, puuid?: string): void {
  if (!puuid || puuid.startsWith("ext:") || LCU_UUID_RE.test(puuid)) return;
  knownOpggPuuids.add(puuid);
  const g = gameName.trim().toLowerCase();
  const t = tagLine.trim().toLowerCase();
  if (g && t) opggPuuidCache.set(`${opggRegion}:${g}#${t}`, puuid);
}
export async function resolveOpggPuuid(
  gameName: string,
  tagLine: string,
  platformOrRegion: string,
  puuidHint?: string,
): Promise<string | undefined> {
  if (puuidHint && knownOpggPuuids.has(puuidHint)) {
    return puuidHint;
  }
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const gName = gameName.trim();
  const tLine = tagLine.trim();
  if (!gName || !tLine) return undefined;
  const key = `${opggRegion}:${gName.toLowerCase()}#${tLine.toLowerCase()}`;
  const cached = opggPuuidCache.get(key);
  if (cached) return cached;
  try {
    const raw = await opggPlayer(opggRegion, gName, tLine);
    if (raw?.puuid && !raw.puuid.startsWith("ext:") && !LCU_UUID_RE.test(raw.puuid)) {
      recordKnownOpggPuuid(opggRegion, gName, tLine, raw.puuid);
      return raw.puuid;
    }
  } catch {
    /* ignore lookup failure and allow MCP fallback */
  }
  return undefined;
}
export async function fetchExternalMatchesFirstPage(profile: {
  gameName: string;
  tagLine: string;
  platformId: string;
  puuid: string;
}): Promise<ExternalMatchesPage> {
  const opggRegion = platformToOpggRegion(profile.platformId);
  const uggRegion = platformToUggRegion(profile.platformId);
  const opggPuuid = await resolveOpggPuuid(profile.gameName, profile.tagLine, profile.platformId, profile.puuid);
  const v3Profile = opggPuuid ? { ...profile, puuid: opggPuuid } : profile;

  const fetchOpggViaMcp = async () => {
    const txt = await invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName: profile.gameName,
      tagLine: profile.tagLine,
      limit: 20,
    });
    return parseOpggMatches(txt, profile);
  };

  const opPromise = opggPuuid
    ? invoke<unknown>("opgg_v3_games", {
        region: opggRegion,
        puuid: opggPuuid,
        limit: 20,
      })
        .then(async (raw) => {
          const parsed = normalizeOpggV3Games(raw, v3Profile);
          if (parsed.items.length > 0) return parsed;
          return fetchOpggViaMcp().catch(() => parsed);
        })
        .catch(() => fetchOpggViaMcp())
    : fetchOpggViaMcp();

  const [opRes, ugRes] = await Promise.allSettled([
    opPromise,
    invoke<UggMatchesResponse>("ugg_matches", {
      regionId: uggRegion,
      gameName: profile.gameName,
      tagLine: profile.tagLine,
      page: 1,
    }),
  ]);

  const opParsed =
    opRes.status === "fulfilled"
      ? opRes.value
      : { items: [] as { game: MatchGame; detail: MatchDetail }[], averageEnemyTier: undefined, lastCreatedAt: undefined };
  const ugRaw = ugRes.status === "fulfilled" ? ugRes.value : null;
  const ugItems = (ugRaw?.matchSummaries ?? [])
    .map((m) => normalizeUggMatch(m, profile))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const games = mergeExternalGames(opParsed.items, ugItems);
  const totalMatches = Math.max(games.length, ugRaw?.totalNumMatches ?? 0);
  const opggCursor = "lastCreatedAt" in opParsed ? opParsed.lastCreatedAt : undefined;
  const hasMore = ugItems.length >= 20 || !!opggCursor;
  const sources: ("opgg" | "ugg")[] = [];
  if (opParsed.items.length > 0) sources.push("opgg");
  if (ugItems.length > 0) sources.push("ugg");

  return {
    games,
    hasMore,
    nextPage: 2,
    totalMatches,
    averageEnemyTier: opParsed.averageEnemyTier,
    opggNextCursor: opggCursor,
    sources,
  };
}
export async function fetchExternalMatchesNextPage(
  profile: { gameName: string; tagLine: string; platformId: string; puuid: string },
  page: number,
  opggCursor?: string,
): Promise<ExternalMatchesPage> {
  const uggRegion = platformToUggRegion(profile.platformId);
  const opggRegion = platformToOpggRegion(profile.platformId);
  const opggPuuid = await resolveOpggPuuid(profile.gameName, profile.tagLine, profile.platformId, profile.puuid);
  const v3Profile = opggPuuid ? { ...profile, puuid: opggPuuid } : profile;

  const [opRes, ugRes] = await Promise.allSettled([
    opggPuuid && opggCursor
      ? invoke<unknown>("opgg_v3_games", {
          region: opggRegion,
          puuid: opggPuuid,
          limit: 20,
          endedAt: opggCursor,
        }).then((raw) => normalizeOpggV3Games(raw, v3Profile))
      : Promise.resolve({ items: [] as { game: MatchGame; detail: MatchDetail }[], lastCreatedAt: undefined }),
    page <= 250
      ? fetchUggMatchesPage(uggRegion, profile.gameName, profile.tagLine, page)
      : Promise.resolve({ matchSummaries: [], totalNumMatches: 0 } as UggMatchesResponse),
  ]);

  const opParsed = opRes.status === "fulfilled" ? opRes.value : { items: [], lastCreatedAt: undefined };
  const ugRaw = ugRes.status === "fulfilled" ? ugRes.value : null;
  const ugItems = (ugRaw?.matchSummaries ?? [])
    .map((m) => normalizeUggMatch(m, profile))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const games = mergeExternalGames(opParsed.items, ugItems);
  const nextCursor = opParsed.items.length > 0 ? opParsed.lastCreatedAt : undefined;
  const uggHasMore = ugItems.length > 0 && ugRaw?.finishedMatchSummaries !== true && page < 250;
  return {
    games,
    hasMore: uggHasMore || !!nextCursor,
    nextPage: page + 1,
    totalMatches: ugRaw?.totalNumMatches ?? games.length,
    opggNextCursor: nextCursor,
  };
}
export async function refreshExternalProfile(gameName: string, tagLine: string, platformOrRegion: string): Promise<void> {
  try {
    await invoke<boolean>("ugg_refresh_profile", {
      regionId: platformToUggRegion(platformOrRegion),
      gameName,
      tagLine,
    });
  } catch {
    /* best-effort refresh */
  }
}
const AUTO_SYNC_COOLDOWN_MS = 180_000;
const lastAutoSync = new Map<string, number>();
function syncKey(profile: { platformId: string; gameName: string; tagLine: string }): string {
  return `${canonicalPlatform(profile.platformId)}:${profile.gameName.trim().toLowerCase()}#${profile.tagLine.trim().toLowerCase()}`;
}
/** Decide whether a freshly loaded external profile should trigger a silent Riot sync in background. */
export function needsAutoSync(profile: ExternalProfile, nowMs = Date.now()): boolean {
  const prevSync = lastAutoSync.get(syncKey(profile));
  if (prevSync !== undefined && nowMs - prevSync < AUTO_SYNC_COOLDOWN_MS) return false;
  if (profile.source === "ugg" || !profile.updatedAt) return true;
  const updMs = Date.parse(profile.updatedAt);
  if (Number.isFinite(updMs) && nowMs - updMs > AUTO_SYNC_COOLDOWN_MS) return true;
  if (profile.renewableAt) {
    const renMs = Date.parse(profile.renewableAt);
    if (Number.isFinite(renMs) && nowMs >= renMs) return true;
  }
  return false;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/**
 * Trigger both OP.GG renewal and U.GG profile update silently in background (like
 * League of Graphs automatic refresh) and return the updated profile + match page.
 */
export async function autoSyncExternalProfile(
  profile: ExternalProfile,
): Promise<{ profile: ExternalProfile; matches: ExternalMatchesPage } | null> {
  lastAutoSync.set(syncKey(profile), Date.now());
  const opggRegion = platformToOpggRegion(profile.platformId);
  const hasRealPuuid = !!profile.puuid && !profile.puuid.startsWith("ext:");

  let waited = false;
  const opggRenewTask = async () => {
    if (!hasRealPuuid) return;
    try {
      const r1 = await invoke<{ finish?: boolean; delay?: number } | null>("opgg_v3_renew", {
        region: opggRegion,
        puuid: profile.puuid,
      });
      if (r1 && r1.finish === false) {
        const waitMs = Math.min(3000, Math.max(1000, r1.delay ?? 1500));
        waited = true;
        await sleep(waitMs);
        await invoke<unknown>("opgg_v3_renew", { region: opggRegion, puuid: profile.puuid }).catch(() => null);
      }
    } catch {
      /* ignore OP.GG renewal errors (rate limit / already fresh) */
    }
  };

  await Promise.allSettled([
    opggRenewTask(),
    refreshExternalProfile(profile.gameName, profile.tagLine, profile.platformId),
  ]);
  if (!waited) await sleep(1600);

  try {
    const freshProf = await fetchExternalProfile(profile.gameName, profile.tagLine, profile.platformId, profile.puuid);
    const freshMatches = await fetchExternalMatchesFirstPage(freshProf);
    return { profile: freshProf, matches: freshMatches };
  } catch {
    return null;
  }
}
export interface LiveIdentity {
  gameName: string;
  tagLine: string;
  profileIcon: number;
}
const liveIdentityCache = new Map<string, LiveIdentity>();
const STALE_TEAMMATE_MS = 86_400_000;
/**
 * Resolve current live Riot IDs and profile icons for offline teammates via OP.GG v3,
 * fixing stale nicknames after name changes and missing U.GG teammate icons.
 */
export async function resolveExternalIdentities(
  teammates: { puuid: string; gameName: string; tagLine: string }[],
  platformOrRegion: string,
): Promise<Map<string, LiveIdentity>> {
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const out = new Map<string, LiveIdentity>();
  const todo: { puuid: string; gameName: string; tagLine: string }[] = [];

  for (const tm of teammates.slice(0, 8)) {
    const cached = liveIdentityCache.get(tm.puuid);
    if (cached) out.set(tm.puuid, cached);
    else todo.push(tm);
  }
  if (!todo.length) return out;

  await Promise.allSettled(
    todo.map(async (tm) => {
      try {
        const resolvedPuuid =
          tm.puuid && !tm.puuid.startsWith("ext:")
            ? tm.puuid
            : findSeenPuuid(`${tm.gameName}#${tm.tagLine}`);
        const raw = resolvedPuuid
          ? await invoke<OpggV3ProfileJson | null>("opgg_v3_by_puuid", { region: opggRegion, puuid: resolvedPuuid })
          : await opggPlayer(opggRegion, tm.gameName, tm.tagLine);
        if (!raw) return;
        const icon = extractIconFromUrl(raw.profile_image_url);
        const identity: LiveIdentity = {
          gameName: raw.game_name || tm.gameName,
          tagLine: raw.tagline || tm.tagLine,
          profileIcon: icon !== 29 || raw.profile_image_url ? icon : 0,
        };
        liveIdentityCache.set(tm.puuid, identity);
        out.set(tm.puuid, identity);

        const renewPuuid = resolvedPuuid || (raw.puuid && !raw.puuid.startsWith("ext:") ? raw.puuid : undefined);
        if (renewPuuid && raw.updated_at && Date.now() - Date.parse(raw.updated_at) > STALE_TEAMMATE_MS) {
          void invoke("opgg_v3_renew", { region: opggRegion, puuid: renewPuuid }).catch(() => null);
        }
      } catch {
        /* ignore individual teammate resolution failures */
      }
    }),
  );

  return out;
}
export interface SeasonSummary {
  totalGames: number;
  wins: number;
  losses: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  champions: ChampRowStat[];
}
interface OpggV3ChampStat {
  id?: number;
  play?: number;
  win?: number;
  lose?: number;
  kill?: number;
  death?: number;
  assist?: number;
}
interface OpggV3MostChampions {
  play?: number;
  win?: number;
  lose?: number;
  champion_stats?: OpggV3ChampStat[];
}
/**
 * Parse OP.GG v3 `/summary` payload (`data.summoner.most_champions`) into
 * full-season game counts, KDA averages, and per-champion statistics.
 */
export function normalizeOpggV3SeasonSummary(raw: unknown): SeasonSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as {
    data?: { summoner?: { most_champions?: OpggV3MostChampions } };
    summoner?: { most_champions?: OpggV3MostChampions };
    most_champions?: OpggV3MostChampions;
  } & OpggV3MostChampions;

  const mc =
    obj.data?.summoner?.most_champions ??
    obj.summoner?.most_champions ??
    obj.most_champions ??
    (Array.isArray(obj.champion_stats) ? obj : null);
  if (!mc || typeof mc !== "object") return null;

  const rows = mc.champion_stats ?? [];
  const champions: ChampRowStat[] = [];
  let sumGames = 0;
  let sumKills = 0;
  let sumDeaths = 0;
  let sumAssists = 0;
  let sumWins = 0;

  for (const r of rows) {
    if (typeof r?.id !== "number" || r.id <= 0) continue;
    const games = typeof r.play === "number" ? r.play : 0;
    if (games <= 0) continue;
    const wins = typeof r.win === "number" ? r.win : 0;
    const losses = typeof r.lose === "number" ? r.lose : Math.max(0, games - wins);
    const k = typeof r.kill === "number" ? r.kill : 0;
    const d = typeof r.death === "number" ? r.death : 0;
    const a = typeof r.assist === "number" ? r.assist : 0;

    sumGames += games;
    sumWins += wins;
    sumKills += k;
    sumDeaths += d;
    sumAssists += a;

    champions.push({
      championId: r.id,
      games,
      wins,
      losses,
      avgKills: k / games,
      avgDeaths: d / games,
      avgAssists: a / games,
      winRate: (wins / games) * 100,
    });
  }

  champions.sort((a, b) => b.games - a.games || b.wins - a.wins);
  const totalGames = typeof mc.play === "number" && mc.play > 0 ? mc.play : sumGames;
  if (totalGames <= 0 || champions.length === 0) return null;

  const wins = typeof mc.win === "number" && mc.win >= 0 ? mc.win : sumWins;
  const losses = typeof mc.lose === "number" && mc.lose >= 0 ? mc.lose : Math.max(0, totalGames - wins);

  return {
    totalGames,
    wins,
    losses,
    avgKills: sumGames > 0 ? sumKills / sumGames : 0,
    avgDeaths: sumGames > 0 ? sumDeaths / sumGames : 0,
    avgAssists: sumGames > 0 ? sumAssists / sumGames : 0,
    champions,
  };
}
const SEASON_SUMMARY_TTL_MS = 5 * 60_000;
const seasonSummaryCache = new Map<string, { at: number; data: SeasonSummary }>();
export async function fetchExternalSeasonSummary(
  puuid: string,
  platformOrRegion: string,
  gameType?: string,
  forceRefresh = false,
): Promise<SeasonSummary | null> {
  if (!puuid || puuid.startsWith("ext:") || LCU_UUID_RE.test(puuid)) return null;
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const key = `${opggRegion}:${puuid}:${gameType || "ALL"}`;
  const kept = seasonSummaryCache.get(key);
  if (!forceRefresh && kept && Date.now() - kept.at < SEASON_SUMMARY_TTL_MS) return kept.data;
  try {
    const raw = await invoke<unknown>("opgg_v3_summary", {
      region: opggRegion,
      puuid,
      gameType,
    });
    const parsed = normalizeOpggV3SeasonSummary(raw);
    if (parsed) seasonSummaryCache.set(key, { at: Date.now(), data: parsed });
    return parsed;
  } catch {
    return null;
  }
}
/**
 * Lightweight enrichment for online PlayerResult (adds OP.GG/U.GG previous-season
 * rank badges, resolved OP.GG PUUID, LP history, full-season summary & average
 * enemy tier without blocking Riot LCU/SGP rendering).
 */
export async function fetchProfileEnrichment(
  gameName: string,
  tagLine: string,
  platformOrRegion: string,
  puuid?: string,
  /** Asked for by the player: nothing kept from before. */
  fresh = false,
): Promise<{
  previousSeasons: PreviousSeasonBadge[];
  flexPreviousSeasons?: PreviousSeasonBadge[];
  averageEnemyTier?: AverageTierInfo;
  seasonSummary?: SeasonSummary | null;
  opggPuuid?: string;
  lpHistory?: LpHistoryPoint[];
  flexLpHistory?: LpHistoryPoint[];
  soloQueue?: RankedQueue;
  flexQueue?: RankedQueue;
  currentSeasonHigh?: LpHistoryPoint;
  flexSeasonHigh?: LpHistoryPoint;
  previousNames?: string[];
}> {
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const uggRegion = platformToUggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);

  const [opV3Res, opProfRes, ugProfRes, opMatchRes] = await Promise.allSettled([
    opggPlayer(opggRegion, gameName, tagLine),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_get_summoner_profile",
      region: opggRegion,
      gameName,
      tagLine,
    }).then((txt) => parseOpggProfile(txt, { gameName, tagLine, platformId })),
    invoke<unknown>("ugg_profile", {
      regionId: uggRegion,
      gameName,
      tagLine,
      seasonYear: currentSeasonYear(),
    }).then((raw) => normalizeUggProfile(raw, { gameName, tagLine, platformId })),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName,
      tagLine,
      limit: 20,
    }).then((txt) => parseOpggMatches(txt, { puuid, gameName, tagLine, platformId })),
  ]);

  const opV3Prof =
    opV3Res.status === "fulfilled" && opV3Res.value
      ? normalizeOpggV3Profile(opV3Res.value, { gameName, tagLine, platformId })
      : null;
  const opMcpProf = opProfRes.status === "fulfilled" ? opProfRes.value : null;
  const ugProf = ugProfRes.status === "fulfilled" ? ugProfRes.value : null;

  const v3Puuid = opV3Res.status === "fulfilled" && opV3Res.value?.puuid ? opV3Res.value.puuid : undefined;
  const mcpPuuid =
    opMcpProf?.puuid && !opMcpProf.puuid.startsWith("ext:") && !LCU_UUID_RE.test(opMcpProf.puuid)
      ? opMcpProf.puuid
      : undefined;
  const hintPuuid = puuid && !puuid.startsWith("ext:") && !LCU_UUID_RE.test(puuid) ? puuid : undefined;
  const resolvedOpggPuuid = v3Puuid || mcpPuuid || hintPuuid;

  const seasonSummary = resolvedOpggPuuid
    ? await fetchExternalSeasonSummary(resolvedOpggPuuid, platformId, undefined, fresh).catch(() => null)
    : null;

  const previousSeasons = deduplicatePreviousSeasons(
    ugProf?.previousSeasons ?? [],
    opV3Prof?.previousSeasons ?? [],
    opMcpProf?.previousSeasons ?? [],
  );
  const flexPreviousSeasons = deduplicatePreviousSeasons(
    ugProf?.flexPreviousSeasons ?? [],
    opV3Prof?.flexPreviousSeasons ?? [],
    opMcpProf?.flexPreviousSeasons ?? [],
  );

  const soloQueue = mergeRankedQueue(mergeRankedQueue(opV3Prof?.soloQueue, opMcpProf?.soloQueue), ugProf?.soloQueue);
  const flexQueue = mergeRankedQueue(mergeRankedQueue(opV3Prof?.flexQueue, opMcpProf?.flexQueue), ugProf?.flexQueue);

  const prevNameSet = new Set<string>();
  const previousNames: string[] = [];
  for (const n of [...(opV3Prof?.previousNames ?? []), ...(opMcpProf?.previousNames ?? [])]) {
    const clean = n.trim();
    const low = clean.toLowerCase();
    if (!clean || low === gameName.trim().toLowerCase() || prevNameSet.has(low)) continue;
    prevNameSet.add(low);
    previousNames.push(clean);
  }

  return {
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
    averageEnemyTier: opMatchRes.status === "fulfilled" ? opMatchRes.value.averageEnemyTier : undefined,
    seasonSummary,
    opggPuuid: resolvedOpggPuuid,
    lpHistory: opMcpProf?.lpHistory,
    flexLpHistory: opMcpProf?.flexLpHistory,
    soloQueue,
    flexQueue,
    currentSeasonHigh: opMcpProf?.currentSeasonHigh,
    flexSeasonHigh: opMcpProf?.flexSeasonHigh,
    ...(previousNames.length ? { previousNames } : {}),
  };
}
export interface ExternalEncounterResult {
  matches: (EncounterMatch & { detail: MatchDetail })[];
  scannedA: number;
  scannedB: number;
}
/**
 * Search shared season matches between two players via U.GG duo-filtered pages
 * plus OP.GG's recent 20-match scoreboards (covering games U.GG may not have synced yet).
 */
export async function fetchExternalEncounters(
  playerA: { gameName: string; tagLine: string; puuid?: string },
  playerB: { gameName: string; tagLine: string; puuid?: string },
  platformOrRegion: string,
  onProgress?: (scannedA: number, scannedB: number) => void,
): Promise<ExternalEncounterResult> {
  const uggRegion = platformToUggRegion(platformOrRegion);
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);
  const puuidA = playerA.puuid || externalPuuid(playerA.gameName, playerA.tagLine);
  const puuidB = playerB.puuid || externalPuuid(playerB.gameName, playerB.tagLine);

  const matches: (EncounterMatch & { detail: MatchDetail })[] = [];
  const seenIds = new Set<number>();

  // 1. U.GG server-side duo match summaries + total game scan counts.
  const scanUggHistoryCount = async (p: { gameName: string; tagLine: string }): Promise<number> => {
    let total = 0;
    for (let page = 1; page <= 3; page++) {
      try {
        const res = await invoke<UggMatchesResponse>("ugg_matches", {
          regionId: uggRegion,
          gameName: p.gameName,
          tagLine: p.tagLine,
          page,
        });
        const len = res?.matchSummaries?.length ?? 0;
        total += len;
        if (len < 20) break;
      } catch {
        break;
      }
    }
    return total;
  };

  const scanUggDuo = async (): Promise<void> => {
    for (let page = 1; page <= 5; page++) {
      let res: UggMatchesResponse | null = null;
      try {
        res = await invoke<UggMatchesResponse>("ugg_matches", {
          regionId: uggRegion,
          gameName: playerA.gameName,
          tagLine: playerA.tagLine,
          page,
          duoGameName: playerB.gameName,
          duoTagLine: playerB.tagLine,
        });
      } catch {
        break;
      }
      const list = res?.matchSummaries ?? [];
      for (const raw of list) {
        if (seenIds.has(raw.matchId)) continue;
        const norm = normalizeUggMatch(raw, { puuid: puuidA, gameName: playerA.gameName, tagLine: playerA.tagLine, platformId });
        if (!norm) continue;
        // Ensure playerB identity has puuidB so extractEncounter matches cleanly.
        const identB = norm.detail.participantIdentities.find(
          (x) =>
            x.player.gameName.trim().toLowerCase() === playerB.gameName.trim().toLowerCase() &&
            (!playerB.tagLine.trim() || x.player.tagLine.trim().toLowerCase() === playerB.tagLine.trim().toLowerCase()),
        );
        if (identB) identB.player.puuid = puuidB;
        const enc = extractEncounter(norm.detail, puuidA, puuidB);
        if (enc) {
          seenIds.add(raw.matchId);
          matches.push({ ...enc, detail: norm.detail });
        }
      }
      if (list.length < 20) break;
    }
  };

  const [countA, countB, , opARes, opBRes] = await Promise.all([
    scanUggHistoryCount(playerA),
    scanUggHistoryCount(playerB),
    scanUggDuo(),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName: playerA.gameName,
      tagLine: playerA.tagLine,
      limit: 20,
    })
      .then((txt) => parseOpggMatches(txt, { puuid: puuidA, ...playerA, platformId }))
      .catch(() => ({ items: [] as { game: MatchGame; detail: MatchDetail }[] })),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName: playerB.gameName,
      tagLine: playerB.tagLine,
      limit: 20,
    })
      .then((txt) => parseOpggMatches(txt, { puuid: puuidB, ...playerB, platformId }))
      .catch(() => ({ items: [] as { game: MatchGame; detail: MatchDetail }[] })),
  ]);

  const opAll = [...opARes.items, ...opBRes.items];
  for (const item of opAll) {
    // Re-key identities matching playerA / playerB if needed (in case external PUUIDs differed).
    for (const id of item.detail.participantIdentities) {
      if (id.player.gameName.trim().toLowerCase() === playerA.gameName.trim().toLowerCase() && id.player.tagLine.trim().toLowerCase() === playerA.tagLine.trim().toLowerCase()) {
        id.player.puuid = puuidA;
      }
      if (id.player.gameName.trim().toLowerCase() === playerB.gameName.trim().toLowerCase() && id.player.tagLine.trim().toLowerCase() === playerB.tagLine.trim().toLowerCase()) {
        id.player.puuid = puuidB;
      }
    }
    const enc = extractEncounter(item.detail, puuidA, puuidB);
    if (!enc) continue;
    const dup = matches.some((m) =>
      sameExternalMatch(
        {
          gameId: m.gameId,
          championId: m.playerA.championId,
          gameCreation: m.gameCreation,
          gameDuration: m.detail.gameDuration,
        },
        {
          gameId: enc.gameId,
          championId: enc.playerA.championId,
          gameCreation: enc.gameCreation,
          gameDuration: item.detail.gameDuration,
        },
      ),
    );
    if (!dup) matches.push({ ...enc, detail: item.detail });
  }

  matches.sort((a, b) => b.gameCreation - a.gameCreation);
  const scannedA = Math.max(countA, opARes.items.length, matches.length);
  const scannedB = Math.max(countB, opBRes.items.length, matches.length);
  onProgress?.(scannedA, scannedB);
  return { matches, scannedA, scannedB };
}
export interface ExternalSearchHit {
  puuid: string;
  gameName: string;
  tagLine: string;
  platformId: string;
  region: string;
  profileIconId: number;
  level: number;
  tier?: string;
  division?: number;
}
/**
 * Search matching players by Riot ID or bare name on one server via OP.GG v3.
 * Used both for natural tag completion in the search box and tagless disambiguation.
 */
export async function searchExternalPlayers(
  query: string,
  platformOrRegion: string,
): Promise<ExternalSearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);

  try {
    const raw = await invoke<OpggV3ProfileJson[]>("opgg_v3_search", {
      region: opggRegion,
      query: q,
    });
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const hits: ExternalSearchHit[] = [];
    for (const item of raw) {
      const gameName = item?.game_name?.trim();
      const tagLine = item?.tagline?.trim();
      if (!gameName || !tagLine) continue;
      const key = `${gameName.toLowerCase()}#${tagLine.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({
        puuid: item.puuid || externalPuuid(gameName, tagLine),
        gameName,
        tagLine,
        platformId,
        region: opggRegion,
        profileIconId: extractIconFromUrl(item.profile_image_url),
        level: typeof item.level === "number" ? item.level : 0,
        ...(() => {
          const queues = item.league_stats ?? [];
          const isRanked = (q: NonNullable<OpggV3ProfileJson["league_stats"]>[number]) => {
            const tier = normalizeTierName(q.tier_info?.tier);
            return (String(q.game_type ?? "").toUpperCase() === "SOLORANKED" || String(q.game_type ?? "").toUpperCase() === "FLEXRANKED") && tier && tier !== "NONE";
          };
          const ranked = queues.find((q) => String(q.game_type ?? "").toUpperCase() === "SOLORANKED" && isRanked(q))
            ?? queues.find((q) => String(q.game_type ?? "").toUpperCase() === "FLEXRANKED" && isRanked(q));
          const tier = normalizeTierName(ranked?.tier_info?.tier);
          if (!ranked || !tier) return {};
          const division = normalizeDivision(ranked.tier_info?.division, tier);
          return { tier, ...(division ? { division: ROMAN_NUM[division] } : {}) };
        })(),
      });
    }
    return hits.sort((a, b) => b.level - a.level);
  } catch {
    return [];
  }
}
/**
 * Query multiple servers in parallel for Detailed Search (Detaylı Arama),
 * returning all matching accounts sorted by summoner level descending.
 */
export async function searchAcrossRegions(
  query: string,
  platforms: string[],
): Promise<ExternalSearchHit[]> {
  const q = query.trim();
  if (q.length < 2 || !platforms.length) return [];
  const results = await Promise.allSettled(
    platforms.map((p) => searchExternalPlayers(q, p)),
  );
  const out: ExternalSearchHit[] = [];
  const seen = new Set<string>();
  for (const res of results) {
    if (res.status !== "fulfilled") continue;
    for (const hit of res.value) {
      const key = `${hit.platformId}:${hit.gameName.toLowerCase()}#${hit.tagLine.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(hit);
    }
  }
  return out.sort((a, b) => b.level - a.level);
}
const extPastNamesCache = new Map<string, { result: PastNameScanResult; fetchedAt: number }>();
/**
 * Page through OP.GG v3 match history (up to `maxPages * 20` matches) when League
 * is closed (or to supplement SGP) and collect historical Riot IDs & legacy names.
 */
export async function scanExternalPastNames(params: {
  puuid: string;
  platformId: string;
  currentGameName: string;
  currentTagLine: string;
  maxPages?: number;
  maxUggPages?: number;
  onProgress?: (info: PastNameScanResult) => void;
  signal?: AbortSignal;
  /** An earlier scan of this player: each source is only read back to its newest match there. */
  known?: PastNameScanResult;
}): Promise<PastNameScanResult> {
  const {
    puuid,
    platformId,
    currentGameName,
    currentTagLine,
    maxPages = 40,
    maxUggPages = 50,
    onProgress,
    signal,
    known,
  } = params;
  const opggRegion = platformToOpggRegion(platformId);
  const uggRegion = platformToUggRegion(platformId);
  const normPlatform = canonicalPlatform(platformId);
  const opggPuuid = await resolveOpggPuuid(currentGameName, currentTagLine, platformId, puuid);
  const cleanName = currentGameName.trim();
  const cleanTag = currentTagLine.trim();
  if (!opggPuuid && (!cleanName || !cleanTag)) {
    return { scannedGames: 0, names: [], coverage: [] };
  }

  const cacheIdentity = opggPuuid || `${cleanName.toLowerCase()}#${cleanTag.toLowerCase()}`;
  const cacheKey = `${normPlatform}:${cacheIdentity}`;
  const cached = extPastNamesCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 10 * 60_000) {
    return cached.result;
  }

  // Only an unbroken scan: going on from a broken one would leave its gap, or count matches twice.
  const usable = known?.seen && known.coverage.every((c) => c.complete && c.newestTs) ? known : undefined;
  const acc = new Map<string, PastNameRecord>((usable?.seen ?? []).map((r) => [r.name.toLowerCase(), { ...r }]));
  const before = (source: PastNameSource) => usable?.coverage.find((c) => c.source === source);
  const addSeen = (rawName: string, ts: number, source: PastNameSource) => {
    const clean = rawName.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const prev = acc.get(key);
    if (prev) {
      prev.games += 1;
      prev.sources = mergePastNameSources(prev.sources, [source]);
      if (ts > 0) {
        prev.firstSeen = prev.firstSeen ? Math.min(prev.firstSeen, ts) : ts;
        if (!prev.lastSeen || ts >= prev.lastSeen) {
          prev.lastSeen = ts;
          prev.name = clean;
        }
      }
    } else {
      acc.set(key, {
        name: clean,
        ...(ts > 0 ? { firstSeen: ts, lastSeen: ts } : {}),
        games: 1,
        sources: [source],
      });
    }
  };

  const opggBefore = before("opgg");
  const uggBefore = before("ugg");
  const opggCov: PastNameCoverage = { source: "opgg", scannedGames: 0, reachedEnd: false, ...opggBefore, complete: false };
  const uggCov: PastNameCoverage = { source: "ugg", scannedGames: 0, reachedEnd: false, ...uggBefore, complete: false };
  /** The newest match the earlier scan read: reading stops there. */
  const opggUntil = opggBefore?.newestTs ?? 0;
  const uggUntil = uggBefore?.newestTs ?? 0;
  const noteOldest = (cov: PastNameCoverage, ts: number) => {
    if (ts > 0 && (!cov.oldestTs || ts < cov.oldestTs)) cov.oldestTs = ts;
    if (ts > (cov.newestTs ?? 0)) cov.newestTs = ts;
  };
  const buildResult = (): PastNameScanResult => ({
    scannedGames: Math.max(opggCov.scannedGames, uggCov.scannedGames),
    names: normalizePastNameRecords(acc, currentGameName, currentTagLine),
    coverage: [opggCov, uggCov].filter((c) => c.scannedGames > 0).map((c) => ({ ...c })),
    seen: [...acc.values()],
  });
  const emitProgress = () => {
    onProgress?.(buildResult());
  };

  const scanOpgg = async () => {
    if (!opggPuuid) return;
    const seenOpggIds = new Set<string>();
    let endedAt: string | undefined;

    for (let page = 0; page < maxPages; page++) {
      if (signal?.aborted) return;
      let raw: unknown;
      try {
        raw = await invoke<unknown>("opgg_v3_games", {
          region: opggRegion,
          puuid: opggPuuid,
          limit: 20,
          ...(endedAt ? { endedAt } : {}),
        });
      } catch {
        return;
      }
      if (!Array.isArray(raw) || raw.length === 0) {
        opggCov.reachedEnd = true;
        break;
      }

      let nextCursor: string | undefined;
      let addedInPage = 0;
      let reachedKnown = false;
      for (const gh of raw as OpggV3GameJson[]) {
        if (!gh?.id || !gh.created_at) continue;
        nextCursor = gh.created_at;
        const gid = String(gh.id);
        if (seenOpggIds.has(gid)) continue;
        seenOpggIds.add(gid);
        const ts = Date.parse(gh.created_at);
        if (ts <= opggUntil) {
          reachedKnown = true;
          continue;
        }
        addedInPage += 1;

        opggCov.scannedGames += 1;
        const me = (gh.participants ?? []).find((p) => p.summoner?.puuid === opggPuuid);
        if (!me?.summoner) continue;

        const rName = me.summoner.game_name?.trim() || "";
        const rTag = me.summoner.tagline?.trim() || "";
        const sName = me.summoner.name?.trim() || "";
        const safeTs = Number.isFinite(ts) && ts > 0 ? ts : 0;

        noteOldest(opggCov, safeTs);
        if (rName) addSeen(rTag ? `${rName}#${rTag}` : rName, safeTs, "opgg");
        if (sName && sName.toLowerCase() !== rName.toLowerCase() && isLegacyNameTime(safeTs)) addSeen(sName, safeTs, "opgg");
      }

      emitProgress();
      if (reachedKnown) break;

      if (addedInPage === 0 || !nextCursor || nextCursor === endedAt) {
        opggCov.reachedEnd = true;
        break;
      }
      endedAt = nextCursor;
    }
    opggCov.complete = true;
  };

  const scanUgg = async () => {
    if (!cleanName || !cleanTag) return;
    const seenUggIds = new Set<number>();

    for (let page = 1; page <= maxUggPages; page++) {
      if (signal?.aborted) return;
      let res: UggMatchesResponse;
      try {
        res = await fetchUggMatchesPage(uggRegion, cleanName, cleanTag, page);
      } catch {
        return;
      }
      const arr = res?.matchSummaries ?? [];
      if (!arr.length) {
        uggCov.reachedEnd = true;
        break;
      }

      let addedInPage = 0;
      let reachedKnown = false;
      for (const m of arr) {
        if (!m?.matchId) continue;
        if (seenUggIds.has(m.matchId)) continue;
        seenUggIds.add(m.matchId);
        const matchTs = Number.isFinite(m.matchCreationTime) && m.matchCreationTime > 0 ? m.matchCreationTime : 0;
        if (matchTs > 0 && matchTs <= uggUntil) {
          reachedKnown = true;
          continue;
        }
        addedInPage += 1;
        uggCov.scannedGames += 1;
        noteOldest(uggCov, matchTs);

        if (!m.championId) continue;
        const hits = [...(m.teamA ?? []), ...(m.teamB ?? [])].filter((p) => p.championId === m.championId);
        if (hits.length === 1) {
          const hit = hits[0]!;
          const rName = hit.riotUserName?.trim() || "";
          const rTag = hit.riotTagLine?.trim() || "";
          if (rName) addSeen(rTag ? `${rName}#${rTag}` : rName, matchTs, "ugg");
        }
      }

      emitProgress();
      if (reachedKnown) break;

      if (res?.finishedMatchSummaries === true || addedInPage === 0) {
        uggCov.reachedEnd = true;
        break;
      }
    }
    uggCov.complete = true;
  };

  await Promise.allSettled([scanOpgg(), scanUgg()]);

  const result = buildResult();
  if (!signal?.aborted && result.scannedGames > 0) {
    extPastNamesCache.set(cacheKey, { result, fetchedAt: Date.now() });
  }
  return result;
}
