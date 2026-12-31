// What Profile Analysis asks for and keeps: found players, the open search, answers kept for a while.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useConnection } from "@/stores/connection";
import { type QueueFilterId } from "@/lib/playerProfileAnalytics";
import { getArchivedSpecialMatches } from "@/lib/specialMatchCache";
import { type PastNameScanResult } from "@/lib/matchAnalytics";
import { readProfile, saveProfilePart, type SavedPart } from "@/lib/profileStore";
import { loadPlayerSeasonDetails, peekSeasonDetails, type PlayerIdentity, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import { canonicalPlatform, fetchExternalProfile, fetchLpTimeline, type LpTimeline, fetchProfileEnrichment, searchExternalPlayers, type AverageTierInfo, type ExternalProfile, type ExternalSearchHit, type LpTimelineEntry, type SeasonSummary } from "@/lib/externalProfile";
import { findAccount } from "@/lib/accountLookup";
import { lcu } from "@/lib/lcu";
import type { Visit } from "@/lib/lookupTrail";
import type { MatchGame, RankedStats, SummonerById } from "@/lib/types";
import { seedHistory, type MatchHistorySnapshot, type ServiceSource } from "@/features/matches/MatchList";
import { type ToolPlayer } from "@/features/lookup/ProfileTools";
import type { TeamMemberCardData } from "@/features/lookup/page/TeamOverview";

export interface Found {
  puuid: string;
  summoner: SummonerById & { privacy?: string };
  ranked: RankedStats | null;
  /** Profile background skin (0 = none set). */
  backgroundSkinId: number;
}
interface LookupOfflineTarget {
  gameName: string;
  tagLine: string;
  puuid?: string;
  platform: string;
  seq: number;
  refreshKey?: number;
}
interface LookupSessionState {
  input: string;
  found: Found | null;
  offline: LookupOfflineTarget | null;
  teamOverview: { riotIds: string[]; platformId: string; refreshKey?: number } | null;
  teamHidden: boolean;
  candidates: ExternalSearchHit[] | null;
  activeMatchId: number | null;
  error: string | null;
  notFoundName: string | null;
  /** The profile shown is the signed-in player's own, not one that was searched. */
  own: boolean;
  /** Who is being looked up while there is nothing of them to show yet. */
  opening: string | null;
  playerRefreshSeq: number;
  /** The players looked at, for Back. */
  trail: Visit[];
  /** The player Back was pressed for, until someone is on the page. */
  backTo: Visit | null;
  detailedQuery: string;
  detailedHits: ExternalSearchHit[] | null;
  detailedServers: string[];
  set: (patch: Partial<LookupSessionState>) => void;
  setOffline: (
    next:
      | LookupOfflineTarget
      | null
      | ((prev: LookupOfflineTarget | null) => LookupOfflineTarget | null),
  ) => void;
  setTeamOverview: (
    next:
      | { riotIds: string[]; platformId: string; refreshKey?: number }
      | null
      | ((prev: { riotIds: string[]; platformId: string; refreshKey?: number } | null) => { riotIds: string[]; platformId: string; refreshKey?: number } | null),
  ) => void;
  setDetailedServers: (next: string[] | ((cur: string[]) => string[])) => void;
}
export const useLookupSession = create<LookupSessionState>((set) => ({
  input: "",
  found: null,
  offline: null,
  teamOverview: null,
  teamHidden: false,
  candidates: null,
  activeMatchId: null,
  error: null,
  notFoundName: null,
  own: false,
  opening: null,
  playerRefreshSeq: 0,
  trail: [],
  backTo: null,
  detailedQuery: "",
  detailedHits: null,
  detailedServers: ["TR1", "EUW1", "EUN1", "NA1", "KR"],
  set: (patch) => set(patch),
  setOffline: (next) =>
    set((s) => ({ offline: typeof next === "function" ? next(s.offline) : next })),
  setTeamOverview: (next) =>
    set((s) => ({
      teamOverview: typeof next === "function" ? next(s.teamOverview) : next,
    })),
  setDetailedServers: (next) =>
    set((s) => ({
      detailedServers: typeof next === "function" ? next(s.detailedServers) : next,
    })),
}));
export interface CachedExtResult {
  at: number;
  profile: ExternalProfile;
  games: MatchGame[];
  nextPage: number;
  hasMore: boolean;
  opggCursor?: string;
  extSources: ServiceSource[];
  seasonSummary: SeasonSummary | null;
  avgTier?: AverageTierInfo;
}
export const EXT_RESULT_CACHE_TTL_MS = 5 * 60_000;
export const extResultCache = new Map<string, CachedExtResult>();
export function extResultKey(platform: string, gameName: string, tagLine: string): string {
  return `${canonicalPlatform(platform)}:${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}`;
}
interface CachedTeamOverview {
  at: number;
  cards: TeamMemberCardData[];
}
export const teamOverviewCache = new Map<string, CachedTeamOverview>();
/** Read at search time (the search can run from an effect, before a re-render). */
export const isConnectedNow = () => useConnection.getState().status.state === "connected";
export const THIRTY_DAYS_MS = 30 * 86_400_000;
const LOBBY_JOIN_SUFFIX_RE =
  /\s+(?:joined the lobby|has joined the lobby|joined the room|lobiye katıldı|odaya katıldı|ist der lobby beigetreten|a rejoint le salon|se unió a la sala)\.?$/i;
export function parseRiotId(input: string): { gameName: string; tagLine: string } | null {
  const cleaned = input.trim().replace(LOBBY_JOIN_SUFFIX_RE, "").trim();
  const i = cleaned.lastIndexOf("#");
  if (i <= 0 || i === cleaned.length - 1) return null;
  const gameName = cleaned.slice(0, i).trim();
  const tagLine = cleaned.slice(i + 1).trim();
  return gameName && tagLine ? { gameName, tagLine } : null;
}
/** Extract up to 5 unique Riot IDs from pasted lobby join lines or comma/newline-separated input. */
export function parseMultiRiotIds(input: string): string[] {
  const chunks = input
    .split(/[\r\n,;]+/)
    .map((c) => c.trim().replace(LOBBY_JOIN_SUFFIX_RE, "").trim())
    .filter(Boolean);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const chunk of chunks) {
    const parsed = parseRiotId(chunk);
    if (!parsed) continue;
    const id = `${parsed.gameName}#${parsed.tagLine}`;
    const low = id.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    out.push(id);
    if (out.length >= 5) break;
  }
  return out;
}
export function parseMatchId(input: string): number | null {
  const m = /^(?:[A-Za-z]{2,5}\d?_|#)?(\d{6,})$/.exec(input.trim());
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
export async function lookup(gameName: string, tagLine: string, puuidHint?: string, regionHint?: string): Promise<Found | null> {
  // Finding a player by name goes to Riot and takes up to a second. Where we have an id that the
  // client knows under this very name, that is the answer already.
  const byId = puuidHint && !puuidHint.startsWith("ext:")
    ? lcu
        .get<Found["summoner"]>(`/lol-summoner/v2/summoners/puuid/${puuidHint}`)
        .then((s) => (s?.gameName?.toLowerCase() === gameName.toLowerCase() && s.tagLine?.toLowerCase() === tagLine.toLowerCase() ? { puuid: puuidHint } : null))
        .catch(() => null)
    : Promise.resolve(null);
  const byName = findAccount(gameName, tagLine).catch(() => null);
  const alias = await Promise.race([byName.then((hit) => (hit?.puuid ? hit : byId)), byId.then((hit) => hit ?? byName)]);
  let puuid = alias?.puuid || (puuidHint && !puuidHint.startsWith("ext:") ? puuidHint : "");
  // Fallback for renamed accounts searched for the first time: grab PUUID from OP.GG v3 cache and resolve live Riot ID via LCU.
  if (!puuid) {
    const hits = await searchExternalPlayers(`${gameName}#${tagLine}`, regionHint || "TR1").catch(() => []);
    const exact = hits.find(
      (h) =>
        h.gameName.toLowerCase() === gameName.toLowerCase() &&
        h.tagLine.toLowerCase() === tagLine.toLowerCase() &&
        h.puuid &&
        !h.puuid.startsWith("ext:"),
    );
    if (exact) puuid = exact.puuid;
  }
  if (!puuid) return null; // the client answers 200 with an empty puuid when nobody matches
  const [summoner, ranked, profile] = await Promise.all([
    lcu.get<Found["summoner"]>(`/lol-summoner/v2/summoners/puuid/${puuid}`),
    lcu.get<RankedStats>(`/lol-ranked/v1/ranked-stats/${puuid}`).catch(() => null),
    // Other players' profile background (tested on patch 16.23).
    lcu.get<{ backgroundSkinId?: number }>(`/lol-summoner/v1/summoner-profile?puuid=${encodeURIComponent(puuid)}`).catch(() => null),
  ]);
  // No background chosen: the client shows the highest-mastery champion.
  let backgroundSkinId = profile?.backgroundSkinId ?? 0;
  if (!backgroundSkinId) {
    const masteries = await lcu.get<{ championId: number; championPoints: number }[]>(`/lol-champion-mastery/v1/${puuid}/champion-mastery`).catch(() => null);
    const top = masteries?.reduce<{ championId: number; championPoints: number } | null>((a, m) => (!a || m.championPoints > a.championPoints ? m : a), null);
    if (top) backgroundSkinId = top.championId * 1000;
  }
  return { puuid, summoner, ranked, backgroundSkinId };
}
/** The second player of a comparison: from the client on its own server, else from OP.GG and U.GG. */
export async function findToolPlayer(gameName: string, tagLine: string, platformId: string, clientPlatform: string | null, puuid?: string): Promise<ToolPlayer | null> {
  if (clientPlatform && clientPlatform === platformId && isConnectedNow()) {
    const hit = await lookup(gameName, tagLine, puuid, platformId).catch(() => null);
    if (hit) {
      const { summoner: s } = hit;
      return { puuid: hit.puuid, gameName: s.gameName, tagLine: s.tagLine, platformId, icon: s.profileIconId, level: s.summonerLevel, solo: hit.ranked?.queues.find((q) => q.queueType === "RANKED_SOLO_5x5") };
    }
  }
  const p = await fetchExternalProfile(gameName, tagLine, platformId);
  return { puuid: p.puuid, gameName: p.gameName, tagLine: p.tagLine, platformId, icon: p.profileIconId, level: p.summonerLevel, solo: p.soloQueue };
}
export function mapFilterToOpggGameType(filter: QueueFilterId): string | undefined | null {
  if (filter === "all") return undefined;
  if (filter === "solo") return "SOLORANKED";
  if (filter === "flex") return "FLEXRANKED";
  if (filter === "aram") return "ARAM";
  return null;
}
export function mergeArchivedGames(puuid: string, extGames: MatchGame[]): MatchGame[] {
  const archived = getArchivedSpecialMatches(puuid);
  if (!archived.length) return extGames;
  const seen = new Set(extGames.map((g) => g.gameId));
  const extra = archived.filter((g) => !seen.has(g.gameId));
  return extra.length ? [...extGames, ...extra].sort((a, b) => b.gameCreation - a.gameCreation) : extGames;
}
/** The same array object while its contents stay the same (a new array would redraw the match list). */
export function useStableList<T extends string>(list: T[]): T[] {
  const key = list.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => list, [key]);
}
/** A callback whose identity never changes, calling the latest function given. */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args: A) => ref.current(...args), []);
}
/** How long a looked-up player's data counts as current when coming back to the page. */
const WING_TIER_ORDER = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
/** The higher of the given tiers (what the client draws around a player's icon), or undefined if none is ranked. */
export function bestTier(...tiers: (string | undefined | null)[]): string | undefined {
  let best = -1;
  for (const tier of tiers) {
    const i = tier ? WING_TIER_ORDER.indexOf(tier.toUpperCase()) : -1;
    if (i > best) best = i;
  }
  return best >= 0 ? WING_TIER_ORDER[best] : undefined;
}
/** Per-queue season summaries (OP.GG), so going back to a tab shows it at once. */
export const queueSummaryCache = new Map<string, { at: number; data: SeasonSummary | null }>();
export function freshQueueSummary(key: string): SeasonSummary | null | undefined {
  const c = queueSummaryCache.get(key);
  return c && Date.now() - c.at < 5 * 60_000 ? c.data : undefined;
}
/** Refreshed: this player's summaries are read again, whichever queue is looked at next. */
export function forgetQueueSummaries(puuid: string) {
  for (const key of queueSummaryCache.keys()) if (key.startsWith(`${puuid}:`)) queueSummaryCache.delete(key);
}
const LOOKUP_VIEW_TTL_MS = 5 * 60_000;
/**
 * True once the user pressed refresh while this view is open. The session's refresh counter
 * outlives the page, so a non-zero value on mount must not force everything to reload.
 */
