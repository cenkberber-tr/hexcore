import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { CalendarDays, ChevronDown, ChevronRight, RefreshCw, Star, X } from "lucide-react";
import { DatePicker } from "@/components/DatePicker";
import { ToolbarPopover } from "@/components/Popover";
import { ChampionIcon, useQueueName } from "@/components/league";
import { ConfirmDialog, GameImage, InlineError, Notice, Panel, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { modeHasRunes } from "@/lib/champSelectLogic";
import { lcuAssetUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { duration, errorMessage, formatDecimal, formatRank, kda, timeAgo } from "@/lib/format";
import { lcu, onEvent } from "@/lib/lcu";
import { fetchSgpPage, getCachedMatchDetail, getMatchDetail, hasSgpRunes, type MatchSource } from "@/lib/matchAnalytics";
import {
  externalPuuid,
  fetchExternalMatchesFirstPage,
  fetchExternalMatchesNextPage,
  fetchPlayerMatchBuild,
  fetchUggMatchDetail,
  hasFullDetailStats,
  hasUggMatchMeta,
  sameExternalMatch,
  type PlayerBuildDeepDive,
  lpByGame,
  type LpTimelineEntry,
} from "@/lib/externalProfile";
import { computeGameInsights, matchesQueueFilter, type QueueFilterId, type TagTone } from "@/lib/playerProfileAnalytics";
import { archiveSpecialMatches } from "@/lib/specialMatchCache";
import { formatPercent } from "@/lib/statNames";
import { PlayerName } from "@/components/PlayerMenu";
import {
  formatEntryTooltip,
  Items,
  LoadoutContextMenu,
  matchQueueToShopId,
  openItemInCatalog,
  openRuneInCollection,
  SpellsRunes,
  type LoadoutMenuState,
} from "@/components/Loadout";
import { augmentLabel, type ClientAugment } from "@/lib/augments";
import type { CurrentSummoner, MatchDetail, MatchGame, MatchHistory } from "@/lib/types";
import { localeTag, t, tk } from "@/i18n";
import { useNav, useNavState } from "@/stores/navigation";
import { formatNumber } from "@/lib/format";
import { AutoHeight, Collapse, FadeSwitch, Reveal, useReduceMotion } from "@/components/motion";
import { useSessionState } from "@/stores/sessionState";
import { useIsConnected } from "@/stores/connection";
import { useNear } from "@/hooks/useNear";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { replayEligible, type ReplayConfiguration } from "@/lib/replays";
import { regionOf } from "@/lib/riotIdSuggest";
import type { RegionLocale } from "@/lib/types";
import { ReplayButton } from "./ReplayButton";
import { openChampion } from "@/lib/links";

const isRemake = (g: { gameDuration: number }) => g.gameDuration < 300;
const cs = (s: { totalMinionsKilled: number; neutralMinionsKilled: number }) => s.totalMinionsKilled + s.neutralMinionsKilled;
const queueKey = (g: MatchGame) => `${g.queueId}${g.gameType === "CUSTOM_GAME" ? ":c" : ""}`;
const SGP_PAGE_SIZE = 40;
/** Riot's history endpoint returns at most 100 games per request. */
const SGP_MAX_PAGE = 100;
/** Games one "Load more" press adds to the list (counted in the active filter). */
export const LOAD_MORE_COUNT = 100;
/** Pages one "Load more" press may scan to find that many games of a rarely played mode. */
const LOAD_MORE_MAX_PAGES = 12;
/** Safety stop for "Load all". */
const LOAD_ALL_MAX_PAGES = 400;

/** What a "Load more" press asks for: a number of games that pass the list's filter, or all of them. */
export interface LoadMoreRequest {
  want: number | "all";
  matches?: (g: MatchGame) => boolean;
  /** Stop once a page reaches a match older than this (the list's date filter). */
  until?: number;
}

export interface LoadMoreProgress {
  /** Games added in this run that pass the filter. */
  added: number;
  all: boolean;
}

/** Shared "Load more" loop: keeps fetching pages until the request is met or history runs out. */
/** Ask the list to expand and scroll to a match; a new `seq` asks again. `game` lets it find the match under another source's id. */
export interface MatchFocusRequest {
  gameId: number;
  seq: number;
  game?: MatchGame;
}

const sameMatchKey = (g: MatchGame) => ({
  gameId: g.gameId,
  championId: g.participants[0]?.championId,
  gameCreation: g.gameCreation,
  gameDuration: g.gameDuration,
  queueId: g.queueId,
});

/**
 * The same match in a list, even when it came from another source: OP.GG gives its own hashed ids
 * and end-of-game times, so a record from the season data can differ from the history row by id.
 * Same id first; otherwise same champion, queue, length (±15 s) and start (±3 min).
 */
export function findSameMatch(games: MatchGame[], target: MatchGame): MatchGame | undefined {
  return games.find((x) => x.gameId === target.gameId) ?? games.find((x) => sameExternalMatch(sameMatchKey(x), sameMatchKey(target)));
}

/** How far back the history must reach to include a match whose time may be its end (OP.GG). */
export const loadUntilFor = (g: MatchGame) => g.gameCreation - g.gameDuration * 1000 - 180_000;

export async function runLoadMore(
  req: LoadMoreRequest,
  fetchNext: () => Promise<{ games: MatchGame[]; done: boolean }>,
  opts: { isCancelled: () => boolean; onProgress: (added: number) => void; existing: () => MatchGame[] },
): Promise<void> {
  const all = req.want === "all";
  const want = all ? Number.POSITIVE_INFINITY : (req.want as number);
  const maxPages = all ? LOAD_ALL_MAX_PAGES : LOAD_MORE_MAX_PAGES;
  let added = 0;
  const seen = new Set(opts.existing().map((g) => g.gameId));
  for (let i = 0; i < maxPages && added < want; i++) {
    if (opts.isCancelled()) return;
    const page = await fetchNext();
    if (opts.isCancelled()) return;
    for (const g of page.games) {
      if (seen.has(g.gameId)) continue;
      seen.add(g.gameId);
      if (!req.matches || req.matches(g)) added++;
    }
    opts.onProgress(added);
    if (page.done) return;
    if (req.until && page.games.some((g) => g.gameCreation > 0 && g.gameCreation < req.until!)) return;
  }
}

export type ServiceSource = "client" | "opgg" | "ugg";

const SERVICE_ORDER: ServiceSource[] = ["client", "opgg", "ugg"];

function isSameMatchSummary(a: MatchGame, b: MatchGame): boolean {
  return sameExternalMatch(
    {
      gameId: a.gameId,
      championId: a.participants[0]?.championId,
      gameCreation: a.gameCreation,
      gameDuration: a.gameDuration,
      queueId: a.queueId,
    },
    {
      gameId: b.gameId,
      championId: b.participants[0]?.championId,
      gameCreation: b.gameCreation,
      gameDuration: b.gameDuration,
      queueId: b.queueId,
    },
  );
}

function mergeUniqueMatches(existing: MatchGame[], incoming: MatchGame[]): MatchGame[] {
  const extra = incoming.filter((g) => !existing.some((e) => isSameMatchSummary(e, g)));
  return extra.length ? [...existing, ...extra].sort((a, b) => b.gameCreation - a.gameCreation) : existing;
}

function mergeSources(current: ServiceSource[], incoming: ServiceSource[]): ServiceSource[] {
  const set = new Set([...current, ...incoming]);
  return SERVICE_ORDER.filter((s) => set.has(s));
}

export interface MatchHistorySnapshot {
  at: number;
  games: MatchGame[];
  source: MatchSource;
  sources: ServiceSource[];
  hasMore: boolean;
  nextIndex: number;
  sgpOldest: number;
  extPage: number;
  opggCursor?: string;
}

/** Looked-up players' histories, so leaving the page and coming back doesn't reload them. */
const HISTORY_CACHE_TTL_MS = 5 * 60_000;
const historyCache = new Map<string, MatchHistorySnapshot>();

/** The history last shown for a player, its first page only: what a kept profile starts with. */
export function historySnapshot(puuid: string): MatchHistorySnapshot | undefined {
  const c = historyCache.get(puuid);
  return c && firstPageOf(c);
}

/**
 * A history cut to its first page. Where the longer one had got to goes too: kept, the games in
 * between counted as loaded and were never fetched again. Paging starts over and skips what is there.
 */
export function firstPageOf(c: MatchHistorySnapshot): MatchHistorySnapshot {
  // Those saved before 0.4.0 were cut and still say they got further.
  if (c.games.length <= SGP_PAGE_SIZE && c.nextIndex <= SGP_PAGE_SIZE) return c;
  return { ...c, games: c.games.slice(0, SGP_PAGE_SIZE), hasMore: true, nextIndex: 0, sgpOldest: Number.POSITIVE_INFINITY, extPage: 1, opggCursor: undefined };
}

/** Puts a kept profile's history back, unless this session has a newer one. */
export function seedHistory(puuid: string, snap: MatchHistorySnapshot): void {
  const c = historyCache.get(puuid);
  if (!c || c.at < snap.at) historyCache.set(puuid, firstPageOf(snap));
}
function freshHistory(puuid: string | null): MatchHistorySnapshot | undefined {
  if (!puuid) return undefined;
  const c = historyCache.get(puuid);
  return c && Date.now() - c.at < HISTORY_CACHE_TTL_MS ? c : undefined;
}

/**
 * Match history for the current summoner (puuid null) or any player in your region.
 * Uses Riot's SGP Match History (40 games/page with unlimited "Load more") combined
 * with OP.GG + U.GG enrichment in background, with full LCU fallback.
 */
export function useMatchHistory(
  puuid: string | null,
  enabled = true,
  fallback?: { gameName: string; tagLine: string; platformId: string },
) {
  const connected = useIsConnected();
  // An old one too: it shows while the list is brought up to date.
  const [initialSnap] = useState(() => (puuid ? historyCache.get(puuid) : undefined));
  const [games, setGames] = useState<MatchGame[]>(() => initialSnap?.games ?? []);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadProgress, setLoadProgress] = useState<LoadMoreProgress | null>(null);
  const loadRunRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<MatchSource>(() => initialSnap?.source ?? "lcu");
  const [sources, setSources] = useState<ServiceSource[]>(() => initialSnap?.sources ?? []);
  const [hasMore, setHasMore] = useState(() => initialSnap?.hasMore ?? false);
  const resolvedPuuidRef = useRef<string | null>(initialSnap ? puuid : null);
  const gamesRef = useRef<MatchGame[]>([]);
  const sourceRef = useRef<MatchSource>("lcu");
  const nextIndexRef = useRef(initialSnap?.nextIndex ?? 0);
  const sgpOldestCreationRef = useRef<number>(initialSnap?.sgpOldest ?? Number.POSITIVE_INFINITY);
  const extPageRef = useRef(initialSnap?.extPage ?? 2);
  const opggCursorRef = useRef<string | undefined>(initialSnap?.opggCursor);
  const fetchedAtRef = useRef(initialSnap?.at ?? 0);
  const reqRef = useRef(0);

  gamesRef.current = games;
  sourceRef.current = source;

  const loadFirst = useCallback(async () => {
    if (!enabled || !connected) return;
    const req = ++reqRef.current;
    const alive = () => reqRef.current === req;
    const prevPuuid = resolvedPuuidRef.current;
    fetchedAtRef.current = Date.now();
    loadRunRef.current++;
    setLoading(true);
    setLoadingMore(false);
    setLoadProgress(null);
    setError(null);
    nextIndexRef.current = 0;
    sgpOldestCreationRef.current = Number.POSITIVE_INFINITY;
    extPageRef.current = 2;
    opggCursorRef.current = undefined;

    try {
      let targetPuuid = puuid;
      let meIdentity = fallback;
      if (!targetPuuid) {
        const me = await lcu.get<CurrentSummoner>("/lol-summoner/v1/current-summoner");
        targetPuuid = me?.puuid ?? null;
        if (!meIdentity && me?.gameName && me?.tagLine) {
          meIdentity = { gameName: me.gameName, tagLine: me.tagLine, platformId: "TR1" };
        }
      }
      if (!alive()) return;
      resolvedPuuidRef.current = targetPuuid;

      const extPromise =
        meIdentity?.gameName && meIdentity?.tagLine
          ? fetchExternalMatchesFirstPage({
              gameName: meIdentity.gameName,
              tagLine: meIdentity.tagLine,
              platformId: meIdentity.platformId || gamesRef.current[0]?.platformId || "TR1",
              puuid: targetPuuid || externalPuuid(meIdentity.gameName, meIdentity.tagLine),
            }).catch(() => null)
          : null;

      const applyExternal = (ext: Awaited<typeof extPromise>) => {
        if (!ext) return;
        if (ext.sources?.length) {
          setSources((cur) => mergeSources(cur.includes("client") ? ["client"] : [], ext.sources!));
        }
        if (ext.games.length > 0) {
          setGames((prev) => mergeUniqueMatches(prev, ext.games));
          extPageRef.current = Math.max(extPageRef.current, ext.nextPage);
          opggCursorRef.current = ext.opggNextCursor;
          if (ext.hasMore) setHasMore(true);
        }
      };

      // 1. Try Riot SGP Match History first (40 games/page, all modes, full scoreboards),
      //    running OP.GG + U.GG in parallel so Client + U.GG + OP.GG stay synced cleanly across refreshes.
      if (targetPuuid) {
        try {
          const page = await fetchSgpPage(targetPuuid, 0, SGP_PAGE_SIZE);
          if (!alive()) return;
          archiveSpecialMatches(targetPuuid, page.games);
          for (const g of page.games) {
            if (g.gameCreation > 0 && g.gameCreation < sgpOldestCreationRef.current) {
              sgpOldestCreationRef.current = g.gameCreation;
            }
          }
          setGames(page.games);
          setSource("sgp");
          setSources((cur) => (prevPuuid === targetPuuid && cur.length > 0 ? mergeSources(cur, ["client"]) : ["client"]));
          nextIndexRef.current = page.rawCount;
          setHasMore(page.rawCount > 0);
          if (extPromise) {
            const ext = await extPromise;
            if (!alive()) return;
            applyExternal(ext);
          }
          setLoading(false);
          return;
        } catch {
          // On transient SGP refresh error for the same player, keep rich SGP games instead of downgrading.
          if (sourceRef.current === "sgp" && prevPuuid === targetPuuid && gamesRef.current.length > 0) {
            setSources((cur) => (cur.includes("client") ? cur : mergeSources(cur, ["client"])));
            if (extPromise) {
              const ext = await extPromise;
              if (!alive()) return;
              applyExternal(ext);
            }
            setLoading(false);
            return;
          }
          // Fall back to external or LCU below.
        }
      }

      // 2. Fallback to OP.GG + U.GG (supports pagination beyond LCU's 20-game cap).
      if (extPromise) {
        const ext = await extPromise;
        if (!alive()) return;
        if (ext && ext.games.length > 0) {
          setGames(ext.games);
          setSource("external");
          setSources(ext.sources?.length ? ext.sources : ["opgg", "ugg"]);
          extPageRef.current = ext.nextPage;
          opggCursorRef.current = ext.opggNextCursor;
          setHasMore(ext.hasMore);
          setLoading(false);
          return;
        }
      }

      // 3. Fallback to LCU match history (20 games).
      const who = puuid ?? "current-summoner";
      const res = await lcu.get<MatchHistory>(`/lol-match-history/v1/products/lol/${who}/matches?begIndex=0&endIndex=19`);
      if (!alive()) return;
      const lcuGames = res?.games?.games ?? [];
      if (targetPuuid) archiveSpecialMatches(targetPuuid, lcuGames);
      setGames(lcuGames);
      setSource("lcu");
      setSources(["client"]);
      setHasMore(false);
      if (extPromise) {
        const ext = await extPromise;
        if (!alive()) return;
        applyExternal(ext);
      }
    } catch (e) {
      if (alive()) setError(errorMessage(e));
    } finally {
      if (alive()) setLoading(false);
    }
  }, [puuid, enabled, connected, fallback?.gameName, fallback?.tagLine, fallback?.platformId]);

  const cancelLoadMore = useCallback(() => {
    loadRunRef.current++;
    setLoadingMore(false);
    setLoadProgress(null);
  }, []);

  const loadMore = useCallback(
    async (request: LoadMoreRequest = { want: LOAD_MORE_COUNT }) => {
      const targetPuuid = resolvedPuuidRef.current;
      if (loadingMore || !hasMore) return;
      const req = reqRef.current;
      const run = ++loadRunRef.current;
      const isCancelled = () => reqRef.current !== req || loadRunRef.current !== run;
      const all = request.want === "all";
      let fetchNext: (() => Promise<{ games: MatchGame[]; done: boolean }>) | null = null;

      if (source === "sgp" && targetPuuid) {
        fetchNext = async () => {
          const page = await fetchSgpPage(targetPuuid, nextIndexRef.current, SGP_MAX_PAGE);
          if (isCancelled()) return { games: [], done: true };
          archiveSpecialMatches(targetPuuid, page.games);
          for (const g of page.games) {
            if (g.gameCreation > 0 && g.gameCreation < sgpOldestCreationRef.current) {
              sgpOldestCreationRef.current = g.gameCreation;
            }
          }
          if (page.rawCount === 0) {
            setHasMore(false);
            return { games: [], done: true };
          }
          nextIndexRef.current += Math.max(1, page.rawCount);
          setGames((prev) => mergeUniqueMatches(prev, page.games));
          return { games: page.games, done: false };
        };
      } else if (source === "external" && fallback?.gameName && fallback?.tagLine) {
        fetchNext = async () => {
          const page = await fetchExternalMatchesNextPage(
            {
              ...fallback,
              puuid: targetPuuid || externalPuuid(fallback.gameName, fallback.tagLine),
            },
            extPageRef.current,
            opggCursorRef.current,
          );
          if (isCancelled()) return { games: [], done: true };
          extPageRef.current = page.nextPage;
          opggCursorRef.current = page.opggNextCursor;
          setGames((prev) => mergeUniqueMatches(prev, page.games));
          setHasMore(page.hasMore);
          return { games: page.games, done: !page.hasMore || page.games.length === 0 };
        };
      }
      if (!fetchNext) return;

      setLoadingMore(true);
      setLoadProgress({ added: 0, all });
      try {
        await runLoadMore(request, fetchNext, {
          isCancelled,
          existing: () => gamesRef.current,
          onProgress: (added) => {
            if (!isCancelled()) setLoadProgress({ added, all });
          },
        });
      } catch {
        if (!isCancelled()) setHasMore(false);
      } finally {
        if (!isCancelled()) {
          setLoadingMore(false);
          setLoadProgress(null);
        }
      }
    },
    [source, loadingMore, hasMore, fallback],
  );

  // Remember a looked-up player's history once it has settled.
  useEffect(() => {
    if (!puuid || loading || loadingMore || resolvedPuuidRef.current !== puuid || games.length === 0) return;
    historyCache.set(puuid, {
      at: fetchedAtRef.current || Date.now(),
      games,
      source,
      sources,
      hasMore,
      nextIndex: nextIndexRef.current,
      sgpOldest: sgpOldestCreationRef.current,
      extPage: extPageRef.current,
      opggCursor: opggCursorRef.current,
    });
  }, [puuid, games, source, sources, hasMore, loading, loadingMore]);

  useEffect(() => {
    if (!enabled || !connected) {
      setGames([]);
      setHasMore(false);
      return;
    }
    const cached = freshHistory(puuid);
    if (cached) {
      // Still current: show it as is instead of reloading.
      if (resolvedPuuidRef.current !== puuid) {
        reqRef.current++;
        resolvedPuuidRef.current = puuid;
        nextIndexRef.current = cached.nextIndex;
        sgpOldestCreationRef.current = cached.sgpOldest;
        extPageRef.current = cached.extPage;
        opggCursorRef.current = cached.opggCursor;
        fetchedAtRef.current = cached.at;
        setGames(cached.games);
        setSource(cached.source);
        setSources(cached.sources);
        setHasMore(cached.hasMore);
        setError(null);
        setLoading(false);
        setLoadingMore(false);
        setLoadProgress(null);
      }
      return;
    }
    void loadFirst();
    if (puuid) return;
    // Refetch own history when gameflow phase changes (e.g. a match just ended).
    let unlisten: (() => void) | null = null;
    void onEvent((ev) => {
      if (ev.uri.startsWith("/lol-gameflow/v1/gameflow-phase")) void loadFirst();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [enabled, connected, puuid, loadFirst]);

  const ensureLoadedUntil = useCallback(
    async (cutoffMs: number) => {
      const targetPuuid = resolvedPuuidRef.current;
      const curSource = sourceRef.current;
      if (!targetPuuid && curSource !== "external") return;
      const curGames = gamesRef.current;
      const oldest =
        curSource === "sgp"
          ? sgpOldestCreationRef.current
          : curGames.length
            ? curGames[curGames.length - 1]!.gameCreation
            : Number.POSITIVE_INFINITY;
      if (oldest < cutoffMs) return;

      const req = reqRef.current;
      setLoadingMore(true);
      try {
        if (curSource === "sgp" && targetPuuid) {
          let reached = false;
          for (let step = 0; step < 30 && !reached; step++) {
            if (reqRef.current !== req) return;
            const page = await fetchSgpPage(targetPuuid, nextIndexRef.current, 100);
            if (reqRef.current !== req) return;
            if (page.rawCount === 0) {
              setHasMore(false);
              break;
            }
            archiveSpecialMatches(targetPuuid, page.games);
            for (const g of page.games) {
              if (g.gameCreation > 0 && g.gameCreation < sgpOldestCreationRef.current) {
                sgpOldestCreationRef.current = g.gameCreation;
              }
            }
            nextIndexRef.current += Math.max(1, page.rawCount);
            setGames((prev) => mergeUniqueMatches(prev, page.games));
            if (page.games.some((g) => g.gameCreation > 0 && g.gameCreation < cutoffMs)) {
              reached = true;
            }
          }
        } else if (curSource === "external" && fallback?.gameName && fallback?.tagLine) {
          let more = true;
          for (let step = 0; step < 25 && more; step++) {
            if (reqRef.current !== req) return;
            const page = await fetchExternalMatchesNextPage(
              {
                ...fallback,
                puuid: targetPuuid || externalPuuid(fallback.gameName, fallback.tagLine),
              },
              extPageRef.current,
              opggCursorRef.current,
            );
            if (reqRef.current !== req) return;
            extPageRef.current = page.nextPage;
            opggCursorRef.current = page.opggNextCursor;
            more = page.hasMore;
            setHasMore(page.hasMore);
            if (!page.games.length) break;
            setGames((prev) => mergeUniqueMatches(prev, page.games));
            if (page.games.some((g) => g.gameCreation > 0 && g.gameCreation < cutoffMs)) {
              break;
            }
          }
        }
      } catch {
        /* stop auto-paging on transient error */
      } finally {
        if (reqRef.current === req) setLoadingMore(false);
      }
    },
    [fallback],
  );

  const data: MatchHistory | null = useMemo(
    () => (games.length > 0 || !loading ? { games: { games, gameCount: games.length } } : null),
    [games, loading],
  );

  return {
    data,
    error,
    loading,
    loadingMore,
    loadProgress,
    hasMore,
    source,
    sources,
    refetch: loadFirst,
    loadMore,
    cancelLoadMore,
    ensureLoadedUntil,
  };
}

/* ---------------------------------------------------------------- */
/* Detail                                                            */
/* ---------------------------------------------------------------- */

/** Columns of a player row (vision only where the mode has it); the header row uses the same template so they line up. */
const detailCols = (vision: boolean) =>
  `grid ${vision ? "grid-cols-[minmax(0,1fr)_78px_70px_54px_40px_156px]" : "grid-cols-[minmax(0,1fr)_78px_78px_56px_156px]"} items-center gap-x-2`;

interface GameNamedEntry {
  id: number;
  name: string;
  iconPath: string;
  shortDesc?: string;
  longDesc?: string;
}

const SKILL_KEYS = ["Q", "W", "E", "R"] as const;
const SKILL_STYLE: Record<number, { cell: string; label: string }> = {
  1: { cell: "border-[#39a8e8]/70 bg-[#39a8e8]/25 text-[#7ccbff]", label: "text-[#39a8e8]" },
  2: { cell: "border-[#4ec990]/70 bg-[#4ec990]/25 text-[#7fe39a]", label: "text-[#4ec990]" },
  3: { cell: "border-[#e8a849]/70 bg-[#e8a849]/25 text-[#f4c675]", label: "text-[#e8a849]" },
  4: { cell: "border-gold-3/70 bg-gold-5/40 text-gold-1", label: "text-gold-2" },
};

function computeMaxOrder(skillPath: number[]): string {
  const counts = new Map<number, number>([
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
  const maxedAt = new Map<number, number>();
  skillPath.forEach((s, idx) => {
    if (s >= 1 && s <= 3) {
      const next = (counts.get(s) ?? 0) + 1;
      counts.set(s, next);
      if (next === 5 && !maxedAt.has(s)) maxedAt.set(s, idx);
    }
  });
  return [1, 2, 3]
    .sort((a, b) => {
      const ma = maxedAt.get(a) ?? 999;
      const mb = maxedAt.get(b) ?? 999;
      if (ma !== mb) return ma - mb;
      return (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    })
    .map((s) => SKILL_KEYS[s - 1])
    .join(" > ");
}

function groupBuildTimeline(itemPath: { itemId: number; timestamp: number; type: string }[]) {
  const purchases = itemPath
    .filter((x) => x.type === "1" || x.type === "ITEM_PURCHASED")
    .sort((a, b) => a.timestamp - b.timestamp);
  const groups: { minute: number; items: number[] }[] = [];
  let startMs = -1;
  for (const p of purchases) {
    if (!groups.length || p.timestamp - startMs > 20_000) {
      startMs = p.timestamp;
      groups.push({ minute: Math.max(0, Math.round(p.timestamp / 60_000)), items: [p.itemId] });
    } else {
      groups[groups.length - 1]!.items.push(p.itemId);
    }
  }
  return groups;
}

function RuneChip({
  entry,
  size = 24,
  highlight = false,
  onContextMenu,
}: {
  entry: GameNamedEntry | undefined;
  size?: number;
  highlight?: boolean;
  onContextMenu?: (e: MouseEvent) => void;
}) {
  return (
    <span
      title={formatEntryTooltip(entry)}
      onContextMenu={onContextMenu}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border ${
        highlight ? "border-gold-2 bg-hex-black p-0.5" : "border-hex-line bg-hex-black/70"
      } ${onContextMenu ? "cursor-context-menu" : ""}`}
      style={{ width: size, height: size }}
    >
      {entry ? (
        <GameImage src={lcuAssetUrl(entry.iconPath)} alt={entry.name} className="h-full w-full rounded-full" />
      ) : null}
    </span>
  );
}

const AUGMENT_RARITY_STYLE: Record<string, { border: string; badge: string; labelKey: string }> = {
  kPrismatic: { border: "border-[#a77bff]/60 bg-[#a77bff]/10", badge: "border-[#a77bff]/50 text-[#d2b4ff]", labelKey: "Prismatic" },
  prismatic: { border: "border-[#a77bff]/60 bg-[#a77bff]/10", badge: "border-[#a77bff]/50 text-[#d2b4ff]", labelKey: "Prismatic" },
  kGold: { border: "border-gold-3/60 bg-gold-6/25", badge: "border-gold-4/70 text-gold-2", labelKey: "Gold" },
  gold: { border: "border-gold-3/60 bg-gold-6/25", badge: "border-gold-4/70 text-gold-2", labelKey: "Gold" },
  kSilver: { border: "border-grey-2/50 bg-hex-black/55", badge: "border-grey-3 text-grey-1", labelKey: "Silver" },
  silver: { border: "border-grey-2/50 bg-hex-black/55", badge: "border-grey-3 text-grey-1", labelKey: "Silver" },
};

const stripMarkupTags = (text: string) => text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

function BuildDeepDivePanel({
  gameId,
  game,
  focusPuuid,
}: {
  gameId: number;
  game: MatchDetail;
  focusPuuid?: string;
}) {
  const { data: perksRaw } = useGameData<GameNamedEntry[]>("perks.json");
  const { data: stylesRaw } = useGameData<{ styles: GameNamedEntry[] } | GameNamedEntry[]>("perkstyles.json");
  const { data: itemsRaw } = useGameData<GameNamedEntry[]>("items.json");
  const { data: augmentsRaw } = useGameData<ClientAugment[]>("cherry-augments.json");

  const perksMap = useMemo(() => (perksRaw ? new Map(perksRaw.map((x) => [x.id, x])) : null), [perksRaw]);
  const stylesMap = useMemo(() => {
    if (!stylesRaw) return null;
    const list = Array.isArray(stylesRaw) ? stylesRaw : stylesRaw.styles;
    return new Map(list.map((x) => [x.id, x]));
  }, [stylesRaw]);
  const itemsMap = useMemo(() => (itemsRaw ? new Map(itemsRaw.map((x) => [x.id, x])) : null), [itemsRaw]);
  const augmentsMap = useMemo(() => (augmentsRaw ? new Map(augmentsRaw.map((x) => [x.id, x])) : null), [augmentsRaw]);

  const ident = useMemo(() => new Map(game.participantIdentities.map((i) => [i.participantId, i.player])), [game]);
  const defaultPid = useMemo(() => {
    const mine = focusPuuid
      ? game.participantIdentities.find((i) => i.player.puuid === focusPuuid)?.participantId
      : undefined;
    return mine ?? game.participants[0]?.participantId ?? 1;
  }, [game, focusPuuid]);

  const [selectedPid, setSelectedPid] = useState<number>(defaultPid);
  useEffect(() => {
    setSelectedPid(defaultPid);
  }, [defaultPid]);

  const activeParticipant =
    game.participants.find((p) => p.participantId === selectedPid) ?? game.participants[0];
  const activePlayer = activeParticipant ? ident.get(activeParticipant.participantId) : undefined;

  const [build, setBuild] = useState<PlayerBuildDeepDive | null>(null);
  const [loadingBuild, setLoadingBuild] = useState(false);
  const [menu, setMenu] = useState<LoadoutMenuState | null>(null);
  const shopId = matchQueueToShopId(game.queueId, game.gameMode);

  const openRuneMenu = (e: MouseEvent, entry: GameNamedEntry | undefined) => {
    if (!entry) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - 230),
      y: Math.min(e.clientY, window.innerHeight - 90),
      title: entry.name,
      actionLabel: t("View in Collection"),
      kind: "rune",
      onAction: () => openRuneInCollection(entry.id),
    });
  };

  const openItemMenu = (e: MouseEvent, itemId: number, entry: GameNamedEntry | undefined) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - 230),
      y: Math.min(e.clientY, window.innerHeight - 90),
      title: entry?.name || `#${itemId}`,
      actionLabel: t("View in Item Info"),
      kind: "item",
      onAction: () => openItemInCatalog(itemId, shopId),
    });
  };

  useEffect(() => {
    if (!activeParticipant || (!activePlayer?.puuid && (!activePlayer?.gameName || !activePlayer?.tagLine))) {
      setBuild(null);
      return;
    }
    let alive = true;
    setLoadingBuild(true);
    void fetchPlayerMatchBuild(
      gameId,
      activePlayer?.gameName ?? "",
      activePlayer?.tagLine ?? "",
      activeParticipant.championId,
      {
        platformId: game.platformId,
        participantId: activeParticipant.participantId,
        puuid: activePlayer?.puuid,
      },
    )
      .then((res) => {
        if (alive) setBuild(res);
      })
      .finally(() => {
        if (alive) setLoadingBuild(false);
      });
    return () => {
      alive = false;
    };
  }, [gameId, game.platformId, activePlayer?.gameName, activePlayer?.tagLine, activePlayer?.puuid, activeParticipant]);

  const blueTeam = game.participants.filter((p) => p.teamId === 100);
  const redTeam = game.participants.filter((p) => p.teamId === 200);
  const timelineGroups = useMemo(() => (build ? groupBuildTimeline(build.itemPath) : []), [build]);
  const maxOrder = useMemo(() => (build?.skillPath.length ? computeMaxOrder(build.skillPath) : ""), [build]);
  const playerAugments = build?.augments?.length ? build.augments : (activeParticipant?.stats.augments ?? []);
  const hasAugments = playerAugments.length > 0;
  const runes = modeHasRunes(game.queueId, game.gameMode);
  const hasRunesOrShards = runes && !!build && (build.runes.length > 0 || build.statShards.length > 0);
  const hasSkillPath = !!build && build.skillPath.length > 0;
  const hasTimeline = timelineGroups.length > 0;
  const hasAnyBuildData = hasAugments || hasRunesOrShards || hasSkillPath || hasTimeline;

  return (
    <div className="flex flex-col gap-3">
      {/* 10-player selector strip */}
      {/* A team in a row of its own: side by side there was no room for the names. */}
      <div className="flex flex-col gap-1.5">
        {[
          { list: blueTeam, label: t("Blue side"), border: "border-l-win" },
          { list: redTeam, label: t("Red side"), border: "border-l-loss" },
        ]
          .filter((grp) => grp.list.length > 0)
          .map((grp, gi) => (
            <div key={gi} className={`grid grid-cols-5 gap-1.5 border border-hex-line border-l-[3px] bg-hex-bg p-1.5 ${grp.border}`}>
              {grp.list.map((p) => {
                const who = ident.get(p.participantId);
                const active = activeParticipant?.participantId === p.participantId;
                return (
                  <button
                    key={p.participantId}
                    type="button"
                    onClick={() => setSelectedPid(p.participantId)}
                    title={who?.gameName ? `${who.gameName}#${who.tagLine}` : grp.label}
                    className={`flex min-w-0 items-center gap-1.5 border px-1.5 py-1 text-left transition-colors ${
                      active
                        ? "border-gold-2 bg-gold-6/60 text-gold-1"
                        : "border-hex-line/60 bg-hex-black/40 text-grey-1 hover:border-grey-2 hover:text-gold-1"
                    }`}
                  >
                    <ChampionIcon id={p.championId} size={20} />
                    <span className="line-clamp-2 min-w-0 flex-1 text-[11px] leading-[13px] [overflow-wrap:anywhere]">{who?.gameName || "—"}</span>
                  </button>
                );
              })}
            </div>
          ))}
      </div>

      {loadingBuild ? (
        <div className="flex h-28 items-center justify-center border border-hex-line bg-hex-bg">
          <Spinner size={18} />
        </div>
      ) : !hasAnyBuildData ? (
        <div className="border border-hex-line bg-hex-bg px-4 py-5 text-center text-[12px] text-grey-faint">
          {t("Detailed runes, skill order, and build timeline are unavailable for this archived match.")}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Arena / ARAM: Mayhem Augment Cards */}
          {hasAugments && (
            <div className="border border-hex-line bg-hex-bg p-3 lg:col-span-2">
              <div className="mb-2.5 flex items-center justify-between border-b border-hex-line pb-1.5">
                <span className="font-display text-[11px] uppercase tracking-client text-gold-2">
                  {t("Augments")}
                </span>
                <span className="text-[11px] tabular-nums text-grey-faint">{playerAugments.length}</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {playerAugments.map((augId, idx) => {
                  const aug = augmentsMap?.get(augId);
                  const rStyle =
                    (aug?.rarity ? AUGMENT_RARITY_STYLE[aug.rarity] : undefined) ?? AUGMENT_RARITY_STYLE.kSilver!;
                  const tip = aug ? stripMarkupTags(aug.augmentDescTRA || aug.descTRA || aug.nameTRA || "") : "";
                  return (
                    <div
                      key={`${augId}-${idx}`}
                      title={tip || undefined}
                      className={`flex items-center gap-2.5 border px-2.5 py-2 ${rStyle.border}`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden border border-hex-line bg-hex-black">
                        {aug?.augmentSmallIconPath && (
                          <GameImage
                            src={lcuAssetUrl(aug.augmentSmallIconPath)}
                            alt={augmentLabel(aug, augId, t("Empowered ability"))}
                            className="h-full w-full"
                          />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate text-[12px] font-semibold text-gold-1">
                          {augmentLabel(aug, augId, t("Empowered ability"))}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className={`border px-1.5 py-px text-[9px] font-semibold uppercase tracking-wider ${rStyle.badge}`}>
                            {t(rStyle.labelKey)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Runes & Stat Shards */}
          {runes && (hasRunesOrShards || !hasAugments) && (
          <div className={`border border-hex-line bg-hex-bg p-3 ${!hasSkillPath && !hasTimeline ? "lg:col-span-2" : ""}`}>
            <div className="mb-2.5 flex items-center justify-between border-b border-hex-line pb-1.5">
              <span className="font-display text-[11px] uppercase tracking-client text-gold-2">
                {t("Runes")}
              </span>
              <span className="text-[11px] text-grey-faint">
                {stylesMap?.get(build?.primaryStyle ?? 0)?.name ?? ""}
                {(build?.subStyle ?? 0) > 0 && stylesMap?.get(build!.subStyle)?.name
                  ? ` + ${stylesMap.get(build!.subStyle)!.name}`
                  : ""}
              </span>
            </div>
            {hasRunesOrShards && build ? (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  {build.primaryStyle > 0 && (() => {
                    const entry = stylesMap?.get(build.primaryStyle);
                    return <RuneChip entry={entry} size={22} onContextMenu={entry ? (e) => openRuneMenu(e, entry) : undefined} />;
                  })()}
                  {build.runes.slice(0, 4).map((id, idx) => {
                    const entry = perksMap?.get(id);
                    return (
                      <RuneChip
                        key={`${id}-${idx}`}
                        entry={entry}
                        size={idx === 0 ? 32 : 24}
                        highlight={idx === 0}
                        onContextMenu={entry ? (e) => openRuneMenu(e, entry) : undefined}
                      />
                    );
                  })}
                </div>
                {build.runes.length > 4 && (
                  <div className="flex items-center gap-1.5 border-l border-hex-line pl-3">
                    {build.subStyle > 0 && (() => {
                      const entry = stylesMap?.get(build.subStyle);
                      return <RuneChip entry={entry} size={22} onContextMenu={entry ? (e) => openRuneMenu(e, entry) : undefined} />;
                    })()}
                    {build.runes.slice(4, 6).map((id, idx) => {
                      const entry = perksMap?.get(id);
                      return (
                        <RuneChip
                          key={`${id}-s-${idx}`}
                          entry={entry}
                          size={24}
                          onContextMenu={entry ? (e) => openRuneMenu(e, entry) : undefined}
                        />
                      );
                    })}
                  </div>
                )}
                {build.statShards.length > 0 && (
                  <div className="flex items-center gap-1 border-l border-hex-line pl-3">
                    {build.statShards.map((id, idx) => {
                      const entry = perksMap?.get(id);
                      return (
                        <RuneChip
                          key={`${id}-sh-${idx}`}
                          entry={entry}
                          size={20}
                          onContextMenu={entry ? (e) => openRuneMenu(e, entry) : undefined}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <p className="py-2 text-[11px] text-grey-faint">{t("Runes data unavailable.")}</p>
            )}
          </div>
          )}

          {!hasSkillPath && !hasTimeline ? (
            <div className="lg:col-span-2">
              <Notice>{t("Skill order and item timeline are unavailable for this match or game mode.")}</Notice>
            </div>
          ) : build ? (
            <>
              {/* Skill Order (1-18) */}
              <div className="border border-hex-line bg-hex-bg p-3">
                <div className="mb-2 flex items-center justify-between border-b border-hex-line pb-1.5">
                  <span className="font-display text-[11px] uppercase tracking-client text-gold-2">
                    {t("Skill order")}
                  </span>
                  {maxOrder && <span className="lol-chip text-gold-1">{maxOrder}</span>}
                </div>
                {hasSkillPath ? (
                  <div className="flex flex-col gap-1 overflow-x-auto">
                    {([1, 2, 3, 4] as const).map((skillIdx) => (
                      <div key={skillIdx} className="grid min-w-[340px] grid-cols-[20px_repeat(18,minmax(0,1fr))] items-center gap-1">
                        <span className={`text-[10px] font-bold ${SKILL_STYLE[skillIdx]!.label}`}>
                          {SKILL_KEYS[skillIdx - 1]}
                        </span>
                        {Array.from({ length: 18 }, (_, colIdx) => {
                          const picked = build.skillPath[colIdx] === skillIdx;
                          return (
                            <span
                              key={colIdx}
                              className={`flex h-4 items-center justify-center border text-[9px] font-semibold tabular-nums ${
                                picked
                                  ? SKILL_STYLE[skillIdx]!.cell
                                  : "border-hex-line/40 bg-hex-black/40 text-transparent"
                              }`}
                            >
                              {picked ? colIdx + 1 : ""}
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-2 text-[11px] text-grey-faint">{t("Skill order data unavailable.")}</p>
                )}
              </div>

              {/* Item Build Timeline */}
              <div className="border border-hex-line bg-hex-bg p-3 lg:col-span-2">
                <div className="mb-2.5 flex items-center justify-between border-b border-hex-line pb-1.5">
                  <span className="font-display text-[11px] uppercase tracking-client text-gold-2">
                    {t("Item build order")}
                  </span>
                  <span className="text-[11px] text-grey-faint">
                    {activePlayer?.gameName}
                    {activePlayer?.tagLine ? `#${activePlayer.tagLine}` : ""}
                  </span>
                </div>
                {hasTimeline ? (
                  <div className="flex flex-wrap items-center gap-y-2 gap-x-1.5">
                    {timelineGroups.map((grp, gi) => (
                      <div key={gi} className="flex items-center gap-1.5">
                        <div className="flex flex-col items-center gap-1 border border-hex-line bg-hex-black/50 px-1.5 py-1">
                          <div className="flex items-center gap-1">
                            {grp.items.map((itemId, ii) => {
                              const entry = itemsMap?.get(itemId);
                              return (
                                <span
                                  key={`${itemId}-${ii}`}
                                  title={entry?.name ?? `#${itemId}`}
                                  onContextMenu={(e) => openItemMenu(e, itemId, entry)}
                                  className="block h-[24px] w-[24px] shrink-0 cursor-context-menu border border-hex-line bg-hex-black"
                                >
                                  {entry && (
                                    <GameImage
                                      src={lcuAssetUrl(entry.iconPath)}
                                      alt={entry.name}
                                      className="h-full w-full"
                                    />
                                  )}
                                </span>
                              );
                            })}
                          </div>
                          <span className="text-[9px] tabular-nums text-grey-faint">{t("{n}m", { n: grp.minute })}</span>
                        </div>
                        {gi < timelineGroups.length - 1 && (
                          <ChevronRight size={12} className="shrink-0 text-grey-faint" />
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-2 text-[11px] text-grey-faint">{t("Item build timeline unavailable.")}</p>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}
      <LoadoutContextMenu menu={menu} onClose={() => setMenu(null)} />
    </div>
  );
}

function ScoreboardSkeleton() {
  return (
    <div className="relative flex min-h-[460px] flex-col gap-3 bg-hex-black/40 p-3">
      {[0, 1].map((ti) => (
        <div
          key={ti}
          className={`border border-hex-line border-l-[3px] bg-hex-bg ${
            ti === 0 ? "border-l-win/40" : "border-l-loss/40"
          }`}
        >
          <div
            className={`flex items-center justify-between border-b border-hex-line px-4 py-2 ${
              ti === 0 ? "bg-win/5" : "bg-loss/5"
            }`}
          >
            <div className="h-3.5 w-32 animate-pulse bg-hex-line/70" />
            <div className="flex gap-4">
              <div className="h-3 w-14 animate-pulse bg-hex-line/60" />
              <div className="h-3 w-12 animate-pulse bg-hex-line/60" />
              <div className="h-3 w-14 animate-pulse bg-hex-line/60" />
            </div>
          </div>
          <div className="px-4 pb-1 pt-2">
            <div className="h-2.5 w-full animate-pulse bg-hex-line/35" />
          </div>
          <div>
            {Array.from({ length: 5 }, (_, ri) => (
              <div
                key={ri}
                className="flex items-center justify-between gap-3 border-t border-hex-line/60 px-4 py-1.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="h-[34px] w-[34px] shrink-0 animate-pulse border border-hex-line bg-hex-raised" />
                  <div className="h-7 w-7 shrink-0 animate-pulse bg-hex-raised/80" />
                  <div className="flex flex-col gap-1.5">
                    <div className="h-3 w-28 animate-pulse bg-hex-line/70" />
                    <div className="h-2.5 w-16 animate-pulse bg-hex-line/45" />
                  </div>
                </div>
                <div className="hidden h-3 w-16 animate-pulse bg-hex-line/60 sm:block" />
                <div className="hidden h-3 w-20 animate-pulse bg-hex-line/50 sm:block" />
                <div className="hidden h-3 w-12 animate-pulse bg-hex-line/50 md:block" />
                <div className="flex gap-1">
                  {Array.from({ length: 6 }, (_, ii) => (
                    <div key={ii} className="h-5 w-5 animate-pulse border border-hex-line/50 bg-hex-black/70" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="flex items-center justify-center border border-hex-line bg-hex-black/85 p-3 shadow-lg">
          <Spinner size={20} />
        </div>
      </div>
    </div>
  );
}

export function GameDetailView({
  gameId,
  focusPuuid,
  expanded = true,
  onDetailLoaded,
}: {
  gameId: number;
  focusPuuid?: string;
  expanded?: boolean;
  onDetailLoaded?: () => void;
}) {
  const connected = useIsConnected();
  const [game, setGame] = useState<MatchDetail | null>(() => getCachedMatchDetail(gameId));
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"scoreboard" | "build">("scoreboard");
  const champs = useChampions();

  useEffect(() => {
    setDetailTab("scoreboard");
  }, [gameId]);

  useEffect(() => {
    const cached = getCachedMatchDetail(gameId);
    setGame(cached);
    setError(null);
    setLoadingDetail(false);
    if (cached && hasFullDetailStats(cached)) {
      return;
    }
    if (!expanded) {
      return;
    }
    if (hasUggMatchMeta(gameId)) {
      let alive = true;
      setLoadingDetail(true);
      setError(null);
      void fetchUggMatchDetail(gameId)
        .then(async (full) => {
          if (!alive) return;
          if (full && hasFullDetailStats(full)) {
            setGame(full);
            onDetailLoaded?.();
            return;
          }
          if (connected) {
            const lcuDetail = await getMatchDetail(gameId).catch(() => null);
            if (!alive) return;
            if (lcuDetail && hasFullDetailStats(lcuDetail)) {
              setGame(lcuDetail);
              onDetailLoaded?.();
              return;
            }
          }
          if (full) {
            setGame(full);
            onDetailLoaded?.();
          } else if (cached) {
            setGame(cached);
          } else {
            setError(t("Match details unavailable."));
          }
        })
        .catch(async () => {
          if (!alive) return;
          if (connected) {
            const lcuDetail = await getMatchDetail(gameId).catch(() => null);
            if (!alive) return;
            if (lcuDetail) {
              setGame(lcuDetail);
              onDetailLoaded?.();
              return;
            }
          }
          if (cached) setGame(cached);
          else setError(t("Match details unavailable."));
        })
        .finally(() => alive && setLoadingDetail(false));
      return () => {
        alive = false;
      };
    }
    if (!connected) {
      if (cached) {
        setGame(cached);
        setError(null);
      } else {
        setError(t("Match details unavailable."));
      }
      return;
    }
    let alive = true;
    setLoadingDetail(true);
    getMatchDetail(gameId)
      .then((g) => {
        if (!alive) return;
        if (g) {
          setGame(g);
          onDetailLoaded?.();
        } else if (cached) {
          setGame(cached);
        } else {
          setError(t("Match details unavailable."));
        }
      })
      .catch((e) => {
        if (!alive) return;
        if (cached) setGame(cached);
        else setError(errorMessage(e));
      })
      .finally(() => alive && setLoadingDetail(false));
    return () => {
      alive = false;
    };
  }, [gameId, expanded, connected, onDetailLoaded]);

  if (error) return <div className="p-4"><InlineError message={error} /></div>;
  if (loadingDetail || !game) return <ScoreboardSkeleton />;

  const ident = new Map(game.participantIdentities.map((i) => [i.participantId, i.player]));
  const teams = [100, 200].map((t) => game.participants.filter((p) => p.teamId === t)).filter((team) => team.length > 0);
  const maxDmg = Math.max(1, ...game.participants.map((p) => p.stats.totalDamageDealtToChampions));
  const minutes = Math.max(1, game.gameDuration / 60);
  // ARAM and other modes have no vision score: hide the column instead of a row of zeros.
  const hasVision = game.participants.some((p) => p.stats.visionScore > 0);
  const hasFull = hasFullDetailStats(game);
  const hasDeepDive =
    hasUggMatchMeta(gameId) ||
    hasSgpRunes(gameId) ||
    game.participants.some((p) => (p.stats.augments?.length ?? 0) > 0) ||
    (!!game.platformId && gameId > 0);
  const runes = modeHasRunes(game.queueId, game.gameMode);
  const cols = detailCols(hasVision);

  return (
    <div className="flex flex-col gap-3 bg-hex-black/40 p-3">
      {hasDeepDive && (
        <div className="flex items-center gap-1 border-b border-hex-line pb-2">
          <button
            type="button"
            onClick={() => setDetailTab("scoreboard")}
            className={`border px-3 py-1 font-display text-[11px] uppercase tracking-client transition-colors ${
              detailTab === "scoreboard"
                ? "border-gold-3 bg-gold-6/60 text-gold-1"
                : "border-hex-line bg-hex-bg text-grey-2 hover:text-gold-1"
            }`}
          >
            {t("Scoreboard")}
          </button>
          <button
            type="button"
            onClick={() => setDetailTab("build")}
            className={`border px-3 py-1 font-display text-[11px] uppercase tracking-client transition-colors ${
              detailTab === "build"
                ? "border-gold-3 bg-gold-6/60 text-gold-1"
                : "border-hex-line bg-hex-bg text-grey-2 hover:text-gold-1"
            }`}
          >
            {runes ? t("Build & runes") : t("Build")}
          </button>
        </div>
      )}

      <FadeSwitch id={hasDeepDive ? detailTab : "scoreboard"} className="flex flex-col gap-3">
        {detailTab === "build" && hasDeepDive ? (
          <BuildDeepDivePanel gameId={gameId} game={game} focusPuuid={focusPuuid} />
        ) : (
          <>
          {!hasFull && (
            <Notice>
              {t("Detailed 10-player stats for this older match were not archived by external providers.")}
            </Notice>
          )}
          {teams.map((team, ti) => {
        const won = team[0]?.stats.win;
        const sum = (f: (p: (typeof team)[number]) => number) => team.reduce((a, p) => a + f(p), 0);
        const kills = sum((p) => p.stats.kills);
        const deaths = sum((p) => p.stats.deaths);
        const assists = sum((p) => p.stats.assists);
        return (
          <div key={ti} className={`border border-hex-line border-l-[3px] bg-hex-bg ${won ? "border-l-win" : "border-l-loss"}`}>
            <div className={`flex items-center justify-between gap-4 border-b border-hex-line px-4 py-2 ${won ? "bg-win/5" : "bg-loss/5"}`}>
              <span className={`font-display text-[12px] font-bold uppercase tracking-client ${won ? "text-win" : "text-loss"}`}>
                {won ? t("Victory") : t("Defeat")}
                <span className="ml-2 text-grey-faint">· {team[0]?.teamId === 100 ? t("Blue side") : t("Red side")}</span>
              </span>
              <span className="flex gap-5 text-[11px] tabular-nums text-grey-muted">
                <span>
                  <span className="text-gold-1">{kills}</span> / <span className="text-loss">{deaths}</span> / {assists}
                </span>
                <span>{t("{n} gold", { n: t("{n}k", { n: formatDecimal(sum((p) => p.stats.goldEarned) / 1000, 1) }) })}</span>
                <span>{t("{n} damage", { n: t("{n}k", { n: formatDecimal(sum((p) => p.stats.totalDamageDealtToChampions) / 1000, 1) }) })}</span>
              </span>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[600px]">
                <div className={`${cols} px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-client text-grey-2`}>
                  <span>{t("Player")}</span>
                  <span className="text-center">KDA</span>
                  <span>{t("Damage")}</span>
                  <span className="text-right">{t("CS · Gold")}</span>
                  {hasVision && <span className="text-right">{t("Vision")}</span>}
                  <span>{t("Items")}</span>
                </div>
                {team.map((p) => {
                  const who = ident.get(p.participantId);
                  const focus = !!focusPuuid && who?.puuid === focusPuuid;
                  const s = p.stats;
                  const champName = champs?.get(p.championId)?.name;
                  const hasStats =
                    s.kills + s.deaths + s.assists + s.goldEarned + s.totalDamageDealtToChampions > 0 || s.champLevel > 0;
                  return (
                    <div
                      key={p.participantId}
                      className={`${cols} border-t border-hex-line/60 border-l-2 px-4 py-1.5 ${
                        focus ? "border-l-gold-2 bg-gold-6/45" : "border-l-transparent"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="relative shrink-0">
                          <ChampionIcon id={p.championId} size={34} />
                          {s.champLevel > 0 && (
                            <span className="absolute -bottom-1 -right-1 min-w-[16px] bg-hex-black px-0.5 text-center text-[9px] leading-[14px] text-gold-2 ring-1 ring-hex-line">{s.champLevel}</span>
                          )}
                        </div>
                        <SpellsRunes runes={runes} stats={s} spell1Id={p.spell1Id} spell2Id={p.spell2Id} />
                        <div className="min-w-0">
                          <div title={who?.gameName ? `${who.gameName}${who.tagLine ? `#${who.tagLine}` : ""}` : undefined} className={`truncate text-[12px] ${focus ? "text-gold-1" : "text-grey-1"}`}>
                            <PlayerName gameName={who?.gameName} tagLine={who?.tagLine} puuid={who?.puuid} className="hover:text-gold-1">
                              {who?.gameName || t("Player")}
                              {who?.tagLine && <span className="text-grey-2">#{who.tagLine}</span>}
                            </PlayerName>
                          </div>
                          <div className="truncate text-[11px] text-grey-faint">{champName ?? ""}</div>
                        </div>
                      </div>
                      <div className="text-center tabular-nums">
                        {hasStats ? (
                          <>
                            <div className="whitespace-nowrap text-[12px] text-gold-1">
                              {s.kills} / <span className="text-loss">{s.deaths}</span> / {s.assists}
                            </div>
                            <div className="text-[10px] text-grey-faint">{kda(s.kills, s.deaths, s.assists)}</div>
                          </>
                        ) : (
                          <span className="text-[11px] text-grey-faint">—</span>
                        )}
                      </div>
                      <div className="tabular-nums">
                        {hasStats ? (
                          <>
                            {s.totalDamageDealtToChampions > 0 && s.totalDamageDealtToChampions >= maxDmg ? (
                              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#f5d68a]" title={t("Most damage in the match")}>
                                <Star size={11} className="shrink-0 fill-[#f5d68a] text-[#f5d68a]" />
                                {formatNumber(s.totalDamageDealtToChampions)}
                              </div>
                            ) : (
                              <div className="text-[11px] text-grey-muted">{formatNumber(s.totalDamageDealtToChampions)}</div>
                            )}
                            <div className="mt-1 h-1 bg-hex-black">
                              <div
                                className={`h-full ${s.totalDamageDealtToChampions >= maxDmg ? "bg-[#f5d68a]" : "bg-loss/80"}`}
                                style={{ width: `${(s.totalDamageDealtToChampions / maxDmg) * 100}%` }}
                              />
                            </div>
                          </>
                        ) : (
                          <span className="text-[11px] text-grey-faint">—</span>
                        )}
                      </div>
                      <div className="text-right text-[11px] tabular-nums text-grey-muted" title={hasStats ? t("{n}/min", { n: formatDecimal(cs(s) / minutes, 1) }) : undefined}>
                        {hasStats ? (
                          <>
                            {cs(s)}
                            <div className="text-[10px] text-gold-3">{t("{n}k", { n: formatDecimal(s.goldEarned / 1000, 1) })}</div>
                          </>
                        ) : (
                          "—"
                        )}
                      </div>
                      {hasVision && <div className="text-right text-[11px] tabular-nums text-grey-muted">{hasStats ? s.visionScore : "—"}</div>}
                      <Items stats={s} size={20} shopId={matchQueueToShopId(game.queueId, game.gameMode)} />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
          </>
        )}
      </FadeSwitch>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* List with filters                                                 */
/* ---------------------------------------------------------------- */

type Result = "all" | "win" | "loss";

function MatchListSkeleton({ reduceMotion }: { reduceMotion: boolean }) {
  const pulse = reduceMotion ? "" : "animate-pulse";
  return (
    <div className="divide-y divide-hex-line">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="border-l-[3px] border-l-hex-line px-4 py-3">
          <div className={`mb-2.5 h-3 w-48 bg-hex-line/60 ${pulse}`} />
          <div className="flex items-center gap-4">
            <div className="flex flex-1 flex-col gap-2.5">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <div className={`h-14 w-14 border border-hex-line bg-hex-raised ${pulse}`} />
                  <div className="grid grid-cols-2 gap-0.5">
                    {[0, 1, 2, 3].map((k) => (
                      <div key={k} className={`h-[26px] w-[26px] bg-hex-raised/80 ${pulse}`} />
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className={`h-4 w-20 bg-hex-line/70 ${pulse}`} />
                  <div className={`h-3 w-14 bg-hex-line/45 ${pulse}`} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className={`h-3 w-12 bg-hex-line/60 ${pulse}`} />
                  <div className={`h-2.5 w-10 bg-hex-line/45 ${pulse}`} />
                </div>
              </div>
              <div className="flex items-center gap-1">
                {Array.from({ length: 7 }, (_, j) => (
                  <div key={j} className={`h-7 w-7 border border-hex-line/50 bg-hex-black/70 ${j === 6 ? "ml-1 rounded-full" : ""} ${pulse}`} />
                ))}
              </div>
            </div>
            <div className="hidden grid-cols-2 gap-x-3 gap-y-1 border-l border-hex-line/60 pl-4 xl:grid">
              {Array.from({ length: 10 }, (_, ri) => (
                <div key={ri} className={`h-3.5 w-24 bg-hex-line/35 ${pulse}`} />
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The nearest ancestor that scrolls vertically (the page's content area). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

const scrollMatchIntoView = (gameId: number, reduceMotion: boolean) => glideTo(() => document.getElementById(`match-${gameId}`), reduceMotion);

/**
 * Brings an element (an opened match, the list) to the top of the view with a little room above it, in one smooth
 * glide that keeps re-measuring while the rows around it settle (another match closing above it,
 * panels easing to a new height, the match itself opening). With reduced motion it jumps there
 * and corrects until it stays put.
 */
function glideTo(find: () => HTMLElement | null | undefined, reduceMotion: boolean) {
  const target = () => {
    const el = find();
    const box = el && scrollParent(el);
    if (!el || !box) return null;
    // Room for the page's sticky filter bar, so the match's first line isn't under it.
    const bar = box.querySelector<HTMLElement>("[data-sticky-bar]");
    const gap = 20 + (bar ? bar.getBoundingClientRect().height : 0);
    return { box, delta: el.getBoundingClientRect().top - box.getBoundingClientRect().top - gap };
  };
  // Rows not drawn yet only have an estimated height, so a long jump lands near the match rather
  // than on it. Once the smooth scroll ends (rows there are drawn now), measure again and correct,
  // until it stays put.
  let fixes = 0;
  const settle = () => {
    const t = target();
    if (!t || Math.abs(t.delta) < 3 || fixes++ >= 5) return;
    t.box.scrollTo({ top: t.box.scrollTop + t.delta, behavior: "auto" });
    requestAnimationFrame(() => requestAnimationFrame(settle));
  };
  window.setTimeout(() => {
    const first = target();
    if (!first) return;
    if (reduceMotion) {
      if (Math.abs(first.delta) < 3) return;
      first.box.scrollTo({ top: first.box.scrollTop + first.delta, behavior: "auto" });
      requestAnimationFrame(() => requestAnimationFrame(settle));
      return;
    }
    // One glide, re-aimed every frame: the match's place is measured again as rows above it are
    // drawn and it finishes opening, so the scroll bends toward the true spot instead of landing
    // on an estimate and jumping to the right one at the end.
    const box = first.box;
    const start = box.scrollTop;
    const dur = Math.min(900, Math.max(380, Math.abs(first.delta) * 0.3));
    const began = performance.now();
    let follow = 0;
    let still = 0;
    let stopped = false;
    // The user's own scrolling wins.
    const stop = () => {
      stopped = true;
      box.removeEventListener("wheel", stop);
      box.removeEventListener("pointerdown", stop);
      box.removeEventListener("keydown", stop);
    };
    box.addEventListener("wheel", stop, { passive: true });
    box.addEventListener("pointerdown", stop);
    box.addEventListener("keydown", stop);
    const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    const step = (now: number) => {
      if (stopped) return;
      const t = target();
      if (!t) return stop();
      const p = Math.min(1, (now - began) / dur);
      if (p < 1) {
        const goal = box.scrollTop + t.delta;
        box.scrollTop = start + (goal - start) * ease(p);
      } else {
        // Arrived: if the spot still moves (the match easing open), glide onto it for a moment.
        if (Math.abs(t.delta) < 1) still++;
        else {
          still = 0;
          const before = box.scrollTop;
          box.scrollTop = before + t.delta * 0.3;
          if (box.scrollTop === before) still++; // at the end of the page: nowhere further to go
        }
        if (still > 6 || ++follow > 90) return stop();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, 320);
}

/** Rows drawn with the list; the others when they come near (hooks/useNear). */
const FIRST_ROWS = 8;
/** What a row not drawn yet takes: about what most take once they are. */
const ROW_H = 150;

const BADGE_TONE: Record<TagTone, string> = {
  good: "border-[#7fe39a]/45 bg-[#7fe39a]/10 text-[#7fe39a]",
  warn: "border-[#f3a15a]/45 bg-[#f3a15a]/10 text-[#f3a15a]",
  bad: "border-loss/45 bg-loss/10 text-loss",
  info: "border-win/45 bg-win/10 text-win",
};

interface RowProps {
  g: MatchGame;
  first: boolean;
  delay: number;
  expanded: boolean;
  onToggle: (gameId: number) => void;
  /** The match's details once loaded: a row redraws when its own arrive, not when any do. */
  detail: MatchDetail | null;
  focusPuuid?: string;
  queue: string;
  champion: string;
  /** What a ranked match did to the rank, when it is known. */
  lp?: LpTimelineEntry;
  /** Set where the match has a replay to watch. */
  replay: ReplayConfiguration | null;
  reduceMotion: boolean;
  onDetailLoaded: () => void;
}

/** A row's place in the list. A season can list hundreds: its content waits until it is near. */
const MatchRow = memo(function MatchRow(props: RowProps) {
  const [box, near] = useNear<HTMLDivElement>(props.first || props.expanded);
  return near ? <MatchRowContent {...props} /> : <div ref={box} id={`match-${props.g.gameId}`} className="scroll-mt-4 border-b border-hex-line last:border-b-0" style={{ height: ROW_H }} />;
});

function MatchRowContent({ g, delay, expanded, onToggle, detail, focusPuuid, queue, champion, lp, replay, reduceMotion, onDetailLoaded }: RowProps) {
  const p = g.participants[0]!;
  const s = p.stats;
  const remake = isRemake(g);
  const insights = computeGameInsights(g, detail, focusPuuid);
  const hasItems = !!(s.item0 || s.item1 || s.item2 || s.item3 || s.item4 || s.item5 || s.item6);
  const blueTeam = detail ? detail.participants.filter((x) => x.teamId === 100).slice(0, 5) : [];
  const redTeam = detail ? detail.participants.filter((x) => x.teamId === 200).slice(0, 5) : [];
  const identMap = detail ? new Map(detail.participantIdentities.map((x) => [x.participantId, x.player])) : null;

  return (
    <div
      id={`match-${g.gameId}`}
      className="scroll-mt-4 border-b border-hex-line last:border-b-0"
      // Rows off screen skip layout and paint until scrolled near: a season can list hundreds.
      style={expanded ? undefined : { contentVisibility: "auto", containIntrinsicSize: "auto 150px" }}
    >
      <Reveal delay={delay}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onToggle(g.gameId)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle(g.gameId);
          }
        }}
        className={`cursor-pointer border-l-[3px] px-4 py-2.5 text-left transition-colors hover:bg-hex-raised/50 ${
          remake ? "border-l-grey-2" : s.win ? "border-l-win" : "border-l-loss"
        } ${expanded ? "bg-hex-raised/40" : ""}`}
      >
        {/* Top meta bar (Result · Mode · Duration · Time ago · Date) */}
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className={`font-display text-[12px] font-bold uppercase tracking-client ${remake ? "text-grey-1" : s.win ? "text-win" : "text-loss"}`}>
              {remake ? t("Remake") : s.win ? t("Victory") : t("Defeat")}
            </span>
            <span className="text-grey-3">·</span>
            <span className="text-grey-1">{queue}</span>
            <span className="text-grey-3">·</span>
            {lp && !remake && (
              <>
                {lp.lpDelta !== undefined && <span className={`font-bold tabular-nums ${lp.lpDelta > 0 ? "text-win" : "text-loss"}`}>{`${lp.lpDelta > 0 ? "+" : ""}${lp.lpDelta} LP`}</span>}
                {lp.promotedTo && <span className="text-gold-2">{t("Up to {rank}", { rank: formatRank(lp.promotedTo.tier, lp.promotedTo.division) })}</span>}
                <span className="text-grey-3">·</span>
              </>
            )}
            <span className="text-grey-faint">{duration(g.gameDuration)}</span>
            {g.gameCreation > 0 && (
              <>
                <span className="text-grey-3">·</span>
                <span className="text-grey-faint">{timeAgo(g.gameCreation)}</span>
                <span className="text-grey-3">·</span>
                <span className="text-grey-faint">
                  {new Intl.DateTimeFormat(localeTag(), { dateStyle: "medium", timeStyle: "short" }).format(
                    new Date(g.gameCreation),
                  )}
                </span>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {replay && <ReplayButton game={g} config={replay} />}
            <ChevronDown size={14} className={`shrink-0 text-grey-2 ${reduceMotion ? "" : "transition-transform duration-200"} ${expanded ? "rotate-180" : ""}`} />
          </div>
        </div>
        {/* Main body: Left showcase (Tier 1: Champ + Stats, Tier 2: Items + Badges) | Right: 5v5 Rosters */}
        <div className="flex items-center gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            {/* Tier 1: Champion, Spells/Runes & Core Stats */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:flex-nowrap">
              <div className="flex shrink-0 items-center gap-2">
                <div className="relative h-14 w-14 shrink-0 self-start">
                  {/* The champion opens its card on the champion's card (the row itself expands the match). */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openChampion(p.championId);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    title={t("{name}: open the champion's card", { name: champion })}
                    className="block transition-[filter] hover:brightness-125"
                  >
                    <ChampionIcon id={p.championId} size={56} />
                  </button>
                  {s.champLevel > 0 && (
                    <span className="absolute -bottom-1 -right-1 min-w-[18px] bg-hex-black px-1 text-center text-[10px] leading-[16px] text-gold-2 ring-1 ring-hex-line">
                      {s.champLevel}
                    </span>
                  )}
                </div>
                <SpellsRunes runes={modeHasRunes(g.queueId, g.gameMode)} stats={s} spell1Id={p.spell1Id} spell2Id={p.spell2Id} size={26} />
              </div>
              <div className="min-w-[92px] shrink-0">
                <div className="whitespace-nowrap text-[15px] font-bold tabular-nums text-gold-1">
                  {s.kills} / <span className="text-loss">{s.deaths}</span> / {s.assists}
                </div>
                <div className="text-[11.5px] tabular-nums text-grey-faint">{kda(s.kills, s.deaths, s.assists)} KDA</div>
              </div>
              <div className="min-w-[66px] shrink-0 whitespace-nowrap text-[12.5px] tabular-nums text-grey-1">
                <div>{cs(s)} CS</div>
                <div className="text-[11px] text-grey-faint">{t("{n}/min", { n: formatDecimal(cs(s) / Math.max(1, g.gameDuration / 60), 1) })}</div>
              </div>
              <div className="min-w-[58px] shrink-0 whitespace-nowrap text-[12.5px] tabular-nums">
                {insights.killParticipation !== null ? (
                  <>
                    <div className="font-semibold text-gold-1">{formatPercent(insights.killParticipation)}</div>
                    <div className="text-[10.5px] text-grey-faint">{t("Kills P.")}</div>
                  </>
                ) : (
                  <>
                    <div className="text-grey-muted">{t("{n}k dmg", { n: formatDecimal(s.totalDamageDealtToChampions / 1000, 1) })}</div>
                    <div className="text-[11px] text-grey-faint">{t("{n} vision", { n: s.visionScore })}</div>
                  </>
                )}
              </div>
              {insights.killParticipation !== null && (s.totalDamageDealtToChampions > 0 || s.goldEarned > 0) && (
                <div className="hidden min-w-[68px] shrink-0 whitespace-nowrap text-[12px] tabular-nums 2xl:block">
                  <div className="text-grey-1">{t("{n}k dmg", { n: formatDecimal(s.totalDamageDealtToChampions / 1000, 1) })}</div>
                  <div className="text-[11px] text-gold-3">{t("{n} gold", { n: t("{n}k", { n: formatDecimal(s.goldEarned / 1000, 1) }) })}</div>
                </div>
              )}
            </div>
            {/* Tier 2: Larger Items & Per-Match Badges */}
            {(hasItems || insights.badges.length > 0) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {hasItems && (
                  <div className="shrink-0">
                    <Items stats={s} size={28} shopId={matchQueueToShopId(g.queueId, g.gameMode)} />
                  </div>
                )}
                {insights.badges.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {insights.badges.map((b) => (
                      <span key={b.id} className={`border px-2 py-0.5 text-[10.5px] font-medium leading-none ${BADGE_TONE[b.tone]}`}>
                        {t(b.labelKey, b.params)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          {detail && blueTeam.length > 0 && redTeam.length > 0 && identMap && (
            <div
              className="hidden shrink-0 grid-cols-[minmax(0,132px)_minmax(0,132px)] gap-x-2 gap-y-0.5 border-l border-hex-line/70 pl-3 text-[11px] xl:grid 2xl:grid-cols-[minmax(0,144px)_minmax(0,144px)]"
              onClick={(e) => e.stopPropagation()}
            >
              {[blueTeam, redTeam].map((team, ti) => (
                <div key={ti} className="flex min-w-0 flex-col gap-0.5">
                  {team.map((tp) => {
                    const who = identMap.get(tp.participantId);
                    const isMe = !!focusPuuid && who?.puuid === focusPuuid;
                    return (
                      <div key={tp.participantId} className="flex min-w-0 items-center gap-1.5">
                        <ChampionIcon id={tp.championId} size={18} />
                        <PlayerName
                          gameName={who?.gameName}
                          tagLine={who?.tagLine}
                          puuid={who?.puuid}
                          className={`min-w-0 truncate leading-tight hover:text-gold-1 ${isMe ? "font-semibold text-gold-1" : "text-grey-faint"}`}
                        >
                          {who?.gameName || "—"}
                        </PlayerName>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <Collapse open={expanded}>
        <AutoHeight>
          <GameDetailView
            gameId={g.gameId}
            focusPuuid={focusPuuid}
            expanded={expanded}
            onDetailLoaded={onDetailLoaded}
          />
        </AutoHeight>
      </Collapse>
      </Reveal>
    </div>
  );
}

function MatchListView({
  games,
  loading,
  loadingMore,
  hasMore,
  error,
  onRefresh,
  onLoadMore,
  onCancelLoadMore,
  loadProgress,
  focusPuuid,
  source,
  sources,
  queueFilter: queueFilterProp = "all",
  sinceMs: sinceMsProp,
  focusRequest,
  onFocusHandled,
  lpTimeline,
}: {
  games: MatchGame[];
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  error: string | null;
  onRefresh?: () => void;
  onLoadMore?: (req: LoadMoreRequest) => void;
  onCancelLoadMore?: () => void;
  loadProgress?: LoadMoreProgress | null;
  focusPuuid?: string;
  source?: MatchSource;
  sources?: ServiceSource[];
  queueFilter?: QueueFilterId;
  sinceMs?: number;
  /** Expand and scroll to this match once it is loaded (a new `seq` asks again). */
  focusRequest?: MatchFocusRequest | null;
  /** It was: asked for no more, so coming back to the list doesn't open it again. */
  onFocusHandled?: () => void;
  /** The player's ranked matches with their LP (U.GG). */
  lpTimeline?: LpTimelineEntry[];
}) {
  const lpOf = useMemo(() => lpByGame(games, lpTimeline), [games, lpTimeline]);
  const champs = useChampions();
  const queueLabel = useQueueName();
  const reduceMotion = useReduceMotion();
  // Replays: asked once for the whole list; a row shows the button only for a match of the
  // client's patch and server.
  const { data: replayConfig } = useLcuQuery<ReplayConfiguration>("/lol-replays/v1/configuration", {
    refetchOn: ["/lol-replays/v1/configuration"],
  });
  const { data: clientRegion } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const replaysOn = !!replayConfig?.isReplaysEnabled && !!replayConfig.isReplaysForMatchHistoryEnabled && !!clientRegion?.region;
  // The list re-renders every row when the dashboard's queue or scope changes: let that follow at
  // a lower priority so the tabs and panels above stay smooth.
  const queueFilter = useDeferredValue(queueFilterProp);
  const sinceProp = useDeferredValue(sinceMsProp);
  // Filters per player, so your own history and a looked-up player keep their own.
  const who = focusPuuid ?? "me";
  // The list's own date filter: matches from a picked day on (on top of the page's period).
  const [fromDay, setFromDay] = useSessionState<number | null>(`matches.${who}.from`, null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const dateRef = useRef<HTMLButtonElement>(null);
  const sinceMs = Math.max(sinceProp ?? 0, fromDay ?? 0) || undefined;
  // Queue filter key: queue id, plus ":c" for custom games of that queue.
  const [queue, setQueue] = useSessionState<string>(`matches.${who}.queue`, "all");
  const [result, setResult] = useSessionState<Result>(`matches.${who}.result`, "all");
  const [champ, setChamp] = useSessionState<number | "all">(`matches.${who}.champ`, "all");
  const [withPlayer, setWithPlayer] = useSessionState<string>(`matches.${who}.with`, "all");
  const [, setDetailRev] = useState(0);
  const bumpDetailRev = useCallback(() => setDetailRev((n) => n + 1), []);
  // The open match lives in navigation history (Back closes it) and is
  // remembered for this session, so it is still open when you come back.
  const [navOpen, setOpen] = useNavState<number | null | undefined>("match", undefined);
  const [lastOpen, setLastOpen] = useSessionState<number | null>(`matches.${who}.open`, null);
  const restored = useRef(false);
  useEffect(() => {
    if (!restored.current) {
      restored.current = true;
      if (navOpen === undefined && lastOpen !== null) return setOpen(lastOpen, { push: false });
    }
    setLastOpen(navOpen ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navOpen]);
  const open = navOpen ?? (restored.current ? null : lastOpen);

  // Stable, so a row redraws only for what is its own.
  const openNow = useRef({ open, setOpen });
  openNow.current = { open, setOpen };
  const toggle = useCallback((gameId: number) => openNow.current.setOpen(openNow.current.open === gameId ? null : gameId), []);

  // Opened from another page: expand that match and scroll it into view.
  const focusGameId = useNav((s) => s.focusGameId);
  useEffect(() => {
    if (!focusGameId || !games.some((g) => g.gameId === focusGameId)) return;
    setOpen(focusGameId, { push: false });
    useNav.getState().clearFocus();
    scrollMatchIntoView(focusGameId, reduceMotion);
  }, [focusGameId, games]);

  // Opened for your matches with one champion (lib/links.ts): the page starts at its top, so the
  // list comes into view once it has matches. Not when that was asked for a while ago.
  const [show, setShow] = useSessionState<number>(`matches.${who}.show`, 0);
  const loaded = games.length > 0;
  useEffect(() => {
    if (!show || !loaded) return;
    setShow(0);
    if (Date.now() - show < 30_000) glideTo(() => dateRef.current?.closest("section"), reduceMotion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, loaded]);

  // Asked to show one match (e.g. a record in the mode overview): once it is in the list, clear any
  // filter that hides it, expand it and scroll to it.
  const handledFocus = useRef(0);
  useEffect(() => {
    if (!focusRequest || focusRequest.seq === handledFocus.current) return;
    const g = focusRequest.game ? findSameMatch(games, focusRequest.game) : games.find((x) => x.gameId === focusRequest.gameId);
    if (!g) return;
    handledFocus.current = focusRequest.seq;
    onFocusHandled?.();
    const p = g.participants[0];
    if (queue !== "all" && queueKey(g) !== queue) setQueue("all");
    if (champ !== "all" && p?.championId !== champ) setChamp("all");
    if (result !== "all") setResult("all");
    if (withPlayer !== "all") setWithPlayer("all");
    setOpen(g.gameId);
    scrollMatchIntoView(g.gameId, reduceMotion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest, games]);

  const queues = useMemo(
    () => [...new Map(games.map((g) => [queueKey(g), queueLabel(g.queueId, g.gameMode, g.gameType)])).entries()],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [games, queueLabel],
  );
  // The chosen champion stays in the box even before one of its games is loaded (a link from
  // the champion's card filters the list to a champion not among the latest games).
  const champIds = useMemo(() => {
    const ids = [...new Set(games.map((g) => g.participants[0]?.championId ?? 0))].filter(Boolean);
    return champ !== "all" && !ids.includes(champ) ? [champ, ...ids] : ids;
  }, [games, champ]);

  // Teammates/players seen in >=2 cached games (League of Graphs "With everybody" filter).
  const familiarPlayers = useMemo(() => {
    const nameToReal = new Map<string, string>();
    let focusKey = "";
    for (const g of games) {
      const d = getCachedMatchDetail(g.gameId);
      if (!d) continue;
      for (const id of d.participantIdentities) {
        const p = id.player;
        if (!p.gameName) continue;
        const nKey = `${p.gameName.trim().toLowerCase()}#${(p.tagLine || "").trim().toLowerCase()}`;
        if (p.puuid === focusPuuid) focusKey = nKey;
        else if (p.puuid && !p.puuid.startsWith("ext:")) nameToReal.set(nKey, p.puuid);
      }
    }
    const counts = new Map<string, { label: string; count: number; matchKeys: Set<string> }>();
    for (const g of games) {
      const d = getCachedMatchDetail(g.gameId);
      if (!d) continue;
      for (const id of d.participantIdentities) {
        const p = id.player;
        if (!p.puuid || p.puuid === focusPuuid || !p.gameName) continue;
        const nKey = `${p.gameName.trim().toLowerCase()}#${(p.tagLine || "").trim().toLowerCase()}`;
        if (focusKey && nKey === focusKey) continue;
        const canonical = !p.puuid.startsWith("ext:") ? p.puuid : (nameToReal.get(nKey) ?? p.puuid);
        const label = p.tagLine ? `${p.gameName}#${p.tagLine}` : p.gameName;
        const cur = counts.get(canonical);
        if (cur) {
          cur.count++;
          cur.matchKeys.add(p.puuid);
          cur.matchKeys.add(nKey);
        } else {
          counts.set(canonical, { label, count: 1, matchKeys: new Set([canonical, p.puuid, nKey]) });
        }
      }
    }
    return [...counts.entries()]
      .filter(([, v]) => v.count >= 2)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 20);
  }, [games, focusPuuid]);

  const withPlayerKeys = useMemo(() => {
    if (withPlayer === "all") return null;
    return familiarPlayers.find(([k]) => k === withPlayer)?.[1].matchKeys ?? new Set([withPlayer]);
  }, [withPlayer, familiarPlayers]);

  const passesFilter = (g: MatchGame) => {
    const p = g.participants[0];
    if (!p) return false;
    if (sinceMs && g.gameCreation > 0 && g.gameCreation < sinceMs) return false;
    if (queue !== "all" && queueKey(g) !== queue) return false;
    if (queue === "all" && queueFilter !== "all" && !matchesQueueFilter(g, queueFilter)) return false;
    if (champ !== "all" && p.championId !== champ) return false;
    if (result === "win" && (!p.stats.win || isRemake(g))) return false;
    if (result === "loss" && (p.stats.win || isRemake(g))) return false;
    if (withPlayerKeys) {
      const d = getCachedMatchDetail(g.gameId);
      if (
        !d ||
        !d.participantIdentities.some((x) => {
          const pl = x.player;
          const nKey = `${(pl.gameName || "").trim().toLowerCase()}#${(pl.tagLine || "").trim().toLowerCase()}`;
          return (pl.puuid && withPlayerKeys.has(pl.puuid)) || withPlayerKeys.has(nKey);
        })
      ) {
        return false;
      }
    }
    return true;
  };
  const filtered = games.filter(passesFilter);
  // In the last-30-days view, once a game older than the window is loaded every game of the
  // window is already listed: loading more could never add a row.
  const oldestLoaded = games.reduce((m, g) => (g.gameCreation > 0 && g.gameCreation < m ? g.gameCreation : m), Number.POSITIVE_INFINITY);
  const windowComplete = !!sinceMs && oldestLoaded < sinceMs;
  const [confirmLoadAll, setConfirmLoadAll] = useState(false);
  const requestMore = (want: number | "all") => onLoadMore?.({ want, matches: passesFilter });
  // A champion filter with none of its games loaded yet: load more for it, once per champion.
  const autoChampFor = useRef<number | "all">("all");
  const filteredCount = filtered.length;
  useEffect(() => {
    if (champ === "all") {
      autoChampFor.current = "all";
      return;
    }
    if (filteredCount > 0 || !hasMore || !onLoadMore || loading || loadingMore || autoChampFor.current === champ) return;
    autoChampFor.current = champ;
    onLoadMore({ want: 20, matches: passesFilter });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [champ, filteredCount, hasMore, loading, loadingMore]);
  // A picked day older than the loaded games: page back until it, once per pick.
  const autoLoadedFor = useRef<number | null>(null);
  const needsOlder = !!fromDay && !!hasMore && !!onLoadMore && oldestLoaded > fromDay;
  useEffect(() => {
    if (!fromDay) autoLoadedFor.current = null;
    if (!needsOlder || loading || loadingMore || autoLoadedFor.current === fromDay) return;
    autoLoadedFor.current = fromDay;
    onLoadMore?.({ want: "all", matches: passesFilter, until: fromDay! });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsOlder, fromDay, loading, loadingMore]);
  const dayFmt = useMemo(() => new Intl.DateTimeFormat(localeTag(), { day: "numeric", month: "short", year: "numeric" }), []);

  const activeSources: ServiceSource[] =
    sources && sources.length > 0
      ? sources
      : source && source !== "external"
        ? ["client"]
        : [];
  const sourceLabel = activeSources
    .map((s) => (s === "client" ? t("Client") : s === "opgg" ? "OP.GG" : "U.GG"))
    .join(" + ");

  return (
    <Panel
      title={t("Match history")}
      bodyClassName="p-0"
      actions={
        <div className="flex items-center gap-2">
          <span className={`inline-flex h-6 items-center border text-[10.5px] transition-colors ${fromDay ? "border-gold-4/70 bg-gold-6/30 text-gold-2" : "border-hex-line text-grey-1"}`}>
            <button
              ref={dateRef}
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              aria-expanded={pickerOpen}
              title={t("Show matches from a date")}
              className="inline-flex h-full items-center gap-1.5 px-2 hover:text-gold-1"
            >
              <CalendarDays size={11} />
              {fromDay ? t("Since {date}", { date: dayFmt.format(new Date(fromDay)) }) : t("Filter by date")}
            </button>
            {fromDay && (
              <button
                type="button"
                onClick={() => setFromDay(null)}
                aria-label={t("Clear date")}
                title={t("Clear date")}
                className="inline-flex h-full items-center border-l border-gold-4/40 px-1.5 hover:text-gold-1"
              >
                <X size={11} />
              </button>
            )}
          </span>
          <ToolbarPopover open={pickerOpen} anchorRef={dateRef} onClose={() => setPickerOpen(false)} className="w-64">
            <div className="border-b border-hex-line px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-gold-3">
              {t("Show matches since")}
            </div>
            <DatePicker
              value={fromDay}
              onChange={(day) => {
                setFromDay(day);
                setPickerOpen(false);
              }}
            />
            <div className="border-t border-hex-line px-3 py-2 text-[10.5px] leading-snug text-grey-faint">
              {t("The client keeps about two years of matches; OP.GG and U.GG keep what they saved.")}
            </div>
          </ToolbarPopover>
          {sourceLabel && (
            <span className="lol-chip text-[10px]">
              {sourceLabel}
            </span>
          )}
          {onRefresh && (
            <button className="text-grey-2 hover:text-gold-1" onClick={onRefresh} aria-label={t("Refresh")}>
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            </button>
          )}
        </div>
      }
    >
      <div className={`grid grid-cols-2 gap-2 border-b border-hex-line p-3 ${familiarPlayers.length > 0 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
        <Select
          size="sm"
          className="w-full"
          value={queue}
          onChange={setQueue}
          options={[
            { value: "all", label: queueFilter !== "all" ? t(FILTER_LABEL[queueFilter] ?? "All queues") : t("All queues") },
            ...queues.map(([id, name]) => ({ value: id, label: name })),
          ]}
        />
        <Select
          size="sm"
          className="w-full"
          value={champ === "all" ? "all" : String(champ)}
          onChange={(v) => setChamp(v === "all" ? "all" : Number(v))}
          options={[
            { value: "all", label: t("All champions") },
            ...champIds
              .map((id) => ({ value: String(id), label: champs?.get(id)?.name ?? `#${id}` }))
              .sort((a, b) => a.label.localeCompare(b.label, localeTag())),
          ]}
        />
        <Select
          size="sm"
          className="w-full"
          value={result}
          onChange={(v) => setResult(v as Result)}
          options={[
            { value: "all", label: t("Any result") },
            { value: "win", label: t("Wins") },
            { value: "loss", label: t("Losses") },
          ]}
        />
        {familiarPlayers.length > 0 && (
          <Select
            size="sm"
            className="w-full"
            value={withPlayer}
            onChange={setWithPlayer}
            options={[
              { value: "all", label: t("With everybody") },
              ...familiarPlayers.map(([puuid, info]) => ({ value: puuid, label: `${info.label} (${info.count})` })),
            ]}
          />
        )}
      </div>

      {error && <div className="p-4"><InlineError message={error} /></div>}
      {!error && loading && games.length === 0 && <MatchListSkeleton reduceMotion={reduceMotion} />}
      {!error && !loading && filtered.length === 0 && <div className="p-6 text-center text-[12px] text-grey-faint">{t("No matches.")}</div>}

      <FadeSwitch id={`${games.length > 0 ? "ready" : "empty"}:${queueFilter}:${queue}:${String(champ)}:${result}:${withPlayer}`}>
      {filtered.map((g, idx) => (
        <MatchRow
          key={g.gameId}
          g={g}
          first={idx < FIRST_ROWS}
          delay={idx < 8 ? idx * 0.02 : 0}
          expanded={open === g.gameId}
          onToggle={toggle}
          detail={getCachedMatchDetail(g.gameId)}
          focusPuuid={focusPuuid}
          queue={queueLabel(g.queueId, g.gameMode, g.gameType)}
          champion={champs?.get(g.participants[0]!.championId)?.name ?? ""}
          lp={lpOf.get(g.gameId)}
          replay={replaysOn && regionOf(g.platformId) === clientRegion!.region.toUpperCase() && replayEligible(g, replayConfig!.gameVersion) ? replayConfig! : null}
          reduceMotion={reduceMotion}
          onDetailLoaded={bumpDetailRev}
        />
      ))}
      </FadeSwitch>
      {hasMore && onLoadMore && !windowComplete && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-hex-line p-3">
          {loadingMore ? (
            <>
              <span className="flex min-w-[180px] items-center justify-center gap-2 text-[12px] text-grey-muted">
                <Spinner size={12} />
                {!loadProgress
                  ? t("Loading games…")
                  : loadProgress.all
                    ? t("Loading all games… (+{n})", { n: loadProgress.added })
                    : t("Loading games… (+{n})", { n: loadProgress.added })}
              </span>
              {onCancelLoadMore && loadProgress && (
                <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={onCancelLoadMore}>
                  {t("Stop")}
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" className="lol-btn-ghost lol-btn-sm min-w-[180px]" onClick={() => requestMore(LOAD_MORE_COUNT)}>
                {t("Load more games (+{n})", { n: LOAD_MORE_COUNT })}
              </button>
              <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => setConfirmLoadAll(true)}>
                {t("Load all")}
              </button>
            </>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmLoadAll}
        title={t("Load all games?")}
        confirmLabel={t("Load all")}
        onCancel={() => setConfirmLoadAll(false)}
        onConfirm={() => {
          setConfirmLoadAll(false);
          requestMore("all");
        }}
      >
        {t(
          "This pages through the player's whole match history. With a long history it can take several minutes and uses a lot of network, memory and CPU while it runs. You can stop it at any time; games loaded until then stay in the list.",
        )}
      </ConfirmDialog>
    </Panel>
  );
}

/** The page's queue filter as the list's queue box shows it. */
const FILTER_LABEL: Partial<Record<QueueFilterId, string>> = {
  solo: tk("Solo / Duo"),
  flex: tk("Flex 5v5"),
  normal: tk("Normal"),
  aram: tk("ARAM"),
  mayhem: tk("ARAM: Mayhem"),
  arena: tk("Arena"),
};

/**
 * Every row is rebuilt when the list renders, and the lookup page updates many times while a
 * season loads: the list redraws only when its own props change. Pass stable callbacks.
 */
export const MatchList = memo(MatchListView);
