import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { ToolbarPopover } from "@/components/Popover";
import { WhileShown } from "@/components/PageActive";
import { useNav, useNavState } from "@/stores/navigation";
import { ArrowLeft, Globe, History, RefreshCw, Star, UserRound, Users, X } from "lucide-react";
import { ScrollJumpButtons } from "./ScrollJump";
import { arrive, backTarget, type Visit } from "@/lib/lookupTrail";
import { SummonerIcon } from "@/components/league";
import { InlineError, Notice, PageHeader, Panel, Select, Spinner, Tabs } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useIsConnected } from "@/stores/connection";
import { PLATFORM_REGION } from "@/lib/riotIdSuggest";
import { findSeenPuuid, recordSeenPlayers, useSeenPlayers } from "@/lib/seenPlayers";
import { useFavorites } from "@/lib/playerFavorites";
import { matchesQueueFilter, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import { keepProfile, saveProfilePart } from "@/lib/profileStore";
import { loadPlayerSeasonDetails, matchDetailToSummary, peekSeasonDetails, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import { errorMessage } from "@/lib/format";
import { autoSyncExternalProfile, canonicalPlatform, fetchExternalMatchesFirstPage, fetchExternalMatchesNextPage, fetchExternalProfile, fetchExternalSeasonSummary, fetchProfileEnrichment, mergeRankedQueue, needsAutoSync, searchExternalPlayers, type AverageTierInfo, type ExternalProfile, type ExternalSearchHit, type SeasonSummary } from "@/lib/externalProfile";
import type { CurrentSummoner, MatchDetail, MatchGame, RegionLocale } from "@/lib/types";
import { GameDetailView, findSameMatch, loadUntilFor, MatchList, runLoadMore, historySnapshot, useMatchHistory, type LoadMoreProgress, type MatchFocusRequest, type LoadMoreRequest, type ServiceSource } from "@/features/matches/MatchList";
import { FadeSwitch, Pop, useReduceMotion } from "@/components/motion";
import { FrequentTeammates } from "./MatchAnalytics";
import { COMPARE_KEYS, ComparePage } from "./ComparePage";
import { TopPlayers } from "./TopPlayers";
import { PlayerAnalyticsDashboard, type StatsScope } from "./PlayerProfileWidgets";
import { useRecent, type RecentMeta } from "@/stores/lookupRecent";
import { RiotIdInput } from "./RiotIdInput";
import { t } from "@/i18n";
import { ProfileTools, type ToolPlayer } from "./ProfileTools";
import { getSessionValue, setSessionValue } from "@/stores/sessionState";
import { type CachedExtResult, EMPTY_LOADING_SNAP, EXT_RESULT_CACHE_TTL_MS, type Found, type ProfileEnrichment, THIRTY_DAYS_MS, enrichmentCache, extResultCache, extResultKey, forgetQueueSummaries, freshEnrichment, freshQueueSummary, isConnectedNow, keepWhileLoading, lookup, mapFilterToOpggGameType, mergeArchivedGames, openKeptProfile, parseMatchId, parseMultiRiotIds, parseRiotId, queueSummaryCache, teamOverviewCache, useAllHistory, useForcedRefresh, useLookupSession, useLpTimeline, useStableCallback, useStableList } from "@/features/lookup/page/lookupData";
import { PastNamesButton } from "@/features/lookup/page/PastNames";
import { PlayerStrip } from "@/features/lookup/page/PlayerStrip";
import { TeamOverview } from "@/features/lookup/page/TeamOverview";
import { DetailedSearch } from "@/features/lookup/page/DetailedSearch";

const NO_DETAILS: MatchDetail[] = [];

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
function PlayerResult({ found, region, refreshSeq = 0, onSelectPlayer, onCompare }: { found: Found; region: RegionLocale | undefined; refreshSeq?: number; onCompare: (p: ToolPlayer) => void; onSelectPlayer: (riotId: string, puuid?: string) => void }) {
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
  const onFocusHandled = useCallback(() => setMatchFocus(null), []);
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

  return (
    <WhileShown>
    <div className="flex flex-col gap-3">
      <PlayerStrip
        gameName={s.gameName}
        tagLine={s.tagLine}
        icon={s.profileIconId}
        level={s.summonerLevel}
        region={region?.region}
        platformId={effectivePlatform}
        splashSkinId={found.backgroundSkinId}
        solo={mergedSolo}
        flex={mergedFlex}
        recent={games}
        season={seasonGames.length > 0 ? seasonGames : games}
        soloPeak={enrichment?.currentSeasonHigh}
        flexPeak={enrichment?.flexSeasonHigh}
        queueFilter={queueFilter}
        onQueueFilter={setQueueFilter}
        beside={
          <>
            <FavoriteStarButton riotId={`${s.gameName}#${s.tagLine}`} puuid={found.puuid} platformId={effectivePlatform} profileIconId={s.profileIconId} />
            <PastNamesButton
              currentGameName={s.gameName}
              currentTagLine={s.tagLine}
              puuid={found.puuid}
              altPuuid={enrichment?.opggPuuid}
              platformId={effectivePlatform}
              externalNames={enrichment?.previousNames}
              games={games}
            />
          </>
        }
        chips={s.privacy === "PRIVATE" && <span className="lol-chip border-loss/50 text-loss">{t("Private profile")}</span>}
        tools={
          <ProfileTools
            player={{ puuid: found.puuid, gameName: s.gameName, tagLine: s.tagLine, platformId: effectivePlatform, icon: s.profileIconId, level: s.summonerLevel, solo: mergedSolo }}
            games={seasonGames.length > 0 ? seasonGames : games}
            loading={seasonSnapLive.loading}
            onCompare={onCompare}
          />
        }
      />
      <PlayerAnalyticsDashboard
        puuid={found.puuid}
        details={teammatePreloaded ?? NO_DETAILS}
        identity={seasonIdentity}
        matches={
          <MatchList
            focusRequest={matchFocus}
            onFocusHandled={onFocusHandled}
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
        }
        teammates={(onMore) => (
          <FrequentTeammates
            onMore={onMore}
            games={teammateGames}
            preloadedDetails={teammatePreloaded}
            loadingExternal={statsScope === "all" ? allBusy : seasonBusy}
            focusPuuid={found.puuid}
            altPuuid={seasonSnap.opggPuuid ?? enrichment?.opggPuuid}
            gameName={s.gameName}
            tagLine={s.tagLine}
            platform={platformId || fallbackRegion}
            onSelect={onSelectPlayer}
          />
        )}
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
        onSelectPlayer={onSelectPlayer}
        openingMatchId={matchFocus?.game && history.loadingMore && !findSameMatch(games, matchFocus.game) ? matchFocus.gameId : null}
      />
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
  onCompare,
  onProfileLoaded,
  onSearchOtherServers,
}: {
  gameName: string;
  tagLine: string;
  puuidHint?: string;
  platform: string;
  refreshSeq?: number;
  onSelectPlayer: (riotId: string, puuid?: string) => void;
  onCompare: (p: ToolPlayer) => void;
  onProfileLoaded?: (searchedId: string, prof: ExternalProfile) => void;
  onSearchOtherServers?: (name: string) => void;
}) {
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

  const cancelLoadMore = () => {
    loadRunRef.current++;
    setLoadingMore(false);
    setLoadProgress(null);
  };

  // A record in the mode overview: page back to that match if needed, then open it.
  const [matchFocus, setMatchFocus] = useState<MatchFocusRequest | null>(null);
  const onFocusHandled = useCallback(() => setMatchFocus(null), []);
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
      <PlayerStrip
        gameName={profile.gameName}
        tagLine={profile.tagLine}
        icon={profile.profileIconId}
        level={profile.summonerLevel > 0 ? profile.summonerLevel : undefined}
        region={PLATFORM_REGION[platform] ?? profile.region}
        platformId={platform}
        // Their own background isn't known outside the client: the champion they play most.
        splashSkinId={topChampion * 1000}
        solo={profile.soloQueue}
        flex={profile.flexQueue}
        recent={games}
        season={seasonGames.length > 0 ? seasonGames : games}
        soloPeak={profile.currentSeasonHigh}
        flexPeak={profile.flexSeasonHigh}
        queueFilter={queueFilter}
        onQueueFilter={setQueueFilter}
        beside={
          <>
            <FavoriteStarButton riotId={`${profile.gameName}#${profile.tagLine}`} puuid={profile.puuid} platformId={platform} profileIconId={profile.profileIconId} />
            <PastNamesButton
              currentGameName={profile.gameName}
              currentTagLine={profile.tagLine}
              puuid={profile.puuid}
              platformId={platform}
              externalNames={profile.previousNames}
              games={games}
            />
          </>
        }
        chips={
          syncing && (
            <span className="lol-chip gap-1.5 normal-case tracking-normal text-gold-2">
              <Spinner size={10} />
              {t("Updating live data…")}
            </span>
          )
        }
        tools={
          <ProfileTools
            player={{ puuid: profile.puuid, gameName: profile.gameName, tagLine: profile.tagLine, platformId: platform, icon: profile.profileIconId, level: profile.summonerLevel, solo: profile.soloQueue }}
            games={seasonGames.length > 0 ? seasonGames : games}
            loading={seasonSnapLive.loading}
            onCompare={onCompare}
          />
        }
      />

      <PlayerAnalyticsDashboard
        puuid={profile.puuid}
        details={teammatePreloaded ?? NO_DETAILS}
        identity={extIdentity!}
        matches={
          <MatchList
            games={games}
            loading={loading}
            loadingMore={loadingMore}
            hasMore={hasMore}
            error={error}
            onLoadMore={onLoadMoreStable}
            focusRequest={matchFocus}
            onFocusHandled={onFocusHandled}
            onCancelLoadMore={onCancelStable}
            loadProgress={loadProgress}
            focusPuuid={profile.puuid}
            source="external"
            sources={resolvedExtSources}
            queueFilter={queueFilter}
            sinceMs={activeSinceMs}
            lpTimeline={lpTimeline}
          />
        }
        teammates={(onMore) => (
          <FrequentTeammates
            onMore={onMore}
            games={teammateGames}
            preloadedDetails={teammatePreloaded}
            loadingExternal={statsScope === "all" ? allBusy : seasonBusy}
            focusPuuid={profile.puuid}
            altPuuid={seasonSnap.opggPuuid}
            gameName={profile.gameName}
            tagLine={profile.tagLine}
            platform={platform}
            onSelect={onSelectPlayer}
          />
        )}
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
        onSelectPlayer={onSelectPlayer}
        openingMatchId={matchFocus?.game && loadingMore && !findSameMatch(games, matchFocus.game) ? matchFocus.gameId : null}
      />
    </div>
    </FadeSwitch>
    </WhileShown>
  );
}
function Lookup({
  searchSlot,
  onCompare,
  externalPick,
  onExternalPickHandled,
  matchPick,
  onMatchPickHandled,
  onSearchOtherServers,
}: {
  /** Where the search box goes: beside the page's tabs. */
  searchSlot: HTMLElement | null;
  onCompare: (p: ToolPlayer) => void;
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
    trail,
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

  const root = useRef<HTMLDivElement>(null);
  const toTop = () => root.current?.closest("main")?.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });

  // Who is on the page, kept in order for Back.
  const visible = activeMatchId === null && (!teamOverview || teamHidden);
  const now: Visit | null = !visible
    ? null
    : connected && found
      ? { riotId: `${found.summoner.gameName}#${found.summoner.tagLine}`, puuid: found.puuid, platform: connectedPlatform ?? canonicalPlatform(offlinePlatform) }
      : offline
        ? { riotId: `${offline.gameName}#${offline.tagLine}`, puuid: offline.puuid, platform: canonicalPlatform(offline.platform) }
        : null;
  const nowKey = now && `${now.platform}|${now.riotId}|${now.puuid ?? ""}`;
  useEffect(() => {
    if (!now) return;
    const session = useLookupSession.getState();
    setLookupSession({ trail: arrive(session.trail, now, session.backTo), backTo: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowKey]);
  const previous = backTarget(trail, now !== null);
  function goBack(to: Visit) {
    setLookupSession({ backTo: to });
    if (isConnectedNow() && me && to.puuid === me.puuid) {
      void openMyProfile();
      return;
    }
    setInput(to.riotId);
    void search(to.riotId, to.puuid, to.platform, { keepTeam: !!teamOverview });
  }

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
    toTop();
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
      toTop();
      return;
    }
    const id = parseRiotId(trimmed);
    setError(null);
    setNotFoundName(null);
    setCandidates(null);
    setActiveMatchId(null);
    setHistoryOpen(false);
    setFavoritesOpen(false);
    toTop();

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
    <div ref={root} className="flex flex-col gap-5">
      <ScrollJumpButtons back={previous && !opening ? { name: previous.riotId, go: () => goBack(previous) } : undefined} />
      {!connected && (
        <Notice>
          {t("Client is closed. Your data may not be completely and accurately populated.")}
        </Notice>
      )}
      {searchSlot && createPortal(
        <form onSubmit={submit} className="flex items-center gap-2">
          <RiotIdInput
            value={input}
            onChange={setInput}
            onPick={(id, puuid) => void search(id, puuid)}
            recent={recent}
            platform={connected ? undefined : offlinePlatform}
            placeholder={t("Name#TAG or match ID")}
          />
          {!connected && (
            <Select
              className="w-[84px] shrink-0"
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
              aria-label={t("My profile")}
              className="lol-btn-ghost flex h-9 shrink-0 items-center justify-center w-9 px-0"
            >
              <UserRound size={14} />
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
          <button className="lol-btn h-9 w-[64px] shrink-0 !px-0 !py-0" disabled={busy || !input.trim()}>
            {busy ? <Spinner size={14} /> : t("Search")}
          </button>
        </form>,
        searchSlot,
      )}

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
              onCompare={onCompare}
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
            onCompare={onCompare}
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
type LookupTab = "lookup" | "detailed" | "compare" | "top";

export default function PlayerLookupPage() {
  const [tab, setTab] = useNavState<LookupTab>("tab", "lookup");
  const focusGameId = useNav((s) => s.focusGameId);
  const lookupRiotId = useNav((s) => s.lookupRiotId);
  const lookupMultiRiotIds = useNav((s) => s.lookupMultiRiotIds);
  const { items: recent, platform, setPlatform } = useRecent();
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null);
  const compareWith = useCallback(
    (p: ToolPlayer) => {
      setSessionValue(COMPARE_KEYS[0], p);
      // The same player isn't compared with themself.
      if (getSessionValue<ToolPlayer | null>(COMPARE_KEYS[1])?.puuid === p.puuid) setSessionValue(COMPARE_KEYS[1], null);
      setTab("compare");
    },
    [setTab],
  );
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
      <PageHeader title={t("Profile Analysis")} />
      <div className="mb-4 flex h-[38px] items-end gap-6">
        <Tabs
          className="h-[34px] shrink-0 !flex-nowrap !border-b-0"
          tabs={[
            { id: "lookup", label: t("Profile##analysis") },
            { id: "detailed", label: t("Find Player") },
            { id: "compare", label: t("Compare") },
            { id: "top", label: t("Top players") },
          ]}
          value={tab}
          onChange={setTab}
        />
        <div ref={setSearchSlot} className="min-w-0 flex-1 self-start" />
      </div>
      <FadeSwitch id={tab}>
        {tab === "lookup" ? (
          <Lookup
            searchSlot={searchSlot}
            onCompare={compareWith}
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
          <ComparePage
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
      {/* The profile has its own, with Back. */}
      {tab !== "lookup" && <ScrollJumpButtons />}
    </>
  );
}