export function useForcedRefresh(refreshSeq: number): boolean {
  const mountSeq = useRef(refreshSeq);
  return refreshSeq !== mountSeq.current;
}
/** Keep the data already on screen while a reload streams in, until the new one has caught up. */
export function keepWhileLoading(prev: SeasonDetailsSnapshot, next: SeasonDetailsSnapshot): SeasonDetailsSnapshot {
  return next.loading && prev.details.length > next.details.length ? { ...prev, loading: true } : next;
}
export const EMPTY_LOADING_SNAP: SeasonDetailsSnapshot = { details: [], sources: [], loading: true, scannedCount: 0 };
/**
 * Every match the client, OP.GG and U.GG still keep for a player, loaded the first time
 * "All available history" is picked and kept while the player stays on screen (switching to
 * another period and back does not reload it).
 */
export function useAllHistory(identity: PlayerIdentity | null, enabled: boolean, refreshSeq: number, force: boolean): SeasonDetailsSnapshot {
  const key = identity ? `${identity.puuid}|${identity.gameName}#${identity.tagLine}|${identity.platformId}` : "";
  const [state, setState] = useState<{ key: string; started: boolean; snap: SeasonDetailsSnapshot }>(() => ({
    key,
    started: false,
    snap: (identity && peekSeasonDetails(identity.puuid, true)) || EMPTY_LOADING_SNAP,
  }));
  if (state.key !== key) {
    setState({ key, started: false, snap: (identity && peekSeasonDetails(identity.puuid, true)) || EMPTY_LOADING_SNAP });
  }
  if (enabled && !state.started && state.key === key) setState((cur) => ({ ...cur, started: true }));
  const started = state.started && state.key === key;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  useEffect(() => {
    const id = identityRef.current;
    if (!started || !id) return;
    const ctrl = new AbortController();
    void loadPlayerSeasonDetails(id, {
      sinceMs: 0,
      maxSgpGames: 20000,
      maxExtPages: 300,
      force,
      signal: ctrl.signal,
      onUpdate: (snap) => setState((cur) => (cur.key === key ? { ...cur, snap: keepWhileLoading(cur.snap, snap) } : cur)),
    });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, key, refreshSeq]);
  return useDeferredValue(state.snap);
}
export type ProfileEnrichment = Awaited<ReturnType<typeof fetchProfileEnrichment>>;
export const enrichmentCache = new Map<string, { at: number; data: ProfileEnrichment }>();
export function freshEnrichment(puuid: string): ProfileEnrichment | undefined {
  const c = enrichmentCache.get(puuid);
  return c && Date.now() - c.at < LOOKUP_VIEW_TTL_MS ? c.data : undefined;
}
/**
 * A profile kept from an earlier look (profileStore), put into this session's caches: it shows at
 * once, old as it may be, and every part is then brought up to date in place.
 */
