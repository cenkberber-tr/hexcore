import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ToolbarPopover } from "@/components/Popover";
import { WhileShown } from "@/components/PageActive";
import { useNav, useNavState } from "@/stores/navigation";
import { create } from "zustand";
import { ArrowLeft, Check, ChevronRight, Globe, History, RefreshCw, Search, Star, UserRound, Users, X } from "lucide-react";
import { ProfileLinks } from "@/components/ProfileLinks";
import { ScrollJumpButtons } from "./ScrollJump";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/PlayScreen";
import { EmptyState, GameImage, InlineError, Notice, PageHeader, Panel, Select, Spinner, Tabs } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { skinSplashUrl } from "@/lib/assets";
import { useIconNames, useSkinNames } from "@/lib/gameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useConnection, useIsConnected } from "@/stores/connection";
import { PLATFORM_REGION } from "@/lib/riotIdSuggest";
import { findSeenPuuid, recordSeenPlayers, useSeenPlayers } from "@/lib/seenPlayers";
import { useFavorites } from "@/lib/playerFavorites";
import { computePlayerSummary, matchesQueueFilter, type ChampRowStat, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import { getArchivedSpecialMatches } from "@/lib/specialMatchCache";
import {
  fetchSgpPage,
  getCachedMatchDetail,
  mergePastNameSources,
  normalizePastNameRecords,
  scanSgpPastNames,
  type PastNameCoverage,
  type PastNameRecord,
  type PastNameScanResult,
  type PastNameSource,
} from "@/lib/matchAnalytics";
import { mergeArchivedNames, pastNameArchiveKeys, usePastNamesArchive } from "@/stores/pastNamesArchive";
import { keepProfile, readProfile, saveProfilePart, type SavedPart } from "@/lib/profileStore";
import { loadPlayerSeasonDetails, matchDetailToSummary, peekSeasonDetails, type PlayerIdentity, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import { decimal, errorMessage, formatRank, isRanked } from "@/lib/format";
import { formatPercent } from "@/lib/statNames";
import {
  autoSyncExternalProfile,
  canonicalPlatform,
  fetchExternalMatchesFirstPage,
  fetchExternalMatchesNextPage,
  fetchExternalProfile,
  fetchExternalSeasonSummary,
  fetchLpTimeline,
  type LpTimeline,
  fetchProfileEnrichment,
  mergeRankedQueue,
  needsAutoSync,
  scanExternalPastNames,
  searchAcrossRegions,
  searchExternalPlayers,
  type AverageTierInfo,
  type ExternalProfile,
  type ExternalSearchHit,
  type LpTimelineEntry,
  type SeasonSummary,
} from "@/lib/externalProfile";

import { lcu } from "@/lib/lcu";
import type { CurrentSummoner, MatchGame, RankedQueue, RankedStats, RegionLocale, SummonerById } from "@/lib/types";
import {
  GameDetailView,
  findSameMatch,
  loadUntilFor,
  MatchList,
  runLoadMore,
  historySnapshot,
  seedHistory,
  useMatchHistory,
  type LoadMoreProgress,
  type MatchHistorySnapshot,
  type MatchFocusRequest,
  type LoadMoreRequest,
  type ServiceSource,
} from "@/features/matches/MatchList";
import { FadeSwitch, Pop, useReduceMotion } from "@/components/motion";
import { EncounterChecker, FrequentTeammates } from "./MatchAnalytics";
import { TopPlayers } from "./TopPlayers";
import { PlayerAnalyticsDashboard, RankedQueueCard, type StatsScope } from "./PlayerProfileWidgets";
import { useRecent, type RecentMeta } from "@/stores/lookupRecent";
import { RiotIdInput } from "./RiotIdInput";
import { localeTag, t, tk } from "@/i18n";
import { ProfileTools, type ToolPlayer } from "./ProfileTools";

interface Found {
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

const useLookupSession = create<LookupSessionState>((set) => ({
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

interface CachedExtResult {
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

const EXT_RESULT_CACHE_TTL_MS = 5 * 60_000;
const extResultCache = new Map<string, CachedExtResult>();

function extResultKey(platform: string, gameName: string, tagLine: string): string {
  return `${canonicalPlatform(platform)}:${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}`;
}

interface CachedTeamOverview {
  at: number;
  cards: TeamMemberCardData[];
}
const teamOverviewCache = new Map<string, CachedTeamOverview>();

/** Read at search time (the search can run from an effect, before a re-render). */
const isConnectedNow = () => useConnection.getState().status.state === "connected";

const THIRTY_DAYS_MS = 30 * 86_400_000;
const LOBBY_JOIN_SUFFIX_RE =
  /\s+(?:joined the lobby|has joined the lobby|joined the room|lobiye katıldı|odaya katıldı|ist der lobby beigetreten|a rejoint le salon|se unió a la sala)\.?$/i;

function parseRiotId(input: string): { gameName: string; tagLine: string } | null {
  const cleaned = input.trim().replace(LOBBY_JOIN_SUFFIX_RE, "").trim();
  const i = cleaned.lastIndexOf("#");
  if (i <= 0 || i === cleaned.length - 1) return null;
  const gameName = cleaned.slice(0, i).trim();
  const tagLine = cleaned.slice(i + 1).trim();
  return gameName && tagLine ? { gameName, tagLine } : null;
}

/** Extract up to 5 unique Riot IDs from pasted lobby join lines or comma/newline-separated input. */
function parseMultiRiotIds(input: string): string[] {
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

function parseMatchId(input: string): number | null {
  const m = /^(?:[A-Za-z]{2,5}\d?_|#)?(\d{6,})$/.exec(input.trim());
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function lookup(gameName: string, tagLine: string, puuidHint?: string, regionHint?: string): Promise<Found | null> {
  const q = `gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`;
  // Finding a player by name goes to Riot and takes up to a second. Where we have an id that the
  // client knows under this very name, that is the answer already.
  const byId = puuidHint && !puuidHint.startsWith("ext:")
    ? lcu
        .get<Found["summoner"]>(`/lol-summoner/v2/summoners/puuid/${puuidHint}`)
        .then((s) => (s?.gameName?.toLowerCase() === gameName.toLowerCase() && s.tagLine?.toLowerCase() === tagLine.toLowerCase() ? { puuid: puuidHint } : null))
        .catch(() => null)
    : Promise.resolve(null);
  const byName = lcu.get<{ puuid: string }>(`/lol-summoner/v1/alias/lookup?${q}`).catch(() => null);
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
async function findToolPlayer(gameName: string, tagLine: string, platformId: string, clientPlatform: string | null, puuid?: string): Promise<ToolPlayer | null> {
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

function mapFilterToOpggGameType(filter: QueueFilterId): string | undefined | null {
  if (filter === "all") return undefined;
  if (filter === "solo") return "SOLORANKED";
  if (filter === "flex") return "FLEXRANKED";
  if (filter === "aram") return "ARAM";
  return null;
}

function mergeArchivedGames(puuid: string, extGames: MatchGame[]): MatchGame[] {
  const archived = getArchivedSpecialMatches(puuid);
  if (!archived.length) return extGames;
  const seen = new Set(extGames.map((g) => g.gameId));
  const extra = archived.filter((g) => !seen.has(g.gameId));
  return extra.length ? [...extGames, ...extra].sort((a, b) => b.gameCreation - a.gameCreation) : extGames;
}

function FavoriteStarButton({
  riotId,
  puuid,
  platformId,
  profileIconId,
}: {
  riotId: string;
  puuid?: string;
  platformId?: string;
  profileIconId?: number;
}) {
  const favorites = useFavorites((s) => s.items);
  const toggle = useFavorites((s) => s.toggle);
  const low = riotId.trim().toLowerCase();
  const realPuuid = puuid && !puuid.startsWith("ext:") ? puuid : undefined;
  const fav = favorites.some(
    (x) => x.id.toLowerCase() === low || (!!realPuuid && !!x.puuid && x.puuid === realPuuid),
  );
  return (
    <button
      type="button"
      onClick={() => toggle({ id: riotId, puuid: realPuuid, platformId, profileIconId })}
      title={fav ? t("Remove from favorites") : t("Add to favorites")}
      aria-label={fav ? t("Remove from favorites") : t("Add to favorites")}
      aria-pressed={fav}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center border transition-colors ${
        fav
          ? "border-gold-2 bg-gold-6/40 text-gold-1"
          : "border-hex-line bg-hex-black/50 text-grey-2 hover:border-gold-4 hover:text-gold-1"
      }`}
    >
      <Star size={14} className={fav ? "fill-gold-2 text-gold-2" : ""} />
    </button>
  );
}


/** The same array object while its contents stay the same (a new array would redraw the match list). */
function useStableList<T extends string>(list: T[]): T[] {
  const key = list.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => list, [key]);
}

/** A callback whose identity never changes, calling the latest function given. */
function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args: A) => ref.current(...args), []);
}

/** How long a looked-up player's data counts as current when coming back to the page. */
const QUEUE_FILTER_LABEL: Record<QueueFilterId, string> = {
  all: tk("All queues"),
  solo: tk("Solo / Duo"),
  flex: tk("Flex 5v5"),
  normal: tk("Normal"),
  aram: tk("ARAM"),
  mayhem: tk("ARAM: Mayhem"),
  arena: tk("Arena"),
};
const queueFilterLabel = (f: QueueFilterId) => t(QUEUE_FILTER_LABEL[f]);

const WING_TIER_ORDER = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
/** The higher of the given tiers (what the client draws around a player's icon), or undefined if none is ranked. */
function bestTier(...tiers: (string | undefined | null)[]): string | undefined {
  let best = -1;
  for (const tier of tiers) {
    const i = tier ? WING_TIER_ORDER.indexOf(tier.toUpperCase()) : -1;
    if (i > best) best = i;
  }
  return best >= 0 ? WING_TIER_ORDER[best] : undefined;
}
/** Per-queue season summaries (OP.GG), so going back to a tab shows it at once. */
const queueSummaryCache = new Map<string, { at: number; data: SeasonSummary | null }>();
function freshQueueSummary(key: string): SeasonSummary | null | undefined {
  const c = queueSummaryCache.get(key);
  return c && Date.now() - c.at < 5 * 60_000 ? c.data : undefined;
}
/** Refreshed: this player's summaries are read again, whichever queue is looked at next. */
function forgetQueueSummaries(puuid: string) {
  for (const key of queueSummaryCache.keys()) if (key.startsWith(`${puuid}:`)) queueSummaryCache.delete(key);
}

const LOOKUP_VIEW_TTL_MS = 5 * 60_000;

/**
 * True once the user pressed refresh while this view is open. The session's refresh counter
 * outlives the page, so a non-zero value on mount must not force everything to reload.
 */
function useForcedRefresh(refreshSeq: number): boolean {
  const mountSeq = useRef(refreshSeq);
  return refreshSeq !== mountSeq.current;
}

/** Keep the data already on screen while a reload streams in, until the new one has caught up. */
function keepWhileLoading(prev: SeasonDetailsSnapshot, next: SeasonDetailsSnapshot): SeasonDetailsSnapshot {
  return next.loading && prev.details.length > next.details.length ? { ...prev, loading: true } : next;
}

const EMPTY_LOADING_SNAP: SeasonDetailsSnapshot = { details: [], sources: [], loading: true, scannedCount: 0 };

/**
 * Every match the client, OP.GG and U.GG still keep for a player, loaded the first time
 * "All available history" is picked and kept while the player stays on screen (switching to
 * another period and back does not reload it).
 */
function useAllHistory(identity: PlayerIdentity | null, enabled: boolean, refreshSeq: number, force: boolean): SeasonDetailsSnapshot {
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

type ProfileEnrichment = Awaited<ReturnType<typeof fetchProfileEnrichment>>;
const enrichmentCache = new Map<string, { at: number; data: ProfileEnrichment }>();
function freshEnrichment(puuid: string): ProfileEnrichment | undefined {
  const c = enrichmentCache.get(puuid);
  return c && Date.now() - c.at < LOOKUP_VIEW_TTL_MS ? c.data : undefined;
}

/**
 * A profile kept from an earlier look (profileStore), put into this session's caches: it shows at
 * once, old as it may be, and every part is then brought up to date in place.
 */
async function openKeptProfile(key: string): Promise<Found | null> {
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
interface SavedNames {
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
function useLpTimeline(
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

function pastNameSourceLabel(source: PastNameSource): string {
  if (source === "opgg") return "OP.GG";
  if (source === "ugg") return "U.GG";
  return t("Client");
}

function PastNamesButton({
  currentGameName,
  currentTagLine,
  puuid,
  altPuuid,
  platformId,
  externalNames,
  games,
}: {
  currentGameName: string;
  currentTagLine: string;
  puuid?: string;
  altPuuid?: string;
  platformId: string;
  externalNames?: string[];
  games: MatchGame[];
}) {
  const connected = useIsConnected();
  const [open, setOpen] = useState(false);
  const [scanState, setScanState] = useState<{
    scanning: boolean;
    scannedGames: number;
    names: PastNameRecord[];
    coverage: PastNameCoverage[];
  }>({ scanning: false, scannedGames: 0, names: [], coverage: [] });
  const anchorRef = useRef<HTMLDivElement>(null);
  const archivePlayers = usePastNamesArchive((s) => s.players);
  const recordArchive = usePastNamesArchive((s) => s.record);
  const archiveKeys = useMemo(
    () => pastNameArchiveKeys({ puuids: [puuid, altPuuid], platformId, gameName: currentGameName, tagLine: currentTagLine }),
    [puuid, altPuuid, platformId, currentGameName, currentTagLine],
  );
  const archivedNames = useMemo(
    () => mergeArchivedNames(...archiveKeys.map((k) => archivePlayers[k]?.names ?? [])),
    [archiveKeys, archivePlayers],
  );
  const archivedPastCount = useMemo(
    () => normalizePastNameRecords(new Map(archivedNames.map((r) => [r.name.toLowerCase(), r])), currentGameName, currentTagLine).length,
    [archivedNames, currentGameName, currentTagLine],
  );

  useEffect(() => {
    const targetPuuid = puuid && !puuid.startsWith("ext:") ? puuid : altPuuid && !altPuuid.startsWith("ext:") ? altPuuid : "";
    if (!targetPuuid && (!currentGameName || !currentTagLine)) return;

    const ctrl = new AbortController();
    const emptyRes: PastNameScanResult = { scannedGames: 0, names: [], coverage: [] };
    let clientRes = emptyRes;
    let extRes = emptyRes;
    const profileKey = extResultKey(platformId, currentGameName, currentTagLine);
    const publish = (scanning: boolean) => {
      if (ctrl.signal.aborted) return;
      const merged = new Map<string, PastNameRecord>();
      for (const rec of [...clientRes.names, ...extRes.names]) {
        const k = rec.name.trim().toLowerCase();
        const prev = merged.get(k);
        if (!prev) {
          merged.set(k, { ...rec });
          continue;
        }
        merged.set(k, {
          name: (rec.lastSeen ?? 0) >= (prev.lastSeen ?? 0) ? rec.name : prev.name,
          games: Math.max(prev.games, rec.games),
          firstSeen:
            prev.firstSeen && rec.firstSeen ? Math.min(prev.firstSeen, rec.firstSeen) : (prev.firstSeen ?? rec.firstSeen),
          lastSeen:
            prev.lastSeen && rec.lastSeen ? Math.max(prev.lastSeen, rec.lastSeen) : (prev.lastSeen ?? rec.lastSeen),
          sources: mergePastNameSources(prev.sources, rec.sources),
        });
      }
      setScanState({
        scanning,
        scannedGames: clientRes.scannedGames + extRes.scannedGames,
        names: normalizePastNameRecords(merged, currentGameName, currentTagLine),
        coverage: [...clientRes.coverage, ...extRes.coverage],
      });
      if (!scanning) {
        // Keep everything found (and the name in use right now) in the local archive, so it
        // still shows up after the sources forget those matches or the player renames again.
        const keys = pastNameArchiveKeys({ puuids: [puuid, altPuuid], platformId, gameName: currentGameName, tagLine: currentTagLine });
        const currentId = currentTagLine.trim() ? `${currentGameName.trim()}#${currentTagLine.trim()}` : currentGameName.trim();
        recordArchive(keys, [...merged.values(), ...(currentId ? [{ name: currentId, games: 0, lastSeen: Date.now() }] : [])]);
        // With the profile too, so the next look only reads the matches played since.
        const names: SavedNames = { client: clientRes, ext: extRes };
        void saveProfilePart(profileKey, "names", names);
      }
    };
    setScanState({ scanning: true, scannedGames: 0, names: [], coverage: [] });

    // Client, OP.GG and U.GG are always scanned together: each keeps a different depth of history.
    const clientScan = (known: PastNameScanResult | undefined) =>
      connected && targetPuuid
        ? scanSgpPastNames({
            puuid: targetPuuid,
            known,
            currentGameName,
            currentTagLine,
            signal: ctrl.signal,
            onProgress: (prog) => {
              clientRes = prog;
              publish(true);
            },
          })
            .then((res) => {
              clientRes = res;
            })
            .catch(() => undefined)
        : Promise.resolve();
    const extScan = (known: PastNameScanResult | undefined) => scanExternalPastNames({
      known,
      puuid: altPuuid || puuid || "",
      platformId,
      currentGameName,
      currentTagLine,
      maxPages: 40,
      maxUggPages: 50,
      signal: ctrl.signal,
      onProgress: (prog) => {
        extRes = prog;
        publish(true);
      },
    })
      .then((res) => {
        extRes = res;
      })
      .catch(() => undefined);

    void readProfile(profileKey)
      .catch(() => null)
      .then((parts) => {
        if (ctrl.signal.aborted) return;
        const kept = parts?.names?.data as SavedNames | undefined;
        if (kept) {
          clientRes = kept.client;
          extRes = kept.ext;
          publish(true);
        }
        return Promise.all([clientScan(kept?.client), extScan(kept?.ext)]).then(() => publish(false));
      });

    return () => {
      ctrl.abort();
    };
  }, [connected, puuid, altPuuid, platformId, currentGameName, currentTagLine, recordArchive]);

  const combinedNames = useMemo<PastNameRecord[]>(() => {
    const acc = new Map<string, PastNameRecord>();
    const addRec = (rec: PastNameRecord) => {
      const clean = rec.name.trim();
      if (!clean) return;
      const k = clean.toLowerCase();
      const prev = acc.get(k);
      if (!prev) {
        acc.set(k, { ...rec, name: clean });
      } else {
        acc.set(k, {
          name: prev.lastSeen && (!rec.lastSeen || prev.lastSeen >= rec.lastSeen) ? prev.name : clean,
          games: Math.max(prev.games, rec.games),
          firstSeen:
            prev.firstSeen && rec.firstSeen
              ? Math.min(prev.firstSeen, rec.firstSeen)
              : (prev.firstSeen ?? rec.firstSeen),
          lastSeen:
            prev.lastSeen && rec.lastSeen
              ? Math.max(prev.lastSeen, rec.lastSeen)
              : (prev.lastSeen ?? rec.lastSeen),
          sources: mergePastNameSources(prev.sources, rec.sources),
        });
      }
    };

    for (const r of scanState.names) addRec(r);
    for (const r of archivedNames) addRec(r);
    // OP.GG's legacy Summoner Name, only passed on when the account predates Riot IDs.
    for (const n of externalNames ?? []) addRec({ name: n, games: 0, sources: ["opgg"], legacy: true });

    // Names in loaded matches, only where exactly one participant is this player (a match
    // with several would be a mis-attributed detail, not evidence).
    const puuids = new Set([puuid, altPuuid].filter((p): p is string => !!p && !p.startsWith("ext:")));
    if (puuids.size > 0) {
      for (const g of games) {
        const detail = getCachedMatchDetail(g.gameId);
        if (!detail) continue;
        const mine = detail.participantIdentities.filter((ident) => !!ident.player.puuid && puuids.has(ident.player.puuid));
        if (mine.length !== 1) continue;
        const { gameName, tagLine } = mine[0]!.player;
        if (!gameName) continue;
        const ts = g.gameCreation || undefined;
        addRec({ name: tagLine ? `${gameName}#${tagLine}` : gameName, firstSeen: ts, lastSeen: ts, games: 1 });
      }
    }

    return normalizePastNameRecords(acc, currentGameName, currentTagLine);
  }, [scanState.names, archivedNames, externalNames, currentGameName, currentTagLine, puuid, altPuuid, games]);

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(localeTag(), { month: "short", year: "numeric" }),
    [],
  );
  // The oldest match any source reached: the end of what can be traced from match history.
  const oldestReached = useMemo(() => {
    const ts = scanState.coverage.map((c) => c.oldestTs ?? 0).filter((v) => v > 0);
    return ts.length ? Math.min(...ts) : 0;
  }, [scanState.coverage]);
  // Undated legacy Summoner Names predate Riot IDs, so they go after the oldest match reached.
  const timeline = useMemo(() => {
    const dated = combinedNames.filter((r) => r.lastSeen || r.firstSeen);
    const undated = combinedNames.filter((r) => !r.lastSeen && !r.firstSeen);
    return { dated, undated };
  }, [combinedNames]);
  const currentId = currentTagLine.trim() ? `${currentGameName.trim()}#${currentTagLine.trim()}` : currentGameName.trim();

  return (
    <div ref={anchorRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={t("Past names")}
        aria-label={t("Past names")}
        aria-expanded={open}
        className={`inline-flex h-7 shrink-0 items-center justify-center gap-1 border px-2 text-[11px] font-medium tabular-nums transition-colors ${
          open || combinedNames.length > 0
            ? "border-gold-4/80 bg-gold-6/30 text-gold-2 hover:border-gold-2 hover:text-gold-1"
            : "border-hex-line bg-hex-black/50 text-grey-2 hover:border-gold-4 hover:text-gold-1"
        }`}
      >
        {scanState.scanning && combinedNames.length === 0 ? <Spinner size={12} /> : <History size={13} />}
        {combinedNames.length > 0 && <span>{combinedNames.length}</span>}
      </button>
      <ToolbarPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)}>
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-hex-line px-3 py-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-gold-3">
              <History size={11} />
              <span>{t("Past names")}</span>
              {combinedNames.length > 0 && <span className="text-grey-muted">({combinedNames.length})</span>}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] tabular-nums text-grey-faint">
              {scanState.scanning && <Spinner size={10} />}
              {scanState.scannedGames > 0 && (
                <span>
                  {scanState.scanning
                    ? t("Scanning match history ({n} games)…", { n: scanState.scannedGames })
                    : t("Scanned {n} games", { n: scanState.scannedGames })}
                </span>
              )}
            </div>
          </div>
          {combinedNames.length === 0 ? (
            <div className="px-3 py-3 text-[12px] text-grey-faint">
              {scanState.scanning
                ? t("Scanning match history ({n} games)…", { n: scanState.scannedGames })
                : t("No past name changes found.")}
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto px-3 py-1">
              {/* Timeline: the name in use now, then every earlier name newest first, then where the
                  traceable history ends. */}
              <div className="relative flex items-center gap-2 py-1.5 pl-4 text-[12px]">
                <span className="absolute bottom-0 left-[3px] top-1/2 w-px bg-hex-line" />
                <span className="absolute left-0 top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full bg-gold-2" />
                <span className="truncate font-medium text-gold-1">{currentId}</span>
                <span className="shrink-0 border border-gold-4/60 px-1 text-[9px] leading-[14px] text-gold-3">{t("Current name")}</span>
              </div>
              {[...timeline.dated, ...timeline.undated].map((rec, i, all) => {
                const hashIdx = rec.name.lastIndexOf("#");
                const main = hashIdx > 0 ? rec.name.slice(0, hashIdx) : rec.name;
                const tag = hashIdx > 0 ? rec.name.slice(hashIdx) : "";
                const showMarker = oldestReached > 0 && !scanState.scanning;
                const lineBelow = i < all.length - 1 || (showMarker && !timeline.undated.length);
                return (
                  <Fragment key={rec.name}>
                    {showMarker && i === timeline.dated.length && (
                      <div className="relative flex items-center py-1.5 pl-4 text-[10.5px] text-grey-faint">
                        <span className="absolute bottom-0 left-[3px] top-0 w-px bg-hex-line" />
                        <span className="absolute left-[1px] top-1/2 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-hex-line" />
                        {t("Oldest match reached: {date}", { date: dateFmt.format(new Date(oldestReached)) })}
                      </div>
                    )}
                    <div className="relative flex items-center justify-between gap-2 py-1.5 pl-4 text-[12px]">
                      <span className={`absolute left-[3px] top-0 w-px bg-hex-line ${lineBelow ? "bottom-0" : "h-1/2"}`} />
                      <span className="absolute left-0 top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full border border-gold-4 bg-hex-black" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-medium text-gold-1">
                          {main}
                          {tag && <span className="font-normal text-grey-faint">{tag}</span>}
                        </span>
                        {(!!rec.sources?.length || !tag) && (
                          <span className="flex gap-1 pt-0.5">
                            {!tag && (
                              <span className="border border-gold-4/50 px-1 text-[9px] leading-[14px] text-gold-3">{t("Legacy summoner name")}</span>
                            )}
                            {rec.sources?.map((src) => (
                              <span key={src} className="border border-hex-line px-1 text-[9px] leading-[14px] text-grey-muted">
                                {pastNameSourceLabel(src)}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                      {(rec.lastSeen || rec.games > 0) && (
                        <span className="shrink-0 text-right text-[10.5px] tabular-nums text-grey-faint">
                          {rec.firstSeen && rec.lastSeen && dateFmt.format(new Date(rec.firstSeen)) !== dateFmt.format(new Date(rec.lastSeen))
                            ? `${dateFmt.format(new Date(rec.firstSeen))} – ${dateFmt.format(new Date(rec.lastSeen))}`
                            : rec.lastSeen
                              ? dateFmt.format(new Date(rec.lastSeen))
                              : ""}
                          {rec.lastSeen && rec.games > 0 ? " · " : ""}
                          {rec.games > 0 ? t("{n} games", { n: rec.games }) : ""}
                        </span>
                      )}
                    </div>
                  </Fragment>
                );
              })}
              {oldestReached > 0 && !scanState.scanning && !timeline.undated.length && (
                <div className="relative flex items-center py-1.5 pl-4 text-[10.5px] text-grey-faint">
                  <span className="absolute left-[3px] top-0 h-1/2 w-px bg-hex-line" />
                  <span className="absolute left-[1px] top-1/2 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-hex-line" />
                  {t("Oldest match reached: {date}", { date: dateFmt.format(new Date(oldestReached)) })}
                </div>
              )}
            </div>
          )}
          {(scanState.coverage.length > 0 || archivedPastCount > 0) && (
            <div className="flex flex-col gap-0.5 border-t border-hex-line px-3 py-2 text-[10.5px] tabular-nums text-grey-faint">
              {archivedPastCount > 0 && (
                <div className="flex items-center justify-between gap-2" title={t("Names found in earlier lookups are kept on this computer")}>
                  <span className="text-grey-muted">{t("Local archive")}</span>
                  <span>{t("{n} saved names", { n: archivedPastCount })}</span>
                </div>
              )}
              {scanState.coverage.map((cov) => (
                <div key={cov.source} className="flex items-center justify-between gap-2">
                  <span className="text-grey-muted">{pastNameSourceLabel(cov.source)}</span>
                  <span className="flex items-center gap-1">
                    {t("{n} games", { n: cov.scannedGames })}
                    {cov.oldestTs ? ` · ${t("back to {date}", { date: dateFmt.format(new Date(cov.oldestTs)) })}` : ""}
                    {cov.reachedEnd && (
                      <span title={t("Reached the oldest match this source keeps")} className="inline-flex text-win">
                        <Check size={11} />
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </ToolbarPopover>
    </div>
  );
}

/**
 * The right side of the profile card: the last 10 games as win/loss boxes, the main role and the
 * three most played champions, so the player reads at a glance before the panels below.
 */
function ProfileSnapshot({ recent, season }: { recent: MatchGame[]; season: MatchGame[] }) {
  const last = useMemo(
    () =>
      recent
        .filter((g) => g.gameDuration >= 300)
        .sort((a, b) => b.gameCreation - a.gameCreation)
        .slice(0, 10),
    [recent],
  );
  const { role, roleShare, top } = useMemo(() => {
    const roles = new Map<string, number>();
    const champs = new Map<number, { n: number; wins: number }>();
    let withRole = 0;
    for (const g of season) {
      const p = g.participants[0];
      if (!p || g.gameDuration < 300) continue;
      const pos = (p.stats.teamPosition || "").toUpperCase();
      if (pos && pos !== "NONE" && pos !== "INVALID") {
        roles.set(pos, (roles.get(pos) ?? 0) + 1);
        withRole++;
      }
      const c = champs.get(p.championId) ?? { n: 0, wins: 0 };
      c.n++;
      if (p.stats.win) c.wins++;
      champs.set(p.championId, c);
    }
    const best = [...roles.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      role: best?.[0] ?? null,
      roleShare: best && withRole ? Math.round((best[1] / withRole) * 100) : 0,
      top: [...champs.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 3),
    };
  }, [season]);
  const wins = last.filter((g) => g.participants[0]?.stats.win).length;
  // Until the games are in, the row keeps its place with placeholders: the card never grows later.
  const pending = <span className="inline-block h-4 w-24 animate-pulse bg-hex-raised/70" />;
  return (
    // Three groups built the same way (a small label on top, a 24px row under it), so the boxes,
    // the role and the champions line up on one baseline.
    <div className="relative mt-4 flex flex-wrap items-stretch justify-between gap-y-2 border-t border-hex-line/60 pt-3">
      {last.length === 0 && <SnapshotGroup label={t("Last {n} games", { n: 10 })}>{pending}</SnapshotGroup>}
      {last.length > 0 && (
        <SnapshotGroup
          label={t("Last {n} games", { n: last.length })}
          extra={
            <>
              <span className="text-win">{t("{n}W", { n: wins })}</span> <span className="text-loss">{t("{n}L", { n: last.length - wins })}</span>
            </>
          }
        >
          <div className="flex gap-[3px]">
            {last.map((g) => {
              const win = !!g.participants[0]?.stats.win;
              return <span key={g.gameId} className={`h-4 w-3 ${win ? "bg-win/80" : "bg-loss/80"}`} title={win ? t("Victory") : t("Defeat")} />;
            })}
          </div>
        </SnapshotGroup>
      )}
      {!(role && POSITION_LABEL[role]) && <SnapshotGroup label={t("Main role")}>{season.length ? <span className="text-[12px] text-grey-faint">—</span> : pending}</SnapshotGroup>}
      {role && POSITION_LABEL[role] && (
        <SnapshotGroup label={t("Main role")}>
          <span className="flex items-center gap-1.5 text-[12px] text-grey-1">
            <PositionIcon light position={role} size={18} />
            <span>
              {t(POSITION_LABEL[role]!)} <span className="tabular-nums text-grey-faint">%{roleShare}</span>
            </span>
          </span>
        </SnapshotGroup>
      )}
      {top.length === 0 && <SnapshotGroup label={t("Champions")}>{pending}</SnapshotGroup>}
      {top.length > 0 && (
        <SnapshotGroup label={t("Champions")} title={t("Top champions")}>
          <span className="flex items-center gap-1">
            {top.map(([id, c]) => (
              <span key={id} title={t("{n} games · %{wr}", { n: c.n, wr: Math.round((c.wins / c.n) * 100) })}>
                <ChampionIcon id={id} size={24} />
              </span>
            ))}
          </span>
        </SnapshotGroup>
      )}
    </div>
  );
}

/** One column of the profile snapshot: label (and an optional note) on top, a 24px row below. */
function SnapshotGroup({ label, title, extra, children }: { label: string; title?: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-1 border-l border-hex-line/60 px-3.5 first:border-l-0 first:pl-0 last:pr-0" title={title}>
      <div className="flex items-baseline gap-2 whitespace-nowrap text-[10px] uppercase tracking-client text-grey-faint">
        <span>{label}</span>
        {extra && <span className="normal-case tracking-normal tabular-nums">{extra}</span>}
      </div>
      <div className="flex h-6 items-center">{children}</div>
    </div>
  );
}

function PlayerResult({ found, region, refreshSeq = 0, onSelectPlayer }: { found: Found; region: RegionLocale | undefined; refreshSeq?: number; onSelectPlayer: (riotId: string, puuid?: string) => void }) {
  const s = found.summoner;
  // Named as the matches name it: a "TR" that turns into "TR1" with them would load it all again.
  const fallbackRegion = canonicalPlatform(region?.region || "TR1");
  const history = useMatchHistory(found.puuid, true, {
    gameName: s.gameName,
    tagLine: s.tagLine,
    platformId: fallbackRegion,
  });
  const games = history.data?.games.games ?? [];
  const solo = found.ranked?.queues.find((q) => q.queueType === "RANKED_SOLO_5x5");
  const flex = found.ranked?.queues.find((q) => q.queueType === "RANKED_FLEX_SR");
  const platformId = games[0]?.platformId;
  const skinNames = useSkinNames();
  const iconNames = useIconNames();
  const [queueFilter, setQueueFilter] = useState<QueueFilterId>("all");
  const [statsScope, setStatsScope] = useState<StatsScope>("season");
  const [cutoff30d, setCutoff30d] = useState<number>(0);
  const [queueSeason, setQueueSeason] = useState<{ filter: QueueFilterId; data: SeasonSummary | null } | undefined>(undefined);
  const [queueSeasonLoading, setQueueSeasonLoading] = useState(false);
  const forced = useForcedRefresh(refreshSeq);
  // Start from what this player already has in memory, so coming back to the page shows the
  // same data at once instead of emptying and refilling the panels.
  const [seasonSnapLive, setSeasonSnap] = useState<SeasonDetailsSnapshot>(() => peekSeasonDetails(found.puuid) ?? EMPTY_LOADING_SNAP);
  // The season's panels redraw at low priority, so scrolling and clicks stay smooth while it loads.
  const seasonSnap = useDeferredValue(seasonSnapLive);
  // Saved matches on screen while newer ones load: the page works as usual, no loading overlays.
  const seasonBusy = seasonSnap.loading && !seasonSnap.fromDisk;
  const [enrichment, setEnrichment] = useState<ProfileEnrichment | null>(() => enrichmentCache.get(found.puuid)?.data ?? null);
  const [enrichmentLoading, setEnrichmentLoading] = useState(() => !enrichmentCache.has(found.puuid));
  const effectivePlatform = platformId || fallbackRegion;
  const seasonPuuid = enrichment?.opggPuuid || found.puuid;
  const lpTimelineState = useLpTimeline(s.gameName, s.tagLine, effectivePlatform, refreshSeq, forced);
  const lpTimeline = lpTimelineState.timeline;

  const shownPuuidRef = useRef(found.puuid);
  useEffect(() => {
    if (shownPuuidRef.current === found.puuid) return;
    shownPuuidRef.current = found.puuid;
    const cachedEnrichment = enrichmentCache.get(found.puuid)?.data;
    setQueueFilter("all");
    setStatsScope("season");
    setCutoff30d(0);
    setQueueSeason(undefined);
    setSeasonSnap(peekSeasonDetails(found.puuid) ?? EMPTY_LOADING_SNAP);
    setEnrichment(cachedEnrichment ?? null);
    setEnrichmentLoading(!cachedEnrichment);
  }, [found.puuid]);

  useEffect(() => {
    const ctrl = new AbortController();
    void loadPlayerSeasonDetails(
      {
        puuid: found.puuid,
        gameName: s.gameName,
        tagLine: s.tagLine,
        platformId: effectivePlatform,
      },
      {
        force: forced,
        signal: ctrl.signal,
        onUpdate: (snap) => setSeasonSnap((prev) => keepWhileLoading(prev, snap)),
      },
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found.puuid, s.gameName, s.tagLine, effectivePlatform, refreshSeq]);

  useEffect(() => {
    if (!forced) return;
    void history.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSeq]);

  // The first page of its history is kept with the profile.
  useEffect(() => {
    if (history.loading || games.length === 0) return;
    const snap = historySnapshot(found.puuid);
    if (snap) void saveProfilePart(extResultKey(effectivePlatform, s.gameName, s.tagLine), "history", snap, snap.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.loading, games, found.puuid]);

  useEffect(() => {
    if (statsScope !== "30d") {
      setCutoff30d(0);
      return;
    }
    const cutoff = Date.now() - THIRTY_DAYS_MS;
    setCutoff30d(cutoff);
    if (!history.loading) {
      void history.ensureLoadedUntil(cutoff);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsScope, history.loading, found.puuid]);

  useEffect(() => {
    const puuid = found.puuid;
    const cached = freshEnrichment(puuid);
    if (cached && !forced) {
      setEnrichment(cached);
      setEnrichmentLoading(false);
      return;
    }
    let alive = true;
    // An older one stays on screen while the new one loads.
    setEnrichmentLoading(!enrichmentCache.has(puuid));
    void fetchProfileEnrichment(s.gameName, s.tagLine, effectivePlatform, puuid, forced)
      .then((res) => {
        if (!alive) return;
        enrichmentCache.set(puuid, { at: Date.now(), data: res });
        void saveProfilePart(extResultKey(effectivePlatform, s.gameName, s.tagLine), "enrichment", res);
        setEnrichment(res);
      })
      .catch(() => {
        /* non-blocking enrichment */
      })
      .finally(() => {
        if (alive) setEnrichmentLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found.puuid, s.gameName, s.tagLine, effectivePlatform, refreshSeq]);

  const summarySeq = useRef(refreshSeq);
  useEffect(() => {
    const refreshed = summarySeq.current !== refreshSeq;
    summarySeq.current = refreshSeq;
    if (refreshed) forgetQueueSummaries(seasonPuuid);
    const gt = mapFilterToOpggGameType(queueFilter);
    if (queueFilter === "all") {
      setQueueSeasonLoading(false);
      return;
    }
    if (gt === null) {
      setQueueSeason({ filter: queueFilter, data: null });
      setQueueSeasonLoading(false);
      return;
    }
    const key = `${seasonPuuid}:${effectivePlatform}:${gt}`;
    const cached = freshQueueSummary(key);
    if (cached !== undefined) {
      setQueueSeason({ filter: queueFilter, data: cached });
      setQueueSeasonLoading(false);
      return;
    }
    let alive = true;
    const filter = queueFilter;
    // On a refresh what is on screen stays until the new one is there.
    if (!refreshed) setQueueSeasonLoading(true);
    void fetchExternalSeasonSummary(seasonPuuid, effectivePlatform, gt, true)
      .then((res) => {
        if (refreshed && !res) return;
        queueSummaryCache.set(key, { at: Date.now(), data: res });
        if (alive) setQueueSeason({ filter, data: res });
      })
      .finally(() => {
        if (alive) setQueueSeasonLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [queueFilter, seasonPuuid, effectivePlatform, refreshSeq]);

  // A summary is only used under the queue it was fetched for, so another queue's numbers never
  // show for a moment while this one loads.
  const queueSeasonReady = queueSeason?.filter === queueFilter;
  const activeSeason = queueFilter === "all" ? enrichment?.seasonSummary : queueSeasonReady ? queueSeason!.data : undefined;
  const activeSeasonLoading = queueFilter === "all" ? enrichmentLoading : !queueSeasonReady || queueSeasonLoading;
  const mergedSolo = mergeRankedQueue(solo, enrichment?.soloQueue);
  const mergedFlex = mergeRankedQueue(flex, enrichment?.flexQueue);
  const activeSinceMs = statsScope === "30d" && cutoff30d > 0 ? cutoff30d : undefined;
  // A record in the mode overview: load the history back to that match if needed, then open it.
  const [matchFocus, setMatchFocus] = useState<MatchFocusRequest | null>(null);
  const openMatch = (g: MatchGame) => {
    setMatchFocus((cur) => ({ gameId: g.gameId, seq: (cur?.seq ?? 0) + 1, game: g }));
    if (!findSameMatch(games, g) && g.gameCreation > 0) void history.ensureLoadedUntil(loadUntilFor(g));
  };
  const seasonIdentity = useMemo(
    () => ({
      puuid: found.puuid,
      opggPuuid: seasonSnap.opggPuuid ?? enrichment?.opggPuuid,
      gameName: s.gameName,
      tagLine: s.tagLine,
      platformId: effectivePlatform,
    }),
    [found.puuid, seasonSnap.opggPuuid, enrichment?.opggPuuid, s.gameName, s.tagLine, effectivePlatform],
  );
  const seasonGames = useMemo(
    () =>
      seasonSnap.details
        .map((d) => matchDetailToSummary(d, seasonIdentity))
        .filter((x): x is MatchGame => x !== null),
    [seasonSnap.details, seasonIdentity],
  );
  const wantsAll = statsScope === "all";
  const allSnap = useAllHistory(seasonIdentity, wantsAll, refreshSeq, forced);
  const allBusy = wantsAll && allSnap.loading;
  const allGames = useMemo(
    () => allSnap.details.map((d) => matchDetailToSummary(d, seasonIdentity)).filter((x): x is MatchGame => x !== null),
    [allSnap.details, seasonIdentity],
  );
  // The full history counts what has arrived so far; until its first page, the season stands in.
  const scopeSnap = wantsAll && allSnap.details.length > 0 ? allSnap : seasonSnap;
  const analyticsGames = useMemo(
    () => (wantsAll && allGames.length > 0 ? allGames : seasonGames.length > 0 ? seasonGames : games),
    [wantsAll, games, seasonGames, allGames],
  );
  const effectiveSources = useStableList(
    useMemo<ServiceSource[]>(() => {
      const set = new Set<ServiceSource>(history.sources);
      if (enrichment?.opggPuuid || seasonSnap.sources.includes("opgg")) set.add("opgg");
      if (seasonSnap.sources.includes("ugg")) set.add("ugg");
      return (["client", "opgg", "ugg"] as const).filter((src) => set.has(src));
    }, [history.sources, enrichment?.opggPuuid, seasonSnap.sources]),
  );
  const onHistoryRefresh = useStableCallback(() => void history.refetch());
  const onHistoryLoadMore = useStableCallback((req: LoadMoreRequest) => void history.loadMore(req));
  const onHistoryCancel = useStableCallback(() => history.cancelLoadMore());
  const teammateGames = useMemo(
    () =>
      games.filter((g) => {
        if (activeSinceMs && g.gameCreation > 0 && g.gameCreation < activeSinceMs) return false;
        if (queueFilter !== "all" && !matchesQueueFilter(g, queueFilter)) return false;
        return true;
      }),
    [games, queueFilter, activeSinceMs],
  );
  const teammatePreloaded = useMemo(() => {
    if (scopeSnap.details.length === 0) return undefined;
    return scopeSnap.details.filter((d) => {
      if (activeSinceMs && d.gameCreation > 0 && d.gameCreation < activeSinceMs) return false;
      if (queueFilter !== "all" && !matchesQueueFilter(d, queueFilter)) return false;
      return true;
    });
  }, [scopeSnap.details, activeSinceMs, queueFilter]);
  const teammateScopeNote = useMemo(() => {
    const label =
      statsScope === "season" ? t("Full season") : statsScope === "30d" ? t("Last 30 days") : t("All available history");
    const cnt = teammatePreloaded !== undefined ? teammatePreloaded.length : Math.min(200, teammateGames.length);
    return `${queueFilterLabel(queueFilter)} · ${label} · ${t("{n} games", { n: cnt })}`;
  }, [statsScope, teammatePreloaded, teammateGames.length, queueFilter]);

  return (
    <WhileShown>
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* When the rank cards beside it are taller, the identity takes the free height (centered)
            and the last-10 / role / champions row stays on the card's bottom edge: no empty band under it. */}
        <div className="lol-panel-gold relative flex min-h-[144px] flex-col overflow-hidden px-6 py-5 md:col-span-2 xl:col-span-1">
          {found.backgroundSkinId > 0 && (
            <>
              <GameImage src={skinSplashUrl(found.backgroundSkinId)} alt="" className="absolute inset-0 h-full w-full object-cover object-[center_25%]" />
              <div className="absolute inset-0 bg-gradient-to-r from-hex-black via-hex-black/75 to-hex-black/20" />
            </>
          )}
          <div className="relative flex flex-1 items-center gap-6">
          {/* Fixed box the size of the ranked wings: the icon doesn't move when the rank arrives. */}
          <div className="relative flex h-[112px] w-[171px] shrink-0 items-center justify-center">
            <SummonerIcon id={s.profileIconId} size={76} level={s.summonerLevel} tier={bestTier(mergedSolo?.tier, mergedFlex?.tier)} />
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-[24px] font-bold text-gold-1">{s.gameName}</h2>
              <span className="text-grey-muted">#{s.tagLine}</span>
              <FavoriteStarButton
                riotId={`${s.gameName}#${s.tagLine}`}
                puuid={found.puuid}
                platformId={platformId || fallbackRegion}
                profileIconId={s.profileIconId}
              />
              <PastNamesButton
                currentGameName={s.gameName}
                currentTagLine={s.tagLine}
                puuid={found.puuid}
                altPuuid={enrichment?.opggPuuid}
                platformId={effectivePlatform}
                externalNames={enrichment?.previousNames}
                games={games}
              />
            </div>
            <div className="mt-1 flex min-h-[24px] flex-wrap items-center gap-2">
              {region && <span className="lol-chip">{region.region}</span>}
              {s.privacy === "PRIVATE" && <span className="lol-chip border-loss/50 text-loss">{t("Private profile")}</span>}
              {iconNames?.get(s.profileIconId) && (
                <span className="lol-chip max-w-full normal-case tracking-normal" title={`${t("Profile icon")}: ${iconNames.get(s.profileIconId)}`}>
                  <span className="truncate">{iconNames.get(s.profileIconId)}</span>
                </span>
              )}
              {found.backgroundSkinId > 0 && skinNames?.get(found.backgroundSkinId) && (
                <span className="lol-chip max-w-full normal-case tracking-normal" title={`${t("Profile background")}: ${skinNames.get(found.backgroundSkinId)}`}>
                  <span className="truncate">{skinNames.get(found.backgroundSkinId)}</span>
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <ProfileLinks region={region?.region} platformId={platformId} gameName={s.gameName} tagLine={s.tagLine} only={["log"]} />
              <ProfileTools
                player={{ puuid: found.puuid, gameName: s.gameName, tagLine: s.tagLine, platformId: effectivePlatform, icon: s.profileIconId, level: s.summonerLevel, solo: mergedSolo }}
                games={seasonGames.length > 0 ? seasonGames : games}
                loading={seasonSnapLive.loading}
                find={(name, tag, puuid) => findToolPlayer(name, tag, effectivePlatform, fallbackRegion, puuid)}
              />
            </div>
          </div>
          </div>
          <ProfileSnapshot recent={games} season={analyticsGames} />
        </div>
        <div className="grid grid-cols-1 gap-3 md:col-span-2 md:grid-cols-2 xl:col-span-1 xl:grid-cols-1 xl:grid-rows-2">
          <RankedQueueCard
            compact
            title={t("Solo / Duo")}
            region={effectivePlatform}
            soloQueue
            queue={mergedSolo}
            peak={enrichment?.currentSeasonHigh}
            selected={queueFilter === "solo"}
            onClick={() => setQueueFilter((f) => (f === "solo" ? "all" : "solo"))}
          />
          <RankedQueueCard
            compact
            title={t("Flex 5v5")}
            queue={mergedFlex}
            peak={enrichment?.flexSeasonHigh}
            selected={queueFilter === "flex"}
            onClick={() => setQueueFilter((f) => (f === "flex" ? "all" : "flex"))}
          />
        </div>
      </div>
      <PlayerAnalyticsDashboard
        games={analyticsGames}
        currentRank={mergedSolo}
        flexRank={mergedFlex}
        currentSeasonHigh={enrichment?.currentSeasonHigh}
        flexSeasonHigh={enrichment?.flexSeasonHigh}
        previousSeasons={enrichment?.previousSeasons}
        flexPreviousSeasons={enrichment?.flexPreviousSeasons}
        lpHistory={enrichment?.lpHistory}
        flexLpHistory={enrichment?.flexLpHistory}
        lpTimeline={lpTimeline}
        averageEnemyTier={enrichment?.averageEnemyTier}
        seasonSummary={activeSeason}
        queueFilter={queueFilter}
        onQueueFilterChange={setQueueFilter}
        statsScope={statsScope}
        onStatsScopeChange={setStatsScope}
        loading30d={statsScope === "30d" && (history.loadingMore || seasonBusy)}
        loadingSeason={seasonBusy}
        loadingAll={allBusy}
        refreshing={!!seasonSnap.fromDisk}
        hasSeasonGames={seasonGames.length > 0}
        connected
        loading={history.loading && games.length === 0}
        loadingSummary={activeSeasonLoading}
        loadingEnrichment={enrichmentLoading}
        loadingTimeline={lpTimelineState.loading}
        onOpenMatch={openMatch}
        openingMatchId={matchFocus?.game && history.loadingMore && !findSameMatch(games, matchFocus.game) ? matchFocus.gameId : null}
      />
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        <MatchList
          focusRequest={matchFocus}
          games={games}
          loading={history.loading}
          loadingMore={history.loadingMore}
          hasMore={history.hasMore}
          error={history.error}
          onRefresh={onHistoryRefresh}
          onLoadMore={onHistoryLoadMore}
          onCancelLoadMore={onHistoryCancel}
          loadProgress={history.loadProgress}
          focusPuuid={found.puuid}
          source={history.source}
          sources={effectiveSources}
          queueFilter={queueFilter}
          sinceMs={activeSinceMs}
          lpTimeline={lpTimeline}
        />
        <FrequentTeammates
          games={teammateGames}
          preloadedDetails={teammatePreloaded}
          loadingExternal={statsScope === "all" ? allBusy : seasonBusy}
          scopeNote={teammateScopeNote}
          focusPuuid={found.puuid}
          altPuuid={seasonSnap.opggPuuid ?? enrichment?.opggPuuid}
          gameName={s.gameName}
          tagLine={s.tagLine}
          platform={platformId || fallbackRegion}
          onSelect={onSelectPlayer}
        />
      </div>
    </div>
    </WhileShown>
  );
}

/**
 * League closed: render the full League-of-Graphs-style profile & match history
 * powered by OP.GG Public MCP + U.GG GraphQL (no Cloudflare or API keys).
 */
function ExternalPlayerResult({
  gameName,
  tagLine,
  puuidHint,
  platform,
  refreshSeq = 0,
  onSelectPlayer,
  onProfileLoaded,
  onSearchOtherServers,
}: {
  gameName: string;
  tagLine: string;
  puuidHint?: string;
  platform: string;
  refreshSeq?: number;
  onSelectPlayer: (riotId: string, puuid?: string) => void;
  onProfileLoaded?: (searchedId: string, prof: ExternalProfile) => void;
  onSearchOtherServers?: (name: string) => void;
}) {
  const iconNames = useIconNames();
  const forced = useForcedRefresh(refreshSeq);
  const lpTimelineState = useLpTimeline(gameName, tagLine, platform, refreshSeq, forced);
  const lpTimeline = lpTimelineState.timeline;
  const cacheKey = extResultKey(platform, gameName, tagLine);
  const initialCache = extResultCache.get(cacheKey);

  const [profile, setProfile] = useState<ExternalProfile | null>(() => (initialCache ? initialCache.profile : null));
  const [games, setGames] = useState<MatchGame[]>(() => (initialCache ? initialCache.games : []));
  const [extSources, setExtSources] = useState<ServiceSource[]>(() => (initialCache ? initialCache.extSources : ["opgg", "ugg"]));
  const [seasonSummary, setSeasonSummary] = useState<SeasonSummary | null>(() => (initialCache ? initialCache.seasonSummary : null));
  const [summaryFor, setSummaryFor] = useState<QueueFilterId>("all");
  const setAllSummary = (s: SeasonSummary | null) => {
    setSeasonSummary(s);
    setSummaryFor("all");
  };
  const [queueFilter, setQueueFilter] = useState<QueueFilterId>("all");
  const [statsScope, setStatsScope] = useState<StatsScope>("season");
  const [cutoff30d, setCutoff30d] = useState<number>(0);
  const [loading30d, setLoading30d] = useState(false);
  const [avgTier, setAvgTier] = useState<AverageTierInfo | undefined>(() => (initialCache ? initialCache.avgTier : undefined));
  const [hasMore, setHasMore] = useState(() => (initialCache ? initialCache.hasMore : false));
  const [nextPage, setNextPage] = useState(() => (initialCache ? initialCache.nextPage : 2));
  const [opggCursor, setOpggCursor] = useState<string | undefined>(() => (initialCache ? initialCache.opggCursor : undefined));
  const gamesRef = useRef<MatchGame[]>([]);
  gamesRef.current = games;
  const paginationRef = useRef({ hasMore: false, nextPage: 2, opggCursor: undefined as string | undefined });
  paginationRef.current = { hasMore, nextPage, opggCursor };
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadProgress, setLoadProgress] = useState<LoadMoreProgress | null>(null);
  const loadRunRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<"network" | "not_found" | "other" | null>(null);
  const [seasonSnapLive, setSeasonSnap] = useState<SeasonDetailsSnapshot>(
    () => initialCache ? (peekSeasonDetails(initialCache.profile.puuid) ?? EMPTY_LOADING_SNAP) : { details: [], sources: [], loading: false, scannedCount: 0 },
  );
  const seasonSnap = useDeferredValue(seasonSnapLive);
  // Saved matches on screen while newer ones load: the page works as usual, no loading overlays.
  const seasonBusy = seasonSnap.loading && !seasonSnap.fromDisk;
  const snapOwnerRef = useRef<string | null>(initialCache ? initialCache.profile.puuid : null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const storeResult = (result: CachedExtResult) => {
    extResultCache.set(cacheKey, result);
    void saveProfilePart(cacheKey, "ext", result, result.at);
  };

  const mergeSourcesWithProfile = (prof: ExternalProfile, matchSources?: ("opgg" | "ugg")[]): ServiceSource[] => {
    const set = new Set<ServiceSource>(matchSources ?? []);
    if (prof.source === "opgg" || prof.source === "combined") set.add("opgg");
    if (prof.source === "ugg" || prof.source === "combined") set.add("ugg");
    const out = (["opgg", "ugg"] as const).filter((s) => set.has(s));
    return out.length ? [...out] : ["opgg", "ugg"];
  };

  useEffect(() => {
    let alive = true;
    const searchedId = `${gameName}#${tagLine}`;
    const existing = !forced ? extResultCache.get(cacheKey) : undefined;
    if (existing && Date.now() - existing.at < EXT_RESULT_CACHE_TTL_MS) {
      setProfile(existing.profile);
      setGames(existing.games);
      setExtSources(existing.extSources);
      setAllSummary(existing.seasonSummary);
      setHasMore(existing.hasMore);
      setNextPage(existing.nextPage);
      setOpggCursor(existing.opggCursor);
      setAvgTier(existing.avgTier);
      setError(null);
      setErrorKind(null);
      setLoading(false);
      return;
    }

    // What is on screen of this same player stays while it reloads, on a refresh too.
    if (!existing && !forced) {
      setProfile(null);
      setGames([]);
      setAllSummary(null);
      setAvgTier(undefined);
      setHasMore(false);
      setOpggCursor(undefined);
    }
    setQueueFilter("all");
    setStatsScope("season");
    setCutoff30d(0);
    setLoading30d(false);
    setSyncing(false);
    setError(null);
    setErrorKind(null);
    setLoading(true);
    void (async () => {
      try {
        const prof = await fetchExternalProfile(gameName, tagLine, platform, puuidHint);
        if (!alive) return;
        setProfile(prof);
        if (forced) forgetQueueSummaries(prof.puuid);
        recordSeenPlayers([
          {
            id: `${prof.gameName}#${prof.tagLine}`,
            puuid: prof.puuid,
            region: PLATFORM_REGION[platform] ?? prof.region,
            profileIconId: prof.profileIconId,
            level: prof.summonerLevel || undefined,
          },
        ]);
        onProfileLoaded?.(searchedId, prof);
        const [page, season] = await Promise.all([
          fetchExternalMatchesFirstPage(prof),
          fetchExternalSeasonSummary(prof.puuid, platform, undefined, forced),
        ]);
        if (!alive) return;
        const mergedGames = mergeArchivedGames(prof.puuid, page.games);
        const resolvedSources = mergeSourcesWithProfile(prof, page.sources);
        setGames(mergedGames);
        setExtSources(resolvedSources);
        setAllSummary(season);
        setHasMore(page.hasMore);
        setNextPage(page.nextPage);
        setOpggCursor(page.opggNextCursor);
        setAvgTier(page.averageEnemyTier);
        setLoading(false);
        keepProfile(cacheKey, prof.puuid);
        storeResult({
          at: Date.now(),
          profile: prof,
          games: mergedGames,
          nextPage: page.nextPage,
          hasMore: page.hasMore,
          opggCursor: page.opggNextCursor,
          extSources: resolvedSources,
          seasonSummary: season,
          avgTier: page.averageEnemyTier,
        });

        // Silent League-of-Graphs-style background sync when cached profile is stale.
        if (needsAutoSync(prof) || forced) {
          setSyncing(true);
          const fresh = await autoSyncExternalProfile(prof);
          if (!alive) return;
          if (fresh) {
            const freshSeason = await fetchExternalSeasonSummary(fresh.profile.puuid, platform, undefined, true).catch(() => null);
            if (!alive) return;
            const freshGames = mergeArchivedGames(fresh.profile.puuid, fresh.matches.games);
            const freshSources = mergeSourcesWithProfile(fresh.profile, fresh.matches.sources);
            setProfile(fresh.profile);
            setGames(freshGames);
            setExtSources(freshSources);
            if (freshSeason) setAllSummary(freshSeason);
            setHasMore(fresh.matches.hasMore);
            setNextPage(fresh.matches.nextPage);
            setOpggCursor(fresh.matches.opggNextCursor);
            setAvgTier(fresh.matches.averageEnemyTier);
            recordSeenPlayers([
              {
                id: `${fresh.profile.gameName}#${fresh.profile.tagLine}`,
                puuid: fresh.profile.puuid,
                region: PLATFORM_REGION[platform] ?? fresh.profile.region,
                profileIconId: fresh.profile.profileIconId,
                level: fresh.profile.summonerLevel || undefined,
              },
            ]);
            onProfileLoaded?.(searchedId, fresh.profile);
            storeResult({
              at: Date.now(),
              profile: fresh.profile,
              games: freshGames,
              nextPage: fresh.matches.nextPage,
              hasMore: fresh.matches.hasMore,
              opggCursor: fresh.matches.opggNextCursor,
              extSources: freshSources,
              seasonSummary: freshSeason ?? season,
              avgTier: fresh.matches.averageEnemyTier,
            });
          }
          setSyncing(false);
        }
      } catch (e) {
        if (alive) {
          const msg = errorMessage(e);
          if (msg === "NETWORK_ERROR") {
            setErrorKind("network");
            setError(t("Could not reach profile servers. Check your internet connection and try again."));
          } else if (msg === "PLAYER_NOT_FOUND" || /not found/i.test(msg)) {
            setErrorKind("not_found");
            setError(
              t("Player {id} was not found on {region}. They may have changed their Riot ID.", {
                id: searchedId,
                region: PLATFORM_REGION[platform] ?? platform,
              }),
            );
          } else {
            setErrorKind("other");
            setError(msg);
          }
          setLoading(false);
          setSyncing(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [gameName, tagLine, puuidHint, platform, refreshSeq, cacheKey]);

  useEffect(() => {
    if (!profile?.puuid) return;
    if (queueFilter === "all") {
      // The all-queues summary arrives with the profile itself (and is cached with it).
      const cached = extResultCache.get(cacheKey);
      if (cached && cached.profile.puuid === profile.puuid) {
        setAllSummary(cached.seasonSummary);
        setSummaryLoading(false);
        return;
      }
    }
    const filter = queueFilter;
    const gt = mapFilterToOpggGameType(filter);
    if (gt === null) {
      setAllSummary(null);
      setSummaryFor(filter);
      setSummaryLoading(false);
      return;
    }
    const key = `${profile.puuid}:${platform}:${gt}`;
    const cached = freshQueueSummary(key);
    if (cached !== undefined) {
      setSeasonSummary(cached);
      setSummaryFor(filter);
      setSummaryLoading(false);
      return;
    }
    let alive = true;
    setSummaryLoading(true);
    void fetchExternalSeasonSummary(profile.puuid, platform, gt, true)
      .then((res) => {
        queueSummaryCache.set(key, { at: Date.now(), data: res });
        if (!alive) return;
        setSeasonSummary(res);
        setSummaryFor(filter);
      })
      .finally(() => {
        if (alive) setSummaryLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [queueFilter, profile?.puuid, platform, cacheKey]);
  // Only shown under the queue it belongs to (see the own-region view).
  const summaryReady = summaryFor === queueFilter;

  useEffect(() => {
    if (statsScope !== "30d" || !profile || loading) {
      if (statsScope !== "30d") setCutoff30d(0);
      return;
    }
    const cutoff = Date.now() - THIRTY_DAYS_MS;
    setCutoff30d(cutoff);
    const curGames = gamesRef.current;
    const oldest = curGames.length ? curGames[curGames.length - 1]!.gameCreation : Number.POSITIVE_INFINITY;
    if (oldest < cutoff || !paginationRef.current.hasMore) return;

    let alive = true;
    setLoading30d(true);
    void (async () => {
      try {
        let curPage = paginationRef.current.nextPage;
        let curCursor = paginationRef.current.opggCursor;
        let more = paginationRef.current.hasMore;
        for (let step = 0; step < 25 && more && alive; step++) {
          const page = await fetchExternalMatchesNextPage(profile, curPage, curCursor);
          if (!alive) return;
          curPage = page.nextPage;
          curCursor = page.opggNextCursor;
          more = page.hasMore;
          setNextPage(curPage);
          setOpggCursor(curCursor);
          setHasMore(more);
          if (!page.games.length) break;
          setGames((prev) => {
            const seen = new Set(prev.map((g) => g.gameId));
            const extra = page.games.filter((g) => !seen.has(g.gameId));
            return extra.length ? [...prev, ...extra].sort((a, b) => b.gameCreation - a.gameCreation) : prev;
          });
          if (page.games.some((g) => g.gameCreation > 0 && g.gameCreation < cutoff)) break;
        }
      } catch {
        /* ignore auto-pagination errors */
      } finally {
        if (alive) setLoading30d(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [statsScope, profile, loading]);

  useEffect(() => {
    if (!profile) {
      snapOwnerRef.current = null;
      setSeasonSnap({ details: [], sources: [], loading: false, scannedCount: 0 });
      return;
    }
    if (snapOwnerRef.current !== profile.puuid) {
      snapOwnerRef.current = profile.puuid;
      setSeasonSnap(peekSeasonDetails(profile.puuid) ?? EMPTY_LOADING_SNAP);
    }
    const ctrl = new AbortController();
    void loadPlayerSeasonDetails(
      {
        puuid: profile.puuid,
        opggPuuid: profile.source !== "ugg" ? profile.puuid : undefined,
        gameName: profile.gameName,
        tagLine: profile.tagLine,
        platformId: platform,
      },
      {
        force: forced,
        signal: ctrl.signal,
        onUpdate: (snap) => setSeasonSnap((prev) => keepWhileLoading(prev, snap)),
      },
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.puuid, profile?.gameName, profile?.tagLine, profile?.source, platform, refreshSeq]);

  const activeSinceMs = statsScope === "30d" && cutoff30d > 0 ? cutoff30d : undefined;
  const extIdentity = useMemo(
    () =>
      profile
        ? {
            puuid: profile.puuid,
            opggPuuid: seasonSnap.opggPuuid ?? (profile.source !== "ugg" ? profile.puuid : undefined),
            gameName: profile.gameName,
            tagLine: profile.tagLine,
            platformId: platform,
          }
        : null,
    [profile, seasonSnap.opggPuuid, platform],
  );
  const seasonGames = useMemo(
    () =>
      extIdentity
        ? seasonSnap.details
            .map((d) => matchDetailToSummary(d, extIdentity))
            .filter((x): x is MatchGame => x !== null)
        : [],
    [seasonSnap.details, extIdentity],
  );
  const wantsAll = statsScope === "all";
  const allSnap = useAllHistory(extIdentity, wantsAll, refreshSeq, forced);
  const allBusy = wantsAll && allSnap.loading;
  const allGames = useMemo(
    () =>
      extIdentity
        ? allSnap.details.map((d) => matchDetailToSummary(d, extIdentity)).filter((x): x is MatchGame => x !== null)
        : [],
    [allSnap.details, extIdentity],
  );
  const scopeSnap = wantsAll && allSnap.details.length > 0 ? allSnap : seasonSnap;
  const analyticsGames = useMemo(
    () => (wantsAll && allGames.length > 0 ? allGames : seasonGames.length > 0 ? seasonGames : games),
    [wantsAll, games, seasonGames, allGames],
  );
  // Once the season is in, so the picture doesn't change while games arrive.
  const seasonSettled = !seasonSnap.loading || !!seasonSnap.fromDisk;
  const topChampion = useMemo(() => {
    if (!seasonSettled) return 0;
    const n = new Map<number, number>();
    for (const g of seasonGames) {
      const id = g.participants[0]?.championId;
      if (id) n.set(id, (n.get(id) ?? 0) + 1);
    }
    return [...n].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
  }, [seasonGames, seasonSettled]);
  const resolvedExtSources = useStableList(useMemo<ServiceSource[]>(() => {
    const set = new Set<ServiceSource>(extSources);
    for (const s of seasonSnap.sources) {
      if (s === "opgg" || s === "ugg") set.add(s);
    }
    const out = (["opgg", "ugg"] as const).filter((s) => set.has(s));
    return out.length ? [...out] : extSources;
  }, [extSources, seasonSnap.sources]));
  const teammateGames = useMemo(
    () =>
      games.filter((g) => {
        if (activeSinceMs && g.gameCreation > 0 && g.gameCreation < activeSinceMs) return false;
        if (queueFilter !== "all" && !matchesQueueFilter(g, queueFilter)) return false;
        return true;
      }),
    [games, queueFilter, activeSinceMs],
  );
  const teammatePreloaded = useMemo(() => {
    if (scopeSnap.details.length === 0) return undefined;
    return scopeSnap.details.filter((d) => {
      if (activeSinceMs && d.gameCreation > 0 && d.gameCreation < activeSinceMs) return false;
      if (queueFilter !== "all" && !matchesQueueFilter(d, queueFilter)) return false;
      return true;
    });
  }, [scopeSnap.details, activeSinceMs, queueFilter]);
  const teammateScopeNote = useMemo(() => {
    const label =
      statsScope === "season" ? t("Full season") : statsScope === "30d" ? t("Last 30 days") : t("All available history");
    const cnt = teammatePreloaded !== undefined ? teammatePreloaded.length : Math.min(200, teammateGames.length);
    return `${queueFilterLabel(queueFilter)} · ${label} · ${t("{n} games", { n: cnt })}`;
  }, [statsScope, teammatePreloaded, teammateGames.length, queueFilter]);

  const cancelLoadMore = () => {
    loadRunRef.current++;
    setLoadingMore(false);
    setLoadProgress(null);
  };

  // A record in the mode overview: page back to that match if needed, then open it.
  const [matchFocus, setMatchFocus] = useState<MatchFocusRequest | null>(null);
  const openMatch = (g: MatchGame) => {
    setMatchFocus((cur) => ({ gameId: g.gameId, seq: (cur?.seq ?? 0) + 1, game: g }));
    if (!findSameMatch(games, g)) void handleLoadMore({ want: 1, matches: (x) => !!findSameMatch([x], g) });
  };

  // Stable for the memoized MatchList; they call whatever the latest render defined.
  const latestLoad = useRef<{ load: (r: LoadMoreRequest) => Promise<void>; cancel: () => void } | null>(null);
  const onLoadMoreStable = useCallback((req: LoadMoreRequest) => void latestLoad.current?.load(req), []);
  const onCancelStable = useCallback(() => latestLoad.current?.cancel(), []);
  const handleLoadMore = async (request: LoadMoreRequest) => {
    if (!profile || loadingMore || !hasMore) return;
    const run = ++loadRunRef.current;
    const owner = profile.puuid;
    const isCancelled = () => loadRunRef.current !== run || snapOwnerRef.current !== owner;
    const all = request.want === "all";
    let curPage = nextPage;
    let curCursor = opggCursor;
    setLoadingMore(true);
    setLoadProgress({ added: 0, all });
    try {
      await runLoadMore(
        request,
        async () => {
          const page = await fetchExternalMatchesNextPage(profile, curPage, curCursor);
          if (isCancelled()) return { games: [], done: true };
          curPage = page.nextPage;
          curCursor = page.opggNextCursor;
          setGames((prev) => {
            const seen = new Set(prev.map((g) => g.gameId));
            const extra = page.games.filter((g) => !seen.has(g.gameId));
            return extra.length ? [...prev, ...extra].sort((a, b) => b.gameCreation - a.gameCreation) : prev;
          });
          setHasMore(page.hasMore);
          setNextPage(page.nextPage);
          setOpggCursor(page.opggNextCursor);
          return { games: page.games, done: !page.hasMore || page.games.length === 0 };
        },
        {
          isCancelled,
          existing: () => gamesRef.current,
          onProgress: (added) => {
            if (!isCancelled()) setLoadProgress({ added, all });
          },
        },
      );
    } catch {
      if (!isCancelled()) setHasMore(false);
    } finally {
      if (!isCancelled()) {
        setLoadingMore(false);
        setLoadProgress(null);
      }
    }
  };
  latestLoad.current = { load: handleLoadMore, cancel: cancelLoadMore };

  if (loading && !profile) {
    return (
      <FadeSwitch id="ext-loading">
        <div className="lol-panel flex h-36 items-center justify-center gap-3 text-[13px] text-grey-muted">
          <Spinner size={18} />
          <span>{t("Searching player via OP.GG + U.GG…")}</span>
        </div>
      </FadeSwitch>
    );
  }

  if (error && !profile) {
    return (
      <FadeSwitch id="ext-error">
        <div className="flex flex-col gap-3">
          <InlineError message={error} />
          {errorKind === "not_found" && onSearchOtherServers && (
            <div>
              <button type="button" onClick={() => onSearchOtherServers(gameName)} className="lol-btn-ghost lol-btn-sm">
                <Globe size={13} />
                {t("Search other servers")}
              </button>
            </div>
          )}
        </div>
      </FadeSwitch>
    );
  }

  if (!profile) return null;

  return (
    <WhileShown>
    <FadeSwitch id={`ext-profile:${profile.puuid}`}>
    <div className="flex flex-col gap-5">
      {/* The kept profile stays below: only bringing it up to date failed. */}
      {error && <InlineError message={error} />}
      <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="lol-panel-gold relative flex min-h-[144px] flex-col overflow-hidden px-6 py-5 md:col-span-2 xl:col-span-1">
          {/* Their own background isn't known outside the client: the champion they play most. */}
          {topChampion > 0 && (
            <>
              <GameImage src={skinSplashUrl(topChampion * 1000)} alt="" className="absolute inset-0 h-full w-full object-cover object-[center_25%]" />
              <div className="absolute inset-0 bg-gradient-to-r from-hex-black via-hex-black/75 to-hex-black/20" />
            </>
          )}
          <div className="relative flex flex-1 items-center gap-6">
          <div className="relative flex h-[112px] w-[171px] shrink-0 items-center justify-center">
            <SummonerIcon
              id={profile.profileIconId}
              size={76}
              level={profile.summonerLevel > 0 ? profile.summonerLevel : undefined}
              tier={bestTier(profile.soloQueue?.tier, profile.flexQueue?.tier)}
            />
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-[24px] font-bold text-gold-1">{profile.gameName}</h2>
              <span className="text-grey-muted">#{profile.tagLine}</span>
              <FavoriteStarButton
                riotId={`${profile.gameName}#${profile.tagLine}`}
                puuid={profile.puuid}
                platformId={platform}
                profileIconId={profile.profileIconId}
              />
              <PastNamesButton
                currentGameName={profile.gameName}
                currentTagLine={profile.tagLine}
                puuid={profile.puuid}
                platformId={platform}
                externalNames={profile.previousNames}
                games={games}
              />
            </div>
            <div className="mt-1 flex min-h-[24px] flex-wrap items-center gap-2">
              <span className="lol-chip">{PLATFORM_REGION[platform] ?? profile.region}</span>
              {iconNames?.get(profile.profileIconId) && (
                <span className="lol-chip max-w-full normal-case tracking-normal" title={`${t("Profile icon")}: ${iconNames.get(profile.profileIconId)}`}>
                  <span className="truncate">{iconNames.get(profile.profileIconId)}</span>
                </span>
              )}
              {syncing && (
                <span className="lol-chip gap-1.5 normal-case tracking-normal text-gold-2">
                  <Spinner size={10} />
                  {t("Updating live data…")}
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <ProfileLinks
                region={PLATFORM_REGION[platform] ?? profile.region}
                platformId={platform}
                gameName={profile.gameName}
                tagLine={profile.tagLine}
                only={["log"]}
              />
              <ProfileTools
                player={{ puuid: profile.puuid, gameName: profile.gameName, tagLine: profile.tagLine, platformId: platform, icon: profile.profileIconId, level: profile.summonerLevel, solo: profile.soloQueue }}
                games={seasonGames.length > 0 ? seasonGames : games}
                loading={seasonSnapLive.loading}
                find={(name, tag) => findToolPlayer(name, tag, platform, null)}
              />
            </div>
          </div>
          </div>
          <ProfileSnapshot recent={games} season={analyticsGames} />
        </div>
        <div className="grid grid-cols-1 gap-3 md:col-span-2 md:grid-cols-2 xl:col-span-1 xl:grid-cols-1 xl:grid-rows-2">
          <RankedQueueCard
            compact
            title={t("Solo / Duo")}
            region={platform}
            soloQueue
            queue={profile.soloQueue}
            peak={profile.currentSeasonHigh}
            selected={queueFilter === "solo"}
            onClick={() => setQueueFilter((f) => (f === "solo" ? "all" : "solo"))}
          />
          <RankedQueueCard
            compact
            title={t("Flex 5v5")}
            queue={profile.flexQueue}
            peak={profile.flexSeasonHigh}
            selected={queueFilter === "flex"}
            onClick={() => setQueueFilter((f) => (f === "flex" ? "all" : "flex"))}
          />
        </div>
      </div>

      <PlayerAnalyticsDashboard
        games={analyticsGames}
        currentRank={profile.soloQueue}
        flexRank={profile.flexQueue}
        currentSeasonHigh={profile.currentSeasonHigh}
        flexSeasonHigh={profile.flexSeasonHigh}
        previousSeasons={profile.previousSeasons}
        flexPreviousSeasons={profile.flexPreviousSeasons}
        lpHistory={profile.lpHistory}
        flexLpHistory={profile.flexLpHistory}
        lpTimeline={lpTimeline}
        averageEnemyTier={avgTier}
        seasonSummary={summaryReady ? seasonSummary : undefined}
        queueFilter={queueFilter}
        onQueueFilterChange={setQueueFilter}
        statsScope={statsScope}
        onStatsScopeChange={setStatsScope}
        loading30d={loading30d || (statsScope === "30d" && seasonBusy)}
        loadingSeason={seasonBusy}
        loadingAll={allBusy}
        refreshing={!!seasonSnap.fromDisk}
        hasSeasonGames={seasonGames.length > 0}
        loading={loading && games.length === 0}
        loadingSummary={summaryLoading || !summaryReady}
        loadingTimeline={lpTimelineState.loading}
        onOpenMatch={openMatch}
        openingMatchId={matchFocus?.game && loadingMore && !findSameMatch(games, matchFocus.game) ? matchFocus.gameId : null}
      />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        <MatchList
          games={games}
          loading={loading}
          loadingMore={loadingMore}
          hasMore={hasMore}
          error={error}
          onLoadMore={onLoadMoreStable}
          focusRequest={matchFocus}
          onCancelLoadMore={onCancelStable}
          loadProgress={loadProgress}
          focusPuuid={profile.puuid}
          source="external"
          sources={resolvedExtSources}
          queueFilter={queueFilter}
          sinceMs={activeSinceMs}
          lpTimeline={lpTimeline}
        />
        <FrequentTeammates
          games={teammateGames}
          preloadedDetails={teammatePreloaded}
          loadingExternal={statsScope === "all" ? allBusy : seasonBusy}
          scopeNote={teammateScopeNote}
          focusPuuid={profile.puuid}
          altPuuid={seasonSnap.opggPuuid}
          gameName={profile.gameName}
          tagLine={profile.tagLine}
          platform={platform}
          onSelect={onSelectPlayer}
        />
      </div>
    </div>
    </FadeSwitch>
    </WhileShown>
  );
}

interface TeamMemberCardData {
  riotId: string;
  gameName: string;
  tagLine: string;
  puuid?: string;
  platformId: string;
  profileIconId: number;
  summonerLevel: number;
  solo?: RankedQueue;
  flex?: RankedQueue;
  mainRoleLabelKey?: string;
  mainRoleColor?: string;
  topChamps: ChampRowStat[];
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  totalGames: number;
  loading: boolean;
  error?: string;
}

function CompactQueueBadge({ label, queue }: { label: string; queue?: RankedQueue }) {
  const ranked = isRanked(queue?.tier);
  const wins = queue?.wins ?? 0;
  const losses = queue?.losses ?? 0;
  const total = wins + losses;
  const wr = total > 0 ? Math.round((wins / total) * 100) : null;
  return (
    <div className="flex items-center justify-between gap-2 border border-hex-line/70 bg-hex-black/45 px-2.5 py-1.5 text-[11px]">
      <span className="text-[10px] uppercase tracking-client text-grey-faint">{label}</span>
      {ranked && queue ? (
        <div className="flex items-center gap-1.5 tabular-nums">
          <span className="font-semibold text-gold-1">{formatRank(queue.tier, queue.division)}</span>
          <span className="text-grey-2">{queue.leaguePoints} LP</span>
          {total > 0 && (
            <span className={wr !== null && wr >= 50 ? "text-[#7fe39a]" : "text-loss"}>
              {wins}W {losses}L ({formatPercent(wr ?? 0)})
            </span>
          )}
        </div>
      ) : (
        <span className="text-grey-faint">{t("Unranked")}</span>
      )}
    </div>
  );
}

function TeamOverview({
  riotIds,
  platformId,
  connectedPlatform,
  refreshKey = 0,
  onSelectPlayer,
  onClose,
}: {
  riotIds: string[];
  platformId: string;
  connectedPlatform: string | null;
  refreshKey?: number;
  onSelectPlayer: (riotId: string, puuid?: string, platform?: string) => void;
  onClose: () => void;
}) {
  const champs = useChampions();
  const [localReloadKey, setLocalReloadKey] = useState(0);
  const effReload = refreshKey + localReloadKey;
  const effPlatformInit = canonicalPlatform(platformId);
  const idsKey = riotIds.join("|");
  const cacheKey = `${effPlatformInit}:${idsKey}`;
  const [cards, setCards] = useState<TeamMemberCardData[]>(() => {
    const hit = effReload === 0 ? teamOverviewCache.get(cacheKey) : undefined;
    if (hit && Date.now() - hit.at < EXT_RESULT_CACHE_TTL_MS) return hit.cards;
    return [];
  });

  useEffect(() => {
    let alive = true;
    const effPlatform = canonicalPlatform(platformId);
    const key = `${effPlatform}:${idsKey}`;
    const existing = effReload === 0 ? teamOverviewCache.get(key) : undefined;
    if (existing && Date.now() - existing.at < EXT_RESULT_CACHE_TTL_MS && existing.cards.every((c) => !c.loading)) {
      setCards(existing.cards);
      return;
    }

    const sameServerAsClient = !!connectedPlatform && connectedPlatform === effPlatform;
    const initial: TeamMemberCardData[] = riotIds.slice(0, 5).map((raw) => {
      const parsed = parseRiotId(raw);
      return {
        riotId: raw,
        gameName: parsed?.gameName ?? raw,
        tagLine: parsed?.tagLine ?? "",
        platformId: effPlatform,
        profileIconId: 29,
        summonerLevel: 0,
        topChamps: [],
        avgKills: 0,
        avgDeaths: 0,
        avgAssists: 0,
        totalGames: 0,
        loading: true,
      };
    });
    setCards(initial);

    const updateCard = (idx: number, patch: Partial<TeamMemberCardData>) => {
      if (!alive) return;
      setCards((prev) => {
        const next = prev.map((c, i) => (i === idx ? { ...c, ...patch } : c));
        if (next.every((c) => !c.loading)) {
          teamOverviewCache.set(key, { at: Date.now(), cards: next });
        }
        return next;
      });
    };

    void Promise.allSettled(
      initial.map(async (item, idx) => {
        const parsed = parseRiotId(item.riotId);
        if (!parsed) {
          updateCard(idx, { loading: false, error: t("Could not load player.") });
          return;
        }
        try {
          if (isConnectedNow() && sameServerAsClient) {
            const res = await lookup(parsed.gameName, parsed.tagLine, undefined, effPlatform).catch(() => null);
            if (!alive) return;
            if (res) {
              const s = res.summoner;
              const lcuSolo = res.ranked?.queues.find((q) => q.queueType === "RANKED_SOLO_5x5");
              const lcuFlex = res.ranked?.queues.find((q) => q.queueType === "RANKED_FLEX_SR");
              const resolvedId = `${s.gameName}#${s.tagLine}`;
              updateCard(idx, {
                riotId: resolvedId,
                gameName: s.gameName,
                tagLine: s.tagLine,
                puuid: res.puuid,
                profileIconId: s.profileIconId || 29,
                summonerLevel: s.summonerLevel || 0,
                solo: lcuSolo,
                flex: lcuFlex,
              });
              const [enrichRes, sgpRes] = await Promise.allSettled([
                fetchProfileEnrichment(s.gameName, s.tagLine, effPlatform, res.puuid, effReload > 0),
                fetchSgpPage(res.puuid, 0, 20),
              ]);
              if (!alive) return;
              const enrich = enrichRes.status === "fulfilled" ? enrichRes.value : null;
              const games = sgpRes.status === "fulfilled" ? sgpRes.value.games : [];
              const summary = computePlayerSummary(games);
              const seasonChamps = enrich?.seasonSummary?.champions ?? [];
              const topChamps = (seasonChamps.length ? seasonChamps : summary.champions).slice(0, 3);
              const totalGames = enrich?.seasonSummary?.totalGames || summary.totalGames;
              updateCard(idx, {
                solo: mergeRankedQueue(lcuSolo, enrich?.soloQueue),
                flex: mergeRankedQueue(lcuFlex, enrich?.flexQueue),
                mainRoleLabelKey: summary.mainRole?.labelKey,
                mainRoleColor: summary.mainRole?.color,
                topChamps,
                avgKills: enrich?.seasonSummary?.avgKills ?? summary.avgKills,
                avgDeaths: enrich?.seasonSummary?.avgDeaths ?? summary.avgDeaths,
                avgAssists: enrich?.seasonSummary?.avgAssists ?? summary.avgAssists,
                totalGames,
                loading: false,
              });
              return;
            }
          }

          const prof = await fetchExternalProfile(parsed.gameName, parsed.tagLine, effPlatform);
          if (!alive) return;
          const resolvedId = `${prof.gameName}#${prof.tagLine}`;
          updateCard(idx, {
            riotId: resolvedId,
            gameName: prof.gameName,
            tagLine: prof.tagLine,
            puuid: prof.puuid,
            platformId: prof.platformId,
            profileIconId: prof.profileIconId || 29,
            summonerLevel: prof.summonerLevel || 0,
            solo: prof.soloQueue,
            flex: prof.flexQueue,
          });
          const [pageRes, seasonRes] = await Promise.allSettled([
            fetchExternalMatchesFirstPage(prof),
            fetchExternalSeasonSummary(prof.puuid, effPlatform, undefined, effReload > 0),
          ]);
          if (!alive) return;
          const games = pageRes.status === "fulfilled" ? pageRes.value.games : [];
          const season = seasonRes.status === "fulfilled" ? seasonRes.value : null;
          const summary = computePlayerSummary(games);
          const topChamps = (season?.champions.length ? season.champions : summary.champions).slice(0, 3);
          const totalGames = season?.totalGames || summary.totalGames;
          updateCard(idx, {
            mainRoleLabelKey: summary.mainRole?.labelKey,
            mainRoleColor: summary.mainRole?.color,
            topChamps,
            avgKills: season?.avgKills ?? summary.avgKills,
            avgDeaths: season?.avgDeaths ?? summary.avgDeaths,
            avgAssists: season?.avgAssists ?? summary.avgAssists,
            totalGames,
            loading: false,
          });
        } catch {
          updateCard(idx, { loading: false, error: t("Could not load player.") });
        }
      }),
    );

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, platformId, connectedPlatform, effReload]);

  return (
    <WhileShown>
    <Panel
      title={t("Team overview")}
      actions={
        <div className="flex items-center gap-2">
          <span className="lol-chip">{PLATFORM_REGION[canonicalPlatform(platformId)] ?? platformId}</span>
          <button
            type="button"
            onClick={() => {
              teamOverviewCache.delete(cacheKey);
              setLocalReloadKey((k) => k + 1);
            }}
            className="lol-btn-ghost lol-btn-sm"
            title={t("Refresh")}
          >
            <RefreshCw size={12} />
            {t("Refresh")}
          </button>
          <button type="button" onClick={onClose} className="lol-btn-ghost lol-btn-sm">
            <X size={13} />
            {t("Close")}
          </button>
        </div>
      }
      bodyClassName="p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => {
          const kdaRatio =
            card.avgDeaths > 0
              ? decimal((card.avgKills + card.avgAssists) / card.avgDeaths, 2)
              : decimal(card.avgKills + card.avgAssists, 1);
          return (
            <button
              key={`${card.platformId}:${card.riotId}`}
              type="button"
              onClick={() => onSelectPlayer(card.riotId, card.puuid, card.platformId)}
              className="lol-card flex flex-col gap-3 p-3.5 text-left transition-colors hover:border-gold-3"
            >
              <div className="flex items-center gap-2.5">
                <SummonerIcon
                  id={card.profileIconId}
                  size={40}
                  level={card.summonerLevel > 0 ? card.summonerLevel : undefined}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-gold-1">
                    {card.gameName}
                    {card.tagLine && <span className="font-normal text-grey-faint"> #{card.tagLine}</span>}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-grey-2">
                    {card.loading ? (
                      <span className="inline-flex items-center gap-1 text-grey-faint">
                        <Spinner size={10} />
                        {t("Loading…")}
                      </span>
                    ) : card.mainRoleLabelKey ? (
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 shrink-0" style={{ backgroundColor: card.mainRoleColor || "rgb(var(--gold-2))" }} />
                        <span>{t(card.mainRoleLabelKey)}</span>
                      </span>
                    ) : (
                      <span className="text-grey-faint">{t("Open profile")}</span>
                    )}
                  </div>
                </div>
              </div>

              {card.error ? (
                <div className="border border-loss/40 bg-loss/10 px-2.5 py-2 text-[11px] text-loss">{card.error}</div>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <CompactQueueBadge label={t("Solo / Duo")} queue={card.solo} />
                    <CompactQueueBadge label={t("Flex 5v5")} queue={card.flex} />
                  </div>

                  {card.totalGames > 0 && (
                    <div className="flex items-center justify-between border-t border-hex-line/70 pt-2 text-[11px] tabular-nums">
                      <span className="text-[10px] uppercase tracking-client text-grey-faint">{t("Average KDA")}</span>
                      <span>
                        <span className="text-[#7fe39a]">{decimal(card.avgKills, 1)}</span>
                        {" / "}
                        <span className="text-loss">{decimal(card.avgDeaths, 1)}</span>
                        {" / "}
                        <span className="text-gold-2">{decimal(card.avgAssists, 1)}</span>
                        <span className="ml-1.5 text-grey-faint">({kdaRatio})</span>
                      </span>
                    </div>
                  )}

                  {card.topChamps.length > 0 && (
                    <div className="flex flex-col gap-1.5 border-t border-hex-line/70 pt-2">
                      <div className="text-[10px] uppercase tracking-client text-grey-faint">{t("Top champions")}</div>
                      {card.topChamps.map((c) => {
                        const wr = Math.round(c.winRate);
                        const name = champs?.get(c.championId)?.name ?? `#${c.championId}`;
                        return (
                          <div key={c.championId} className="flex items-center gap-2 text-[11px] tabular-nums">
                            <ChampionIcon id={c.championId} size={22} />
                            <span className="min-w-0 flex-1 truncate text-gold-1">{name}</span>
                            <span className="text-grey-faint">{c.games}G</span>
                            <span className={`font-semibold ${wr >= 50 ? "text-[#7fe39a]" : "text-loss"}`}>
                              {formatPercent(wr)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </Panel>
    </WhileShown>
  );
}

function Lookup({
  externalPick,
  onExternalPickHandled,
  matchPick,
  onMatchPickHandled,
  onSearchOtherServers,
}: {
  externalPick?: { riotId: string; puuid?: string; platformId?: string } | null;
  onExternalPickHandled?: () => void;
  matchPick?: { gameId: number; seq: number } | null;
  onMatchPickHandled?: () => void;
  onSearchOtherServers?: (name: string) => void;
}) {
  const connected = useIsConnected();
  const prevConnectedRef = useRef(connected);
  const reduceMotion = useReduceMotion();
  // Asked again the moment the client has it: right after a sign-in it answers with errors for a while.
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { items: recent, meta, add, update, remove, rename, clear, platform: offlinePlatform, setPlatform } = useRecent();
  const favorites = useFavorites((s) => s.items);
  const removeFavorite = useFavorites((s) => s.remove);
  const clearFavorites = useFavorites((s) => s.clear);
  const syncFavoriteIdentity = useFavorites((s) => s.syncIdentity);
  const seenPlayers = useSeenPlayers((s) => s.players);
  const {
    input,
    found,
    offline,
    teamOverview,
    teamHidden,
    candidates,
    activeMatchId,
    error,
    notFoundName,
    own,
    opening,
    playerRefreshSeq,
    set: setLookupSession,
    setOffline,
    setTeamOverview,
  } = useLookupSession();
  const setInput = (v: string) => setLookupSession({ input: v });
  const setFound = (v: Found | null) => setLookupSession({ found: v });
  const setTeamHidden = (v: boolean) => setLookupSession({ teamHidden: v });
  const setCandidates = (v: ExternalSearchHit[] | null) => setLookupSession({ candidates: v });
  const setActiveMatchId = (v: number | null) => setLookupSession({ activeMatchId: v });
  const setError = (v: string | null) => setLookupSession({ error: v });
  const setNotFoundName = (v: string | null) => setLookupSession({ notFoundName: v });

  const lastMatchIdRef = useRef<number | null>(null);
  if (activeMatchId !== null) lastMatchIdRef.current = activeMatchId;
  const displayMatchId = activeMatchId ?? lastMatchIdRef.current;
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const historyRef = useRef<HTMLDivElement>(null);
  const favoritesRef = useRef<HTMLDivElement>(null);
  const autoLoadedMeRef = useRef(false);
  const pending = useNav((s) => s.lookupRiotId);
  const pendingPuuid = useNav((s) => s.lookupPuuid);
  const pendingMulti = useNav((s) => s.lookupMultiRiotIds);
  const pendingPlatform = useNav((s) => s.lookupPlatformId);
  const focusGameId = useNav((s) => s.focusGameId);
  const connectedPlatform = region?.region ? canonicalPlatform(region.region) : null;

  /** The latest search: an older one's answer that comes later is dropped. */
  const searchRef = useRef(0);
  const keepFound = (f: Found) => {
    const key = extResultKey(region?.region || offlinePlatform, f.summoner.gameName, f.summoner.tagLine);
    keepProfile(key, f.puuid);
    void saveProfilePart(key, "found", f);
  };

  async function refreshCurrent() {
    const nextSeq = useLookupSession.getState().playerRefreshSeq + 1;
    setLookupSession({ playerRefreshSeq: nextSeq });
    if (teamOverview && !teamHidden) {
      teamOverviewCache.delete(`${canonicalPlatform(teamOverview.platformId)}:${teamOverview.riotIds.join("|")}`);
      setTeamOverview((prev) => (prev ? { ...prev, refreshKey: (prev.refreshKey ?? 0) + 1 } : prev));
      return;
    }
    if (offline) {
      setOffline((prev) => (prev ? { ...prev, seq: prev.seq + 1, refreshKey: (prev.refreshKey ?? 0) + 1 } : prev));
      return;
    }
    if (connected && found) {
      const targetId = `${found.summoner.gameName}#${found.summoner.tagLine}`;
      await search(targetId, found.puuid, region?.region || offlinePlatform, { keepTeam: teamHidden });
    }
  }

  async function openMyProfile() {
    if (!isConnectedNow() || !me?.gameName || !me?.tagLine) return;
    setError(null);
    setNotFoundName(null);
    setCandidates(null);
    setActiveMatchId(null);
    setOffline(null);
    setTeamOverview(null);
    setTeamHidden(false);
    setHistoryOpen(false);
    setFavoritesOpen(false);
    setBusy(true);
    const searchNo = ++searchRef.current;
    const mine = `${me.gameName}#${me.tagLine}`;
    setLookupSession({ own: true, input: mine });
    // Another player's profile doesn't stay up under your name.
    if (useLookupSession.getState().found?.puuid !== me.puuid) setLookupSession({ found: null, opening: mine });
    try {
      const kept = await openKeptProfile(extResultKey(region?.region || offlinePlatform, me.gameName, me.tagLine));
      if (searchRef.current !== searchNo) return;
      if (kept && useLookupSession.getState().found?.puuid !== kept.puuid) setFound(kept);
      const res = await lookup(me.gameName, me.tagLine, me.puuid, region?.region || offlinePlatform);
      if (searchRef.current !== searchNo) return;
      if (res) {
        setFound(res);
        keepFound(res);
        setInput(`${res.summoner.gameName}#${res.summoner.tagLine}`);
      }
    } catch (e) {
      if (searchRef.current === searchNo) setError(errorMessage(e));
    } finally {
      if (searchRef.current === searchNo) {
        setBusy(false);
        setLookupSession({ opening: null });
      }
    }
  }

  useEffect(() => {
    const wasConnected = prevConnectedRef.current;
    prevConnectedRef.current = connected;
    if (wasConnected && !connected && found?.summoner.gameName && found?.summoner.tagLine) {
      const { gameName, tagLine } = found.summoner;
      const key = `${gameName}#${tagLine}`.toLowerCase();
      const effPuuid = meta[key]?.puuid ?? findSeenPuuid(`${gameName}#${tagLine}`) ?? found.puuid;
      const effPlatform = meta[key]?.platformId || connectedPlatform || offlinePlatform;
      setFound(null);
      setOffline((prev) => ({ gameName, tagLine, puuid: effPuuid, platform: effPlatform, seq: (prev?.seq ?? 0) + 1, refreshKey: 0 }));
    } else if (!wasConnected && connected && !own && offline?.gameName && offline?.tagLine) {
      // Your own profile waits for who signs in: it may be another account.
      void search(`${offline.gameName}#${offline.tagLine}`, offline.puuid, offline.platform);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  useEffect(() => {
    if (!connected) {
      autoLoadedMeRef.current = false;
      return;
    }
    if (
      (autoLoadedMeRef.current && !(own && found && found.puuid !== me?.puuid)) ||
      !me?.gameName ||
      !me?.tagLine ||
      (found && !(own && found.puuid !== me.puuid)) ||
      (offline && !own) ||
      teamOverview ||
      activeMatchId !== null ||
      busy ||
      error ||
      candidates ||
      pending ||
      pendingMulti?.length ||
      externalPick ||
      matchPick ||
      focusGameId
    ) {
      return;
    }
    autoLoadedMeRef.current = true;
    void openMyProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, me?.puuid, me?.gameName, me?.tagLine]);

  useEffect(() => {
    if (!focusGameId) return;
    if (connected && me?.gameName && me?.tagLine) {
      autoLoadedMeRef.current = true;
      if (found?.puuid === me.puuid && activeMatchId === null && !offline) return;
      void openMyProfile();
      return;
    }
    if (!connected) {
      setActiveMatchId(focusGameId);
      setInput(`#${focusGameId}`);
      useNav.getState().clearFocus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusGameId, connected, me?.puuid, me?.gameName, me?.tagLine]);
  useEffect(() => {
    if (pendingMulti && pendingMulti.length > 0) {
      const ids = pendingMulti.slice(0, 5);
      const plat = pendingPlatform || connectedPlatform || offlinePlatform;
      useNav.getState().clearLookup();
      setError(null);
      setNotFoundName(null);
      setCandidates(null);
      setActiveMatchId(null);
      setFound(null);
      setOffline(null);
      setTeamHidden(false);
      if (ids.length === 1) {
        setTeamOverview(null);
        setInput(ids[0]!);
        void search(ids[0]!, undefined, plat);
      } else {
        setTeamOverview({ riotIds: ids, platformId: canonicalPlatform(plat) });
        setInput(ids.join(", "));
      }
      return;
    }
    if (!pending) return;
    const plat = pendingPlatform || undefined;
    useNav.getState().clearLookup();
    setTeamOverview(null);
    setTeamHidden(false);
    // You: opened as your own profile, so it follows the account when you switch.
    if (connected && me?.gameName && me.tagLine && pendingPuuid === me.puuid) {
      autoLoadedMeRef.current = true;
      void openMyProfile();
      return;
    }
    setInput(pending);
    void search(pending, pendingPuuid || undefined, plat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, pendingPuuid, pendingMulti, pendingPlatform]);

  useEffect(() => {
    if (!externalPick) return;
    if (externalPick.platformId) setPlatform(externalPick.platformId);
    setInput(externalPick.riotId);
    onExternalPickHandled?.();
    void search(externalPick.riotId, externalPick.puuid, externalPick.platformId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPick]);

  useEffect(() => {
    if (!matchPick) return;
    setActiveMatchId(matchPick.gameId);
    setInput(`#${matchPick.gameId}`);
    setError(null);
    setNotFoundName(null);
    setCandidates(null);
    setHistoryOpen(false);
    setFavoritesOpen(false);
    onMatchPickHandled?.();
    document.querySelector("main")?.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchPick]);

  async function search(
    value: string,
    puuidHint?: string,
    platformOverride?: string,
    opts?: { keepTeam?: boolean },
  ) {
    const searchNo = ++searchRef.current;
    const latest = () => searchRef.current === searchNo;
    setBusy(false);
    setLookupSession({ own: false, opening: null });
    const trimmed = value.trim();
    if (!trimmed) {
      setError(t("Enter a Riot ID or player name."));
      setNotFoundName(null);
      return;
    }

    const multiIds = parseMultiRiotIds(trimmed);
    if (multiIds.length >= 2) {
      const plat = canonicalPlatform(platformOverride || connectedPlatform || offlinePlatform);
      setError(null);
      setNotFoundName(null);
      setCandidates(null);
      setActiveMatchId(null);
      setFound(null);
      setOffline(null);
      setHistoryOpen(false);
      setFavoritesOpen(false);
      setTeamHidden(false);
      setTeamOverview({ riotIds: multiIds, platformId: plat });
      return;
    }

    if (opts?.keepTeam) {
      setTeamHidden(true);
    } else {
      setTeamOverview(null);
      setTeamHidden(false);
    }

    const matchId = parseMatchId(trimmed);
    if (matchId !== null) {
      setError(null);
      setNotFoundName(null);
      setCandidates(null);
      setHistoryOpen(false);
      setFavoritesOpen(false);
      setActiveMatchId(matchId);
      document.querySelector("main")?.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
      return;
    }
    const id = parseRiotId(trimmed);
    setError(null);
    setNotFoundName(null);
    setCandidates(null);
    setActiveMatchId(null);
    setHistoryOpen(false);
    setFavoritesOpen(false);
    document.querySelector("main")?.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });

    const activePlatform = canonicalPlatform(platformOverride || offlinePlatform);
    const clientPlatform = region?.region ? canonicalPlatform(region.region) : null;
    const isCrossServer = !!(platformOverride && clientPlatform && activePlatform !== clientPlatform);

    // Tagless search: resolve matching #TAG accounts on this server automatically.
    if (!id) {
      if (trimmed.includes("#")) {
        setError(t("Enter a Riot ID like Name#TAG."));
        return;
      }
      setOffline(null);
      setBusy(true);
      try {
        const searchPlatform = isConnectedNow() ? (clientPlatform || activePlatform) : activePlatform;
        const hits = await searchExternalPlayers(trimmed, searchPlatform);
        if (!latest()) return;
        if (hits.length === 1) {
          const hit = hits[0]!;
          const full = `${hit.gameName}#${hit.tagLine}`;
          setInput(full);
          await search(full, hit.puuid, searchPlatform);
          return;
        }
        if (hits.length > 1) {
          setCandidates(hits);
          recordSeenPlayers(
            hits.map((h) => ({
              id: `${h.gameName}#${h.tagLine}`,
              puuid: h.puuid,
              region: h.region,
              profileIconId: h.profileIconId,
              level: h.level || undefined,
            })),
          );
        } else {
          setNotFoundName(trimmed);
          setError(t("No matches found for {name}. Try including the tag, e.g. Name#TR1.", { name: trimmed }));
        }
      } catch (e) {
        if (latest()) setError(errorMessage(e));
      } finally {
        if (latest()) setBusy(false);
      }
      return;
    }

    const fullInput = `${id.gameName}#${id.tagLine}`;
    const recentMeta = meta[fullInput.toLowerCase()];
    const effectivePuuid =
      (puuidHint && !puuidHint.startsWith("ext:") ? puuidHint : undefined) ??
      recentMeta?.puuid ??
      findSeenPuuid(fullInput);

    // Without League OR targeting a different server than the connected client:
    // route directly to OP.GG + U.GG on that server instead of calling local LCU.
    if (!isConnectedNow() || isCrossServer) {
      await openKeptProfile(extResultKey(activePlatform, id.gameName, id.tagLine));
      if (!latest()) return;
      setFound(null);
      setOffline((prev) => ({ ...id, puuid: effectivePuuid, platform: activePlatform, seq: (prev?.seq ?? 0) + 1, refreshKey: 0 }));
      add(fullInput, {
        puuid: effectivePuuid,
        platformId: activePlatform,
        profileIconId: recentMeta?.profileIconId,
      });
      return;
    }
    setOffline(null);
    setBusy(true);
    // The page turns to the new player at once, not when the client has answered.
    const shown = useLookupSession.getState().found;
    if (shown && `${shown.summoner.gameName}#${shown.summoner.tagLine}`.toLowerCase() !== fullInput.toLowerCase()) setFound(null);
    setLookupSession({ opening: fullInput });
    try {
      const kept = await openKeptProfile(extResultKey(clientPlatform || activePlatform, id.gameName, id.tagLine));
      if (!latest()) return;
      if (kept && useLookupSession.getState().found?.puuid !== kept.puuid) setFound(kept);
      const res = await lookup(id.gameName, id.tagLine, effectivePuuid, clientPlatform || activePlatform);
      // Another player was picked while this one was being asked for.
      if (!latest()) return;
      if (!res) {
        setFound(null);
        setNotFoundName(id.gameName);
        setError(t("No player named {id} in {region}.", { id: fullInput, region: region?.region ?? t("your region") }));
      } else {
        setFound(res);
        keepFound(res);
        const full = `${res.summoner.gameName}#${res.summoner.tagLine}`;
        setInput(full);
        const info: RecentMeta = {
          puuid: res.puuid,
          platformId: clientPlatform || activePlatform,
          profileIconId: res.summoner.profileIconId,
        };
        if (full.toLowerCase() !== fullInput.toLowerCase()) {
          rename(fullInput, full, info);
        } else {
          add(full, info);
        }
        syncFavoriteIdentity(fullInput, full, info);
        recordSeenPlayers([
          {
            id: full,
            puuid: res.puuid,
            region: region?.region,
            profileIconId: res.summoner.profileIconId,
            level: res.summoner.summonerLevel,
          },
        ]);
      }
    } catch (e) {
      if (!latest()) return;
      const msg = errorMessage(e);
      if (/no summoner name for puuid|404|not found/i.test(msg)) {
        // Seamless fallback to external OP.GG + U.GG lookup when local LCU cannot resolve the PUUID.
        setFound(null);
        const fallbackPlatform = platformOverride ? activePlatform : (clientPlatform || activePlatform);
        setOffline((prev) => ({ ...id, puuid: effectivePuuid, platform: fallbackPlatform, seq: (prev?.seq ?? 0) + 1, refreshKey: 0 }));
        add(fullInput, {
          puuid: effectivePuuid,
          platformId: fallbackPlatform,
          profileIconId: recentMeta?.profileIconId,
        });
      } else {
        setError(msg);
      }
    } finally {
      if (latest()) {
        setBusy(false);
        setLookupSession({ opening: null });
      }
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void search(input);
  };

  return (
    <div className="flex flex-col gap-5">
      {!connected && (
        <Notice>
          {t("Client is closed. Your data may not be completely and accurately populated.")}
        </Notice>
      )}
      <Panel bodyClassName="p-4">
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <RiotIdInput
            value={input}
            onChange={setInput}
            onPick={(id, puuid) => void search(id, puuid)}
            recent={recent}
            platform={connected ? undefined : offlinePlatform}
            placeholder={t("Riot ID, name, or Match ID (e.g. Name#TAG or TR1_123456)")}
          />
          {connected ? (
            <div className="lol-input flex w-24 shrink-0 items-center justify-center text-grey-1">{region?.region ?? "—"}</div>
          ) : (
            <Select
              className="w-24 shrink-0"
              value={offlinePlatform}
              onChange={setPlatform}
              aria-label={t("Server")}
              options={Object.entries(PLATFORM_REGION).map(([id, name]) => ({ value: id, label: name }))}
            />
          )}
          <div ref={favoritesRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setFavoritesOpen((o) => !o);
                setHistoryOpen(false);
              }}
              title={t("Favorites")}
              aria-label={t("Favorites")}
              aria-expanded={favoritesOpen}
              className={`lol-btn-ghost flex h-9 shrink-0 items-center justify-center gap-1.5 px-2.5 ${
                favoritesOpen ? "border-gold-3 bg-hex-raised text-gold-1" : ""
              }`}
            >
              <Star size={14} className={favorites.length > 0 ? "fill-gold-2 text-gold-2" : ""} />
              {favorites.length > 0 && (
                <span className="text-[11px] font-semibold tabular-nums">{favorites.length}</span>
              )}
            </button>
            <ToolbarPopover open={favoritesOpen} anchorRef={favoritesRef} onClose={() => setFavoritesOpen(false)}>
              <div className="flex items-center justify-between border-b border-hex-line px-3 py-2">
                <span className="font-display text-[11px] uppercase tracking-client text-gold-2">
                  {t("Favorites")}
                </span>
                {favorites.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearFavorites()}
                    className="text-[11px] text-grey-2 transition-colors hover:text-gold-1"
                  >
                    {t("Clear all")}
                  </button>
                )}
              </div>
              {favorites.length === 0 ? (
                <p className="px-3 py-4 text-center text-[12px] text-grey-faint">{t("No favorites yet.")}</p>
              ) : (
                <div className="max-h-[308px] divide-y divide-hex-line overflow-y-auto">
                  {favorites.map((fav) => {
                    const parsed = parseRiotId(fav.id);
                    const fLow = fav.id.toLowerCase();
                    const seen = seenPlayers.find(
                      (p) =>
                        p.id.toLowerCase() === fLow ||
                        p.aliases?.some((a) => a.toLowerCase() === fLow) ||
                        (!!fav.puuid && !!p.puuid && p.puuid === fav.puuid),
                    );
                    const iconId = fav.profileIconId || seen?.profileIconId || 29;
                    const regionLabel =
                      (fav.platformId ? PLATFORM_REGION[fav.platformId] ?? fav.platformId : undefined) ?? seen?.region;
                    const puuidForPick =
                      fav.puuid ?? (seen?.puuid && !seen.puuid.startsWith("ext:") ? seen.puuid : undefined);
                    return (
                      <div key={fav.id} className="flex min-h-[44px] items-center gap-2 px-3 py-1.5 transition-colors hover:bg-hex-raised">
                        <button
                          type="button"
                          onClick={() => {
                            if (!connected && fav.platformId) setPlatform(fav.platformId);
                            setInput(fav.id);
                            setFavoritesOpen(false);
                            void search(fav.id, puuidForPick, fav.platformId);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <SummonerIcon id={iconId} size={26} />
                          <div className="min-w-0 flex-1 truncate text-[12px]">
                            <span className="font-medium text-gold-1">{parsed?.gameName ?? fav.id}</span>
                            {parsed?.tagLine && <span className="text-grey-faint"> #{parsed.tagLine}</span>}
                          </div>
                          {regionLabel && <span className="lol-chip shrink-0">{regionLabel}</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFavorite(fav.id)}
                          aria-label={t("Remove {name}", { name: fav.id })}
                          className="shrink-0 p-1 text-grey-2 transition-colors hover:text-loss"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </ToolbarPopover>
          </div>
          <div ref={historyRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setHistoryOpen((o) => !o);
                setFavoritesOpen(false);
              }}
              title={t("Recent searches")}
              aria-label={t("Recent searches")}
              aria-expanded={historyOpen}
              className={`lol-btn-ghost flex h-9 shrink-0 items-center justify-center gap-1.5 px-2.5 ${
                historyOpen ? "border-gold-3 bg-hex-raised text-gold-1" : ""
              }`}
            >
              <History size={14} />
              {recent.length > 0 && (
                <span className="text-[11px] font-semibold tabular-nums">{recent.length}</span>
              )}
            </button>
            <ToolbarPopover open={historyOpen} anchorRef={historyRef} onClose={() => setHistoryOpen(false)}>
              <div className="flex items-center justify-between border-b border-hex-line px-3 py-2">
                <span className="font-display text-[11px] uppercase tracking-client text-gold-2">
                  {t("Recent searches")}
                </span>
                {recent.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clear()}
                    className="text-[11px] text-grey-2 transition-colors hover:text-gold-1"
                  >
                    {t("Clear all")}
                  </button>
                )}
              </div>
              {recent.length === 0 ? (
                <p className="px-3 py-4 text-center text-[12px] text-grey-faint">{t("No recent searches yet.")}</p>
              ) : (
                <div className="max-h-[308px] divide-y divide-hex-line overflow-y-auto">
                  {recent.map((r) => {
                    const parsed = parseRiotId(r);
                    const rLow = r.toLowerCase();
                    const m = meta[rLow];
                    const seen = seenPlayers.find(
                      (p) => p.id.toLowerCase() === rLow || p.aliases?.some((a) => a.toLowerCase() === rLow),
                    );
                    const iconId = m?.profileIconId || seen?.profileIconId || 29;
                    const regionLabel =
                      (m?.platformId ? PLATFORM_REGION[m.platformId] ?? m.platformId : undefined) ?? seen?.region;
                    const puuidForPick = m?.puuid ?? (seen?.puuid && !seen.puuid.startsWith("ext:") ? seen.puuid : undefined);
                    return (
                      <div key={r} className="flex min-h-[44px] items-center gap-2 px-3 py-1.5 transition-colors hover:bg-hex-raised">
                        <button
                          type="button"
                          onClick={() => {
                            if (!connected && m?.platformId) setPlatform(m.platformId);
                            setInput(r);
                            setHistoryOpen(false);
                            void search(r, puuidForPick, m?.platformId);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <SummonerIcon id={iconId} size={26} />
                          <div className="min-w-0 flex-1 truncate text-[12px]">
                            <span className="font-medium text-gold-1">{parsed?.gameName ?? r}</span>
                            {parsed?.tagLine && <span className="text-grey-faint"> #{parsed.tagLine}</span>}
                          </div>
                          {regionLabel && <span className="lol-chip shrink-0">{regionLabel}</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(r)}
                          aria-label={t("Remove {name}", { name: r })}
                          className="shrink-0 p-1 text-grey-2 transition-colors hover:text-loss"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </ToolbarPopover>
          </div>
          {connected && me?.gameName && me?.tagLine && (found?.puuid !== me.puuid || activeMatchId !== null || offline !== null) && (
            <button
              type="button"
              onClick={() => void openMyProfile()}
              title={t("My profile")}
              className="lol-btn-ghost flex h-9 shrink-0 items-center justify-center gap-1.5 px-2.5 text-[12px]"
            >
              <UserRound size={14} />
              <span className="hidden sm:inline">{t("My profile")}</span>
            </button>
          )}
          {(found || offline || teamOverview) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void refreshCurrent()}
              title={t("Refresh")}
              aria-label={t("Refresh")}
              className="lol-btn-ghost flex h-9 w-9 shrink-0 items-center justify-center px-0"
            >
              <RefreshCw size={14} className={busy ? "animate-spin" : ""} />
            </button>
          )}
          <button className="lol-btn-play w-32" disabled={busy || !input.trim()}>
            {busy ? <Spinner size={14} /> : t("Search")}
          </button>
        </form>
      </Panel>

      {error && (
        <div className="flex flex-col gap-3">
          <InlineError message={error} />
          {notFoundName && onSearchOtherServers && (
            <div>
              <button
                type="button"
                onClick={() => onSearchOtherServers(notFoundName)}
                className="lol-btn-ghost lol-btn-sm"
              >
                <Globe size={13} />
                {t("Search other servers")}
              </button>
            </div>
          )}
        </div>
      )}

      {candidates && candidates.length > 0 && (
        <FadeSwitch id={`candidates:${candidates.map((c) => `${c.platformId}:${c.gameName}#${c.tagLine}`).join(",")}`}>
          <Panel title={t("Multiple players found — pick one")} bodyClassName="p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {candidates.map((hit) => {
                const full = `${hit.gameName}#${hit.tagLine}`;
                return (
                  <button
                    key={`${hit.platformId}:${full}`}
                    type="button"
                    onClick={() => {
                      setInput(full);
                      void search(full, hit.puuid, hit.platformId);
                    }}
                    className="lol-card flex items-center gap-3 p-3 text-left"
                  >
                    <SummonerIcon id={hit.profileIconId} size={42} level={hit.level > 0 ? hit.level : undefined} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-gold-1">
                        {hit.gameName} <span className="font-normal text-grey-faint">#{hit.tagLine}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-grey-2">
                        <span className="lol-chip">{hit.region}</span>
                        {hit.level > 0 && <span>{t("Level {n}", { n: hit.level })}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>
        </FadeSwitch>
      )}

      <Pop show={activeMatchId !== null}>
        {displayMatchId !== null && (
          <Panel
            title={t("Match #{id}", { id: displayMatchId })}
            actions={
              <button type="button" onClick={() => setActiveMatchId(null)} className="lol-btn-ghost lol-btn-sm">
                <X size={13} />
                {t("Close")}
              </button>
            }
            bodyClassName="p-0"
          >
            <GameDetailView key={displayMatchId} gameId={displayMatchId} expanded={activeMatchId !== null} />
          </Panel>
        )}
      </Pop>

      {teamOverview && teamHidden && (
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => {
              setTeamHidden(false);
              setFound(null);
              setOffline(null);
              setActiveMatchId(null);
              setError(null);
            }}
            className="lol-btn-ghost lol-btn-sm"
          >
            <ArrowLeft size={13} />
            <Users size={13} />
            {t("Back to team")} ({teamOverview.riotIds.length})
          </button>
        </div>
      )}

      {teamOverview && !teamHidden && activeMatchId === null && (
        <FadeSwitch id={`team:${teamOverview.platformId}:${teamOverview.riotIds.join(",")}`}>
          <TeamOverview
            key={`team:${teamOverview.platformId}:${teamOverview.riotIds.join(",")}:${teamOverview.refreshKey ?? 0}`}
            riotIds={teamOverview.riotIds}
            platformId={teamOverview.platformId}
            connectedPlatform={connectedPlatform}
            refreshKey={teamOverview.refreshKey ?? 0}
            onSelectPlayer={(id, puuid, plat) => {
              setInput(id);
              void search(id, puuid, plat, { keepTeam: true });
            }}
            onClose={() => {
              setTeamOverview(null);
              setTeamHidden(false);
            }}
          />
        </FadeSwitch>
      )}

      {connected && opening && !found && !offline && activeMatchId === null && (!teamOverview || teamHidden) && (
        <FadeSwitch id={`opening:${opening}`}>
          <Panel bodyClassName="flex h-[300px] flex-col items-center justify-center gap-[14px]">
            <Spinner size={28} />
            <div className="font-display text-[18px] font-bold tracking-[0.05em] text-gold-1">{opening}</div>
          </Panel>
        </FadeSwitch>
      )}
      {connected && found && (!teamOverview || teamHidden) && (
        <div className={activeMatchId !== null ? "hidden" : ""}>
          <FadeSwitch id={`live:${found.puuid}`}>
            <PlayerResult
              key={found.puuid}
              found={found}
              region={region}
              refreshSeq={playerRefreshSeq}
              onSelectPlayer={(id, puuid) => {
                setInput(id);
                void search(id, puuid);
              }}
            />
          </FadeSwitch>
        </div>
      )}
      {offline && (!connected || !found) && (!teamOverview || teamHidden) && (
        <div className={activeMatchId !== null ? "hidden" : ""}>
          <ExternalPlayerResult
            key={`${offline.platform}:${offline.gameName}#${offline.tagLine}`}
            gameName={offline.gameName}
            tagLine={offline.tagLine}
            puuidHint={offline.puuid}
            platform={offline.platform}
            refreshSeq={offline.refreshKey ?? 0}
            onSelectPlayer={(id, puuid) => {
              setInput(id);
              void search(id, puuid, offline.platform);
            }}
            onSearchOtherServers={onSearchOtherServers}
            onProfileLoaded={(searchedId, prof) => {
              const resolvedId = `${prof.gameName}#${prof.tagLine}`;
              const info: RecentMeta = {
                puuid: prof.puuid,
                platformId: prof.platformId,
                profileIconId: prof.profileIconId,
              };
              if (resolvedId.toLowerCase() !== searchedId.toLowerCase()) {
                setInput(resolvedId);
                rename(searchedId, resolvedId, info);
              } else {
                update(resolvedId, info);
              }
              syncFavoriteIdentity(searchedId, resolvedId, info);
            }}
          />
        </div>
      )}
    </div>
  );
}

const MAJOR_SERVERS: { id: string; label: string }[] = [
  { id: "TR1", label: "TR" },
  { id: "EUW1", label: "EUW" },
  { id: "EUN1", label: "EUNE" },
  { id: "NA1", label: "NA" },
  { id: "KR", label: "KR" },
  { id: "RU", label: "RU" },
  { id: "BR1", label: "BR" },
  { id: "OC1", label: "OCE" },
  { id: "JP1", label: "JP" },
  { id: "ME1", label: "ME" },
];

function DetailedSearch({
  initialQuery,
  onPick,
}: {
  initialQuery?: { query: string; allServers?: boolean; seq: number } | null;
  onPick: (hit: ExternalSearchHit) => void;
}) {
  const {
    detailedQuery: query,
    detailedHits: hits,
    detailedServers: servers,
    set: setLookupSession,
    setDetailedServers: setServers,
  } = useLookupSession();
  const setQuery = (v: string) => setLookupSession({ detailedQuery: v });
  const setHits = (v: ExternalSearchHit[] | null) => setLookupSession({ detailedHits: v });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleServer = (id: string) => {
    setServers((cur) => (cur.includes(id) ? (cur.length > 1 ? cur.filter((x) => x !== id) : cur) : [...cur, id]));
  };

  async function executeSearch(rawQuery: string, targetServers: string[]) {
    const q = rawQuery.trim();
    if (q.length < 2) {
      setError(t("Enter at least 2 characters."));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await searchAcrossRegions(q, targetServers);
      setHits(res);
      if (res.length) {
        recordSeenPlayers(
          res.map((h) => ({
            id: `${h.gameName}#${h.tagLine}`,
            puuid: h.puuid,
            region: h.region,
            profileIconId: h.profileIconId,
            level: h.level || undefined,
          })),
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!initialQuery?.query) return;
    const targetServers = initialQuery.allServers ? MAJOR_SERVERS.map((s) => s.id) : servers;
    setQuery(initialQuery.query);
    if (initialQuery.allServers) setServers(targetServers);
    void executeSearch(initialQuery.query, targetServers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery?.seq]);

  function runSearch(e: FormEvent) {
    e.preventDefault();
    void executeSearch(query, servers);
  }

  return (
    <div className="flex flex-col gap-5">
      <Notice>
        {t("Search a player name or Riot ID across multiple servers at once to find accounts even if you don't know their tag or region.")}
      </Notice>
      <Panel bodyClassName="p-4">
        <form onSubmit={runSearch} className="flex flex-col gap-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
              <input
                className="lol-input pl-9"
                placeholder={t("Riot ID or name (e.g. Name#TAG or Name)")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
            </div>
            <button className="lol-btn-play w-32" disabled={busy || query.trim().length < 2}>
              {busy ? <Spinner size={14} /> : t("Search")}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-hex-line pt-3">
            <span className="mr-1 text-[11px] uppercase tracking-client text-grey-faint">{t("Servers")}:</span>
            {MAJOR_SERVERS.map((s) => {
              const active = servers.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleServer(s.id)}
                  className={`lol-chip h-6 cursor-pointer transition-colors ${
                    active ? "border-gold-2 bg-gold-6/60 text-gold-1" : "text-grey-faint hover:border-grey-2 hover:text-grey-1"
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setServers(servers.length === MAJOR_SERVERS.length ? ["TR1", "EUW1", "EUN1", "NA1", "KR"] : MAJOR_SERVERS.map((s) => s.id))}
              className="ml-auto text-[11px] text-gold-3 hover:text-gold-1"
            >
              {servers.length === MAJOR_SERVERS.length ? t("Top 5 servers") : t("All servers")}
            </button>
          </div>
        </form>
      </Panel>

      {error && <InlineError message={error} />}

      {busy && (
        <div className="lol-panel flex h-28 items-center justify-center gap-3 text-[13px] text-grey-muted">
          <Spinner size={18} />
          <span>{t("Searching across {n} servers…", { n: servers.length })}</span>
        </div>
      )}

      {!busy && hits && (
        <Panel title={t("Results ({n})", { n: hits.length })} bodyClassName={hits.length ? "p-3" : "p-6"}>
          {hits.length === 0 ? (
            <EmptyState
              icon={<Globe size={26} />}
              title={t("No players found")}
              detail={t("No matching accounts were found across the selected servers.")}
            />
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {hits.map((hit) => {
                const full = `${hit.gameName}#${hit.tagLine}`;
                return (
                  <button
                    key={`${hit.platformId}:${full}`}
                    type="button"
                    onClick={() => onPick(hit)}
                    className="lol-card flex items-center gap-3 p-3 text-left"
                  >
                    <SummonerIcon id={hit.profileIconId} size={44} level={hit.level > 0 ? hit.level : undefined} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-gold-1">
                        {hit.gameName} <span className="font-normal text-grey-faint">#{hit.tagLine}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-grey-2">
                        <span className="lol-chip">{hit.region}</span>
                        {hit.level > 0 && <span>{t("Level {n}", { n: hit.level })}</span>}
                      </div>
                    </div>
                    <ChevronRight size={14} className="shrink-0 text-grey-faint" />
                  </button>
                );
              })}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

export default function PlayerLookupPage() {
  const [tab, setTab] = useNavState<"lookup" | "detailed" | "encounters" | "top">("tab", "lookup");
  const focusGameId = useNav((s) => s.focusGameId);
  const lookupRiotId = useNav((s) => s.lookupRiotId);
  const lookupMultiRiotIds = useNav((s) => s.lookupMultiRiotIds);
  const { items: recent, platform, setPlatform } = useRecent();
  const [externalPick, setExternalPick] = useState<{ riotId: string; puuid?: string; platformId?: string } | null>(null);
  const [matchPick, setMatchPick] = useState<{ gameId: number; seq: number } | null>(null);
  const [detailedQuery, setDetailedQuery] = useState<{ query: string; allServers?: boolean; seq: number } | null>(null);

  useEffect(() => {
    if ((focusGameId || lookupRiotId || lookupMultiRiotIds?.length) && tab !== "lookup") {
      setTab("lookup", { push: false });
    }
  }, [focusGameId, lookupRiotId, lookupMultiRiotIds, tab, setTab]);

  return (
    <>
      <PageHeader title={t("Profile Analysis")} subtitle={t("View your match history or search any player by Riot ID or Match ID.")} />
      <div className="mb-5">
        <Tabs
          tabs={[
            { id: "lookup", label: t("Profile Analysis") },
            { id: "detailed", label: t("Detailed Search") },
            { id: "encounters", label: t("Shared matches") },
            { id: "top", label: t("Top players") },
          ]}
          value={tab}
          onChange={(v) => setTab(v as "lookup" | "detailed" | "encounters" | "top")}
        />
      </div>
      <FadeSwitch id={tab}>
        {tab === "lookup" ? (
          <Lookup
            externalPick={externalPick}
            onExternalPickHandled={() => setExternalPick(null)}
            matchPick={matchPick}
            onMatchPickHandled={() => setMatchPick(null)}
            onSearchOtherServers={(name) => {
              setDetailedQuery((p) => ({ query: name, allServers: true, seq: (p?.seq ?? 0) + 1 }));
              setTab("detailed");
            }}
          />
        ) : tab === "detailed" ? (
          <DetailedSearch
            initialQuery={detailedQuery}
            onPick={(hit) => {
              setPlatform(hit.platformId);
              setExternalPick({ riotId: `${hit.gameName}#${hit.tagLine}`, puuid: hit.puuid, platformId: hit.platformId });
              setTab("lookup");
            }}
          />
        ) : tab === "top" ? (
          <TopPlayers
            platform={platform}
            onPick={(pick) => {
              if (pick.platformId) setPlatform(pick.platformId);
              setExternalPick(pick);
              setTab("lookup");
            }}
          />
        ) : (
          <EncounterChecker
            recent={recent}
            platform={platform}
            onPlatformChange={setPlatform}
            onOpenMatchId={(gameId) => {
              setMatchPick((p) => ({ gameId, seq: (p?.seq ?? 0) + 1 }));
              setTab("lookup");
            }}
          />
        )}
      </FadeSwitch>
      <ScrollJumpButtons />
    </>
  );
}