export async function openKeptProfile(key: string): Promise<Found | null> {
  const parts = await readProfile(key).catch(() => null);
  if (!parts) return null;
  const newer = (part: SavedPart | undefined, have: { at: number } | undefined) => !!part && (!have || have.at < part.at);
  const found = parts.found?.data as Found | undefined;
  if (found) {
    if (newer(parts.enrichment, enrichmentCache.get(found.puuid))) {
      enrichmentCache.set(found.puuid, parts.enrichment as { at: number; data: ProfileEnrichment });
    }
    if (parts.history) seedHistory(found.puuid, parts.history.data as MatchHistorySnapshot);
  }
  if (newer(parts.lp, lpTimelineCache.get(key))) {
    lpTimelineCache.set(key, { at: parts.lp!.at, ...(parts.lp!.data as LpTimeline) });
  }
  if (newer(parts.ext, extResultCache.get(key))) extResultCache.set(key, parts.ext!.data as CachedExtResult);
  return found ?? null;
}
/** The names scans kept with a profile, one per kind of source. */
export interface SavedNames {
  client: PastNameScanResult;
  ext: PastNameScanResult;
}
const lpTimelineCache = new Map<string, LpTimeline & { at: number }>();
function lpTimelineKey(gameName: string, tagLine: string, platformId: string): string {
  return `${canonicalPlatform(platformId)}:${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}`;
}
function freshLpTimeline(key: string): LpTimelineEntry[] | undefined {
  const c = lpTimelineCache.get(key);
  // One with pages missing is shown, but asked for again.
  return c?.complete && Date.now() - c.at < LOOKUP_VIEW_TTL_MS ? c.timeline : undefined;
}
/** Ranked matches with real LP changes / promotions (U.GG) for the rank history chart. */
export function useLpTimeline(
  gameName: string,
  tagLine: string,
  platformId: string,
  refreshSeq: number,
  forced: boolean,
): { timeline: LpTimelineEntry[] | undefined; loading: boolean } {
  const key = lpTimelineKey(gameName, tagLine, platformId);
  const [state, setState] = useState(() => {
    const cached = lpTimelineCache.get(key)?.timeline;
    return { key, timeline: cached, loading: !cached };
  });
  useEffect(() => {
    const cached = freshLpTimeline(key);
    if (cached && !forced) {
      setState((prev) => (prev.key === key && prev.timeline === cached && !prev.loading ? prev : { key, timeline: cached, loading: false }));
      return;
    }
    const ctrl = new AbortController();
    setState((prev) => {
      const timeline = prev.key === key ? prev.timeline : lpTimelineCache.get(key)?.timeline;
      return { key, timeline, loading: !timeline };
    });
    void fetchLpTimeline(gameName, tagLine, platformId, { signal: ctrl.signal, known: lpTimelineCache.get(key) })
      .then((res) => {
        if (ctrl.signal.aborted) return;
        const lp: LpTimeline = { timeline: res.timeline, complete: res.complete };
        lpTimelineCache.set(key, { at: Date.now(), ...lp });
        void saveProfilePart(key, "lp", lp);
        setState({ key, timeline: res.timeline, loading: false });
      })
      .catch(() => {
        /* chart falls back to match-based estimates */
        if (!ctrl.signal.aborted) setState((prev) => ({ key, timeline: prev.key === key ? prev.timeline : undefined, loading: false }));
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refreshSeq, forced]);
  if (state.key !== key) {
    const cached = lpTimelineCache.get(key)?.timeline;
    return { timeline: cached, loading: !cached };
  }
  return { timeline: state.timeline, loading: state.loading };
}
