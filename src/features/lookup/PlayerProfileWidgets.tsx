// League-of-Graphs-inspired player profile analytics panels (Most Played Champions
// with progress bars, Basic Stats + SVG Role Donut, Historical Rank Progression
// Chart + Playstyle Tags & Personal Patterns, and Average Enemies Rating).
import { startTransition, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnimatePresence, animate, motion } from "framer-motion";
import { Crown, Flame, Layers, Mountain, Swords, Users, User, Maximize2, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { AutoHeight, Collapse, EASE, FadeSwitch, SIZE_DURATION, useReduceMotion } from "@/components/motion";
import { ChampionIcon } from "@/components/league";
import { MORPH_DURATION, MorphDialog, MorphDialogHeader, MorphSource, useMorph, type Morph } from "@/components/MorphDialog";
import { PlayerRecords } from "./PlayerRecords";
import { openChampion } from "@/lib/links";
import { GameImage, Notice, Panel, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useGameData } from "@/lib/gameData";
import { augmentLabel, type ClientAugment } from "@/lib/augments";
import { useApexCutoff } from "@/lib/apexCutoffs";
import { lcuAssetUrl, rankEmblemUrl } from "@/lib/assets";
import { duration, formatNumber, formatRank, isRanked, timeAgo } from "@/lib/format";
import {
  buildSeasonLpSeries,
  displaySeasonLabel,
  type AverageTierInfo,
  type LpHistoryPoint,
  type LpTimelineEntry,
  type PreviousSeasonBadge,
  type SeasonSummary,
} from "@/lib/externalProfile";
import {
  computePlayerSummary,
  matchesQueueFilter,
  type ChampRowStat,
  type PlayerProfileSummary,
  type QueueFilterId,
  type RoleStat,
  type TagTone,
} from "@/lib/playerProfileAnalytics";
import type { MatchGame, RankedQueue } from "@/lib/types";
import { formatPercent } from "@/lib/statNames";
import { localeTag, t, tk, useLang } from "@/i18n";
import { accentHex } from "@/lib/themes";
import { useShownTheme } from "@/stores/theme";

const COLLAPSED_CHAMP_LIMIT = 7;
/** One champion row: 48 px plus its 1 px divider. */
const CHAMP_ROW_H = 49;

const TAG_TONE: Record<TagTone, string> = {
  good: "border-[#7fe39a]/50 bg-[#7fe39a]/10 text-[#7fe39a]",
  warn: "border-[#f3a15a]/50 bg-[#f3a15a]/10 text-[#f3a15a]",
  bad: "border-loss/50 bg-loss/10 text-loss",
  info: "border-win/50 bg-win/10 text-win",
};

const BAR_TONE: Record<TagTone, string> = {
  good: "bg-[#7fe39a]",
  warn: "bg-[#f3a15a]",
  bad: "bg-loss",
  info: "bg-win",
};

const TIER_ORDER = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER",
] as const;

const TIER_COLOR: Record<string, string> = {
  CHALLENGER: "#f5d68a",
  GRANDMASTER: "#e85d5d",
  MASTER: "#c98fff",
  DIAMOND: "#5caeff",
  EMERALD: "#4ec990",
  PLATINUM: "#4dc6d6",
  GOLD: "#c8aa6e",
  SILVER: "#a0a8b0",
  BRONZE: "#c7845e",
  IRON: "#7a7d82",
};

const DIV_INDEX: Record<string, number> = {
  IV: 0,
  "4": 0,
  III: 1,
  "3": 1,
  II: 2,
  "2": 2,
  I: 3,
  "1": 3,
};

const TIER_SHORT_EN: Record<string, string> = {
  IRON: "I",
  BRONZE: "B",
  SILVER: "S",
  GOLD: "G",
  PLATINUM: "P",
  EMERALD: "E",
  DIAMOND: "D",
  MASTER: "M",
  GRANDMASTER: "GM",
  CHALLENGER: "C",
};

const TIER_SHORT_TR: Record<string, string> = {
  IRON: "Dm",
  BRONZE: "Br",
  SILVER: "Gm",
  GOLD: "Al",
  PLATINUM: "Pl",
  EMERALD: "Zm",
  DIAMOND: "El",
  MASTER: "Us",
  GRANDMASTER: "Üs",
  CHALLENGER: "Şm",
};

const DIV_NUM: Record<number, string> = { 0: "4", 1: "3", 2: "2", 3: "1" };

function shortTierCode(tier: string, lang: string): string {
  const up = tier.toUpperCase();
  const table = lang === "tr" ? TIER_SHORT_TR : TIER_SHORT_EN;
  return table[up] ?? up[0] ?? "";
}

function rankScore(tier: string, division: string, lp: number, continuousApex = false): number {
  const tIdx = TIER_ORDER.indexOf(tier.toUpperCase() as (typeof TIER_ORDER)[number]);
  if (tIdx < 0) return 0;
  const clampedLp = Math.max(0, lp || 0);
  if (tIdx >= 7) {
    if (continuousApex) {
      // Master+ shares a single continuous LP ladder in intra-season curves.
      return 7 * 400 + clampedLp;
    }
    // Cross-season: preserve Master / Grandmaster / Challenger separation.
    return tIdx * 400 + Math.min(350, clampedLp * 0.25);
  }
  const divIdx = DIV_INDEX[division.toUpperCase()] ?? 0;
  return tIdx * 400 + divIdx * 100 + Math.min(100, clampedLp);
}

function shortRankAtScore(score: number, lang: string): string {
  if (score >= 2800) {
    const lp = Math.round(score - 2800);
    return `${shortTierCode("MASTER", lang)} ${lp}`;
  }
  const tIdx = Math.min(6, Math.max(0, Math.floor(score / 400)));
  const rem = Math.max(0, score - tIdx * 400);
  const divIdx = Math.min(3, Math.floor(rem / 100));
  const lpRem = Math.round(rem % 100);
  const tier = TIER_ORDER[tIdx]!;
  const code = shortTierCode(tier, lang);
  return lpRem === 0 ? `${code}${DIV_NUM[divIdx] ?? ""}` : `${code}${DIV_NUM[divIdx] ?? ""}·${lpRem}`;
}

const QUEUE_FILTER_TABS: { id: QueueFilterId; labelKey: string }[] = [
  { id: "all", labelKey: "All queues" },
  { id: "solo", labelKey: "Solo / Duo" },
  { id: "flex", labelKey: "Flex 5v5" },
  { id: "normal", labelKey: "Normal" },
  { id: "aram", labelKey: "ARAM" },
  { id: "mayhem", labelKey: "ARAM: Mayhem" },
  { id: "arena", labelKey: "Arena" },
];

/** The period every panel counts: this season, the last 30 days, or every match the sources still keep. */
export type StatsScope = "season" | "30d" | "all";

const THIRTY_DAYS_MS = 30 * 86_400_000;

/** Full League-of-Graphs-style upper analytics grid (Queue Tabs + Champions + Stats/Roles + History Summary). */
export function PlayerAnalyticsDashboard({
  games,
  previousSeasons,
  flexPreviousSeasons,
  currentRank,
  flexRank,
  currentSeasonHigh,
  flexSeasonHigh,
  lpHistory,
  flexLpHistory,
  lpTimeline,
  averageEnemyTier,
  seasonSummary,
  queueFilter,
  onQueueFilterChange,
  statsScope: controlledScope,
  onStatsScopeChange,
  loading30d = false,
  loadingSeason = false,
  loadingAll = false,
  refreshing = false,
  hasSeasonGames = false,
  connected = false,
  loading = false,
  loadingSummary = false,
  loadingEnrichment = false,
  loadingTimeline = false,
  onOpenMatch,
  openingMatchId,
}: {
  games: MatchGame[];
  previousSeasons?: PreviousSeasonBadge[];
  flexPreviousSeasons?: PreviousSeasonBadge[];
  currentRank?: RankedQueue;
  flexRank?: RankedQueue;
  currentSeasonHigh?: LpHistoryPoint;
  flexSeasonHigh?: LpHistoryPoint;
  lpHistory?: LpHistoryPoint[];
  flexLpHistory?: LpHistoryPoint[];
  /** Ranked matches with real LP changes / promotions (U.GG). */
  lpTimeline?: LpTimelineEntry[];
  averageEnemyTier?: AverageTierInfo;
  seasonSummary?: SeasonSummary | null;
  queueFilter?: QueueFilterId;
  onQueueFilterChange?: (filter: QueueFilterId) => void;
  statsScope?: StatsScope;
  onStatsScopeChange?: (scope: StatsScope) => void;
  loading30d?: boolean;
  loadingSeason?: boolean;
  /** The full history is still loading. */
  loadingAll?: boolean;
  /** Saved data is shown and being brought up to date: no overlays, a small spinner in the bar. */
  refreshing?: boolean;
  hasSeasonGames?: boolean;
  connected?: boolean;
  loading?: boolean;
  /** Season summary (champions, KDA) for the active queue is still loading. */
  loadingSummary?: boolean;
  /** Rank / previous seasons / average enemy tier enrichment is still loading. */
  loadingEnrichment?: boolean;
  /** U.GG LP timeline for the rank chart is still loading. */
  loadingTimeline?: boolean;
  /** Show a match (a record in the mode overview) in the match history below. */
  onOpenMatch?: (g: MatchGame) => void;
  /** A match asked for through `onOpenMatch` that the history is still loading. */
  openingMatchId?: number | null;
}) {
  const [localFilter, setLocalFilter] = useState<QueueFilterId>("all");
  const reduceMotion = useReduceMotion();
  const activeFilter = queueFilter ?? localFilter;
  const setFilter = onQueueFilterChange ?? setLocalFilter;
  const [localScope, setLocalScope] = useState<StatsScope>("season");
  const statsScope = controlledScope ?? localScope;
  const setStatsScope = onStatsScopeChange ?? setLocalScope;

  const hasSeasonSummary = !!(seasonSummary && seasonSummary.totalGames > 0 && seasonSummary.champions.length > 0);
  const canUseSeason = hasSeasonSummary || hasSeasonGames || loadingSeason;
  const effectiveScope: StatsScope =
    statsScope === "30d" ? "30d" : statsScope === "season" && canUseSeason ? "season" : "all";
  const isSeason = effectiveScope === "season";
  const is30d = effectiveScope === "30d";
  const isAll = effectiveScope === "all";
  // No season data at all (the sources had none): the page switches to the full history, so the
  // panels count what the pill shows.
  useEffect(() => {
    if (statsScope === "season" && !canUseSeason && !loading) setStatsScope("all");
  }, [statsScope, canUseSeason, loading, setStatsScope]);

  const scopedGames = useMemo(() => {
    if (!is30d) return games;
    const cutoff = Date.now() - THIRTY_DAYS_MS;
    return games.filter((g) => g.gameCreation >= cutoff);
  }, [games, is30d]);

  const queueCounts = useMemo(() => {
    const counts = new Map<QueueFilterId, number>();
    for (const tab of QUEUE_FILTER_TABS) {
      // Remakes don't count as played games (Riot's W/L and the stats panels skip them too).
      counts.set(tab.id, scopedGames.filter((g) => g.gameDuration >= 300 && matchesQueueFilter(g, tab.id)).length);
    }
    return counts;
  }, [scopedGames]);

  const filteredGames = useMemo(
    () => (activeFilter === "all" ? scopedGames : scopedGames.filter((g) => matchesQueueFilter(g, activeFilter))),
    [scopedGames, activeFilter],
  );
  const baseSummary = useMemo(() => computePlayerSummary(filteredGames), [filteredGames]);
  const liveSummary = useMemo<PlayerProfileSummary>(() => {
    // OP.GG's summary for "all queues" only counts ranked games (12 for a player with 560, 391 of
    // 736): when it covers fewer games than the season's own matches, those are used instead.
    if (!isSeason || !seasonSummary || seasonSummary.totalGames < baseSummary.totalGames) return baseSummary;
    const total = seasonSummary.totalGames;
    return {
      ...baseSummary,
      totalGames: total,
      wins: seasonSummary.wins,
      losses: seasonSummary.losses,
      winRate: total > 0 ? (seasonSummary.wins / total) * 100 : 0,
      avgKills: seasonSummary.avgKills,
      avgDeaths: seasonSummary.avgDeaths,
      avgAssists: seasonSummary.avgAssists,
      // OP.GG's summary stops at its top champions: the rest come from the season's own games.
      // Sorted together, most played first.
      champions: [
        ...seasonSummary.champions,
        ...baseSummary.champions.filter((c) => !seasonSummary.champions.some((s) => s.championId === c.championId)),
      ].sort((a, b) => b.games - a.games),
    };
  }, [baseSummary, isSeason, seasonSummary]);

  // The tabs answer at once; the panels follow in a transition so a heavy re-render never holds
  // the click back.
  const [shownFilter, setShownFilter] = useState(activeFilter);
  const [shownScope, setShownScope] = useState(statsScope);
  useEffect(() => setShownFilter(activeFilter), [activeFilter]);
  useEffect(() => setShownScope(statsScope), [statsScope]);
  const pickFilter = (id: QueueFilterId) => {
    setShownFilter(id);
    startTransition(() => setFilter(id));
  };
  const pickScope = (s: StatsScope) => {
    setShownScope(s);
    startTransition(() => setStatsScope(s));
  };
  const shownEffectiveScope: StatsScope = shownScope === "30d" ? "30d" : shownScope === "season" && canUseSeason ? "season" : "all";
  const queuePill = useSlidingPill(shownFilter);
  const scopePill = useSlidingPill(shownEffectiveScope);

  // While another queue's season summary is on its way, the panels keep the last settled view and
  // change once when it arrives, instead of a step at a time (games first, then the summary).
  const settledRef = useRef<{ filter: QueueFilterId; summary: PlayerProfileSummary; games: MatchGame[] } | null>(null);
  const summaryPending = isSeason && loadingSummary && settledRef.current !== null && settledRef.current.filter !== activeFilter;
  if (!summaryPending) settledRef.current = { filter: activeFilter, summary: liveSummary, games: filteredGames };
  const contentFilter = settledRef.current!.filter;
  const summary = settledRef.current!.summary;
  const shownGames = settledRef.current!.games;

  const isFlexChart = contentFilter === "flex";
  const chartRank = isFlexChart ? flexRank : currentRank;
  const chartOtherRank = isFlexChart ? currentRank : flexRank;
  const chartSeasonHigh = isFlexChart ? flexSeasonHigh : currentSeasonHigh;
  const chartPreviousSeasons = isFlexChart ? flexPreviousSeasons : previousSeasons;
  const chartLpHistory = isFlexChart ? flexLpHistory : lpHistory;
  const chartQueueId = isFlexChart ? 440 : 420;

  const hasPrev = (chartPreviousSeasons?.length ?? 0) > 0;
  const hasCurrentRank = isRanked(chartRank?.tier);
  const hasRankHistory = hasPrev || hasCurrentRank;
  const hasAnyRank =
    (previousSeasons?.length ?? 0) > 0 ||
    (flexPreviousSeasons?.length ?? 0) > 0 ||
    isRanked(currentRank?.tier) ||
    isRanked(flexRank?.tier);
  const hasAnyData = games.length > 0 || hasAnyRank || !!averageEnemyTier || !!(seasonSummary && seasonSummary.totalGames > 0);
  if (!hasAnyData) {
    if (!loading) return null;
    return <AnalyticsSkeleton />;
  }

  const isNonRankedFilter = contentFilter === "normal" || contentFilter === "aram" || contentFilter === "mayhem" || contentFilter === "arena";
  const showChamps = summary.champions.length > 0;
  const showStats = summary.totalGames > 0 || (contentFilter === "all" && !!averageEnemyTier);
  const showTags = isNonRankedFilter || hasRankHistory || summary.tags.length > 0 || summary.patterns.length > 0;
  const modeView: ModeOverviewData | undefined = isNonRankedFilter
    ? {
        mode: contentFilter,
        games: shownGames.filter((g) => g.gameDuration >= 300),
        counts: queueCounts,
        allGames: games,
        scopeLabel: isSeason ? t("Full season") : is30d ? t("Last 30 days") : t("All available history"),
      }
    : undefined;

  // The full champion list opens as a dialog, so the panels keep their layout.
  const { champsSpan, statsSpan, tagsSpan } = resolveDashboardSpans(false, showChamps, showStats, showTags);
  // Each panel shows its own "fetching" layer until the data it draws has arrived.
  // The full history can take a while (years of matches): its panels fill in as pages arrive,
  // with a spinner by the count, and only cover up while nothing has arrived yet.
  const allStreaming = isAll && loadingAll;
  const allEmpty = allStreaming && games.length === 0;
  const scopeLoading = (isSeason && loadingSeason) || (is30d && loading30d) || allEmpty;
  const champsBusy =
    !refreshing &&
    (loading || (is30d && loading30d) || allEmpty || (isSeason && (loadingSummary || (!hasSeasonSummary && loadingSeason))));
  const statsBusy = !refreshing && (loading || scopeLoading || (isSeason && loadingSummary) || loadingEnrichment);
  const tagsBusy = loading || loadingEnrichment || loadingTimeline;

  return (
    // "contents": the bar and panels sit directly in the page's column, so the sticky bar stays at
    // the top all the way down the match list, not just while these panels are in view.
    <div className="contents">
      {/* One bar for the whole page: queue and period apply to every panel and the match list, and it
          stays at the top while scrolling. */}
      <div data-sticky-bar className="sticky top-0 z-20 flex flex-wrap items-center gap-1.5 border border-hex-line bg-hex-panel/95 px-3 py-2 shadow-[0_6px_16px_rgba(0,0,0,0.45)] backdrop-blur-md">
        <div ref={queuePill.containerRef} className="relative flex flex-wrap items-center gap-1.5">
        <SlidingPill rect={queuePill.rect} reduceMotion={reduceMotion} className="border border-gold-2 bg-gold-6/60" />
        {QUEUE_FILTER_TABS.map((tab) => {
          const active = shownFilter === tab.id;
          const cnt = queueCounts.get(tab.id) ?? 0;
          // A queue with no games in this period: shown, but plainly empty and not clickable.
          const empty = cnt === 0 && tab.id !== "all" && !active && !loading;
          return (
            <button
              key={tab.id}
              ref={queuePill.register(tab.id)}
              type="button"
              disabled={empty}
              onClick={() => pickFilter(tab.id)}
              title={empty ? t("No games in this queue for the chosen period") : undefined}
              className={`relative z-[1] inline-flex h-7 items-center gap-1.5 whitespace-nowrap border px-2 text-[11px] font-medium transition-[color,border-color,background-color,opacity] duration-200 ${
                active
                  ? "border-transparent text-gold-1"
                  : empty
                    ? "cursor-default border-hex-line/40 bg-transparent text-grey-faint/60"
                    : "border-hex-line/70 bg-hex-black/40 text-grey-1 hover:border-grey-2 hover:text-gold-1"
              }`}
            >
              <span>{t(tab.labelKey)}</span>
              <span className="text-[10px] tabular-nums opacity-90">{cnt}</span>
            </button>
          );
        })}

        </div>

        {/* What every panel below counts, and the period: kept together so a narrow window wraps
            them as one group, right-aligned. */}
        <div className="ml-auto flex items-center gap-1.5">
        <span className="mr-1 whitespace-nowrap text-[11px] tabular-nums text-grey-faint">
          {scopeLoading ? (
            <Spinner size={10} />
          ) : (
            <span className="inline-flex items-center gap-1.5" title={refreshing ? t("Saved games shown; checking for newer ones") : t("{n} games counted", { n: summary.totalGames })}>
              {(refreshing || allStreaming) && <Spinner size={10} />}
              {t("{n} games", { n: summary.totalGames })}
            </span>
          )}
        </span>
        <div ref={scopePill.containerRef} className="relative inline-flex items-center border border-hex-line bg-hex-black/50 p-0.5">
          <SlidingPill rect={scopePill.rect} reduceMotion={reduceMotion} className="bg-gold-6/70" />
          <button
            type="button"
            ref={scopePill.register("season")}
            disabled={!canUseSeason}
            onClick={() => pickScope("season")}
            className={`relative z-[1] inline-flex h-6 items-center gap-1.5 px-2.5 text-[11px] font-medium transition-colors duration-200 ${
              shownEffectiveScope === "season"
                ? "text-gold-1"
                : canUseSeason
                  ? "text-grey-2 hover:text-gold-1"
                  : "cursor-not-allowed text-grey-faint/50"
            }`}
          >
            {loadingSeason && shownEffectiveScope === "season" && <Spinner size={10} />}
            <span>{t("Full season")}</span>
          </button>
          <button
            type="button"
            ref={scopePill.register("30d")}
            onClick={() => pickScope("30d")}
            className={`relative z-[1] inline-flex h-6 items-center gap-1.5 px-2.5 text-[11px] font-medium transition-colors duration-200 ${
              shownEffectiveScope === "30d" ? "text-gold-1" : "text-grey-2 hover:text-gold-1"
            }`}
          >
            {loading30d && shownEffectiveScope === "30d" && <Spinner size={10} />}
            <span>{t("Last 30 days")}</span>
          </button>
          <button
            type="button"
            ref={scopePill.register("all")}
            onClick={() => pickScope("all")}
            title={t("Every match the client, OP.GG and U.GG still keep")}
            className={`relative z-[1] inline-flex h-6 items-center gap-1.5 px-2.5 text-[11px] font-medium transition-colors duration-200 ${
              shownEffectiveScope === "all" ? "text-gold-1" : "text-grey-2 hover:text-gold-1"
            }`}
          >
            {loadingAll && shownEffectiveScope === "all" && <Spinner size={10} />}
            <span>{t("All available history")}</span>
          </button>
        </div>
        </div>
      </div>

      {/* Remounted only when the set of panels changes; otherwise the panels stay and animate their
          own content, so switching filters reads as one continuous change. */}
      <PanelSwap
        layoutKey={`${effectiveScope}:${contentFilter === "mayhem" && shownGames.length === 0 && !connected ? "closed" : ""}${showChamps ? "c" : ""}${showStats ? "s" : ""}${showTags ? "t" : ""}`}
      >
        {contentFilter === "mayhem" && shownGames.length === 0 && !connected ? (
          <Notice>
            {t("The client is closed. To see ARAM: Mayhem matches, the client must be open and on the same server.")}
          </Notice>
        ) : !showChamps && !showStats && !showTags ? (
          <div className="lol-panel px-4 py-6 text-center text-[12px] text-grey-faint">
            {t("No recent matches in {queue}.", {
              queue: t(QUEUE_FILTER_TABS.find((q) => q.id === contentFilter)?.labelKey ?? "All queues"),
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2 xl:grid-cols-6">
            {showChamps && (
              <MostPlayedChampionsPanel
                summary={summary}
                busy={champsBusy}
                className={champsSpan}
              />
            )}
            {showStats && (
              <BasicStatsAndRolesPanel
                summary={summary}
                averageEnemyTier={contentFilter === "all" || contentFilter === "solo" ? averageEnemyTier : undefined}
                laneless={contentFilter === "aram" || contentFilter === "mayhem" || contentFilter === "arena"}
                modeGames={shownGames}
                busy={statsBusy}
                className={statsSpan}
              />
            )}
            {showTags && (
              <TagsAndPatternsPanel
                summary={summary}
                games={games}
                previousSeasons={chartPreviousSeasons}
                currentRank={chartRank}
                otherQueueRank={chartOtherRank}
                currentSeasonHigh={chartSeasonHigh}
                lpHistory={chartLpHistory}
                lpTimeline={lpTimeline}
                queueId={chartQueueId}
                modeView={modeView}
                onOpenMatch={onOpenMatch}
                openingMatchId={openingMatchId}
                busy={tagsBusy}
                className={tagsSpan}
              />
            )}
          </div>
        )}
      </PanelSwap>
      {!loading && shownGames.length >= 3 && (
        <PlayerRecords
          games={shownGames}
          scopeLabel={`${t(QUEUE_FILTER_TABS.find((q) => q.id === contentFilter)?.labelKey ?? "All queues")} · ${
            isSeason ? t("Full season") : is30d ? t("Last 30 days") : t("All available history")
          }`}
          onOpenMatch={onOpenMatch}
          openingMatchId={openingMatchId}
        />
      )}
    </div>
  );
}

/**
 * Swaps the dashboard's panel layout. When a different set of panels comes in, the box grows or
 * shrinks smoothly to the new layout's height (like a match row opening and closing) while the new
 * layout unfolds from the top. There is no exit animation: one that a hidden window paused, or two
 * layout changes in a row, could leave the old layout on screen or nothing at all.
 */
function PanelSwap({ layoutKey, children }: { layoutKey: string; children: ReactNode }) {
  const reduceMotion = useReduceMotion();
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  const animating = useRef(false);
  const lastKey = useRef(layoutKey);
  const fromHeight = useRef<number | null>(null);
  // Before the new layout paints, remember how tall the old one was so the box can start from there.
  if (lastKey.current !== layoutKey) {
    lastKey.current = layoutKey;
    fromHeight.current = reduceMotion ? null : (outer.current?.offsetHeight ?? null);
  }
  useLayoutEffect(() => {
    const from = fromHeight.current;
    fromHeight.current = null;
    const to = inner.current?.offsetHeight;
    if (from === null || to === undefined || Math.abs(from - to) < 2) return;
    animating.current = true;
    setHeight(from);
    requestAnimationFrame(() => setHeight(to));
  }, [layoutKey]);
  return (
    <motion.div
      ref={outer}
      initial={false}
      animate={{ height }}
      transition={height === "auto" ? { duration: 0 } : { duration: SIZE_DURATION, ease: EASE }}
      onAnimationComplete={() => {
        if (!animating.current) return;
        animating.current = false;
        setHeight("auto");
      }}
      style={{ overflow: height === "auto" ? "visible" : "hidden" }}
    >
      <div ref={inner}>
        <motion.div
          key={layoutKey}
          initial={reduceMotion ? false : { opacity: 0, y: -10, clipPath: "inset(0 0 100% 0)" }}
          animate={{ opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)", transitionEnd: { clipPath: "none" } }}
          transition={{ duration: SIZE_DURATION + 0.05, ease: EASE }}
        >
          {children}
        </motion.div>
      </div>
    </motion.div>
  );
}

const DIVISION_ORDER = ["IV", "III", "II", "I"] as const;

/** The rank one step up from `tier`/`division` (null at Master and above). */
function nextDivision(tier: string, division: string): { tier: string; division: string } | null {
  const up = tier.toUpperCase();
  const tIdx = TIER_ORDER.indexOf(up as (typeof TIER_ORDER)[number]);
  if (tIdx < 0 || tIdx >= 7) return null;
  const dIdx = DIVISION_ORDER.indexOf(division.toUpperCase() as (typeof DIVISION_ORDER)[number]);
  if (dIdx < 0) return null;
  if (dIdx < 3) return { tier: up, division: DIVISION_ORDER[dIdx + 1]! };
  return { tier: TIER_ORDER[tIdx + 1]!, division: tIdx + 1 >= 7 ? "I" : "IV" };
}

/**
 * A ranked queue at a glance: the emblem over a glow in its tier colour, LP with the way to the
 * next division, the win/loss split and the season peak. Clicking it filters the dashboard by
 * that queue (clicking again clears it).
 */
export function RankedQueueCard({
  title,
  queue,
  peak,
  region,
  soloQueue = false,
  selected = false,
  onClick,
  className = "",
  compact = false,
}: {
  title: string;
  queue?: RankedQueue;
  peak?: LpHistoryPoint;
  /** Server (short name or platform id), for the live Grandmaster / Challenger cutoffs. */
  region?: string;
  /** Cutoffs are only published for Solo/Duo. */
  soloQueue?: boolean;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
  /** A shorter card (smaller emblem and padding), for stacking two in one column. */
  compact?: boolean;
}) {
  const reduceMotion = useReduceMotion();
  const ranked = !!queue && isRanked(queue.tier);
  const tierKey = queue?.tier.toUpperCase() ?? "";
  const color = ranked ? (TIER_COLOR[tierKey] ?? "#c8aa6e") : "#5b5a56";
  const wins = queue?.wins ?? 0;
  const losses = queue?.losses ?? 0;
  const games = wins + losses;
  const wr = games > 0 ? Math.round((wins / games) * 100) : 0;
  const lp = queue?.leaguePoints ?? 0;
  const climbsToApex = soloQueue && (tierKey === "MASTER" || tierKey === "GRANDMASTER");
  const cutoffs = useApexCutoff(region, ranked && climbsToApex);
  // Where the next step is and how far: a division's 100 LP, or the server's live apex cutoff.
  const step: { target: string; need: number; progress: number; cutoff?: number } | null = (() => {
    if (!ranked || !queue) return null;
    if (tierKey === "MASTER" || tierKey === "GRANDMASTER") {
      if (!climbsToApex || !cutoffs) return null;
      const targetTier = tierKey === "MASTER" ? "GRANDMASTER" : "CHALLENGER";
      const cutoff = tierKey === "MASTER" ? cutoffs.grandmaster : cutoffs.challenger;
      return { target: formatRank(targetTier, "I"), need: Math.max(0, cutoff - lp), progress: Math.min(100, (lp / Math.max(1, cutoff)) * 100), cutoff };
    }
    if (tierKey === "CHALLENGER") return null;
    const next = nextDivision(queue.tier, queue.division);
    return next ? { target: formatRank(next.tier, next.division), need: Math.max(0, 100 - lp), progress: Math.min(100, lp) } : null;
  })();
  const peakHigher =
    ranked && queue && peak && isRanked(peak.tier)
      ? rankScore(peak.tier, peak.division, peak.lp, true) > rankScore(queue.tier, queue.division, queue.leaguePoints, true)
      : false;
  const ease = reduceMotion ? "" : "transition-all duration-300 ease-out";

  const Root = onClick ? "button" : "div";
  return (
    <Root
      {...(onClick ? { type: "button" as const, onClick, title: t("Filter stats by {queue}", { queue: title }) } : {})}
      className={`group lol-panel relative flex w-full items-center gap-3.5 overflow-hidden px-4 text-left ${compact ? "h-full min-h-0 py-3" : "min-h-[144px] py-4"} ${onClick ? "cursor-pointer" : ""} ${ease} ${className}`}
      style={{
        borderColor: selected ? color : undefined,
        boxShadow: selected ? `0 0 0 1px ${color}66, 0 0 28px -10px ${color}` : undefined,
      }}
    >
      {/* tier glow behind the emblem, a faint second emblem as a watermark, and a hairline in the tier colour */}
      <span
        className={`pointer-events-none absolute -left-12 top-1/2 h-48 w-48 -translate-y-1/2 rounded-full blur-3xl ${ease} ${
          selected ? "opacity-40" : "opacity-[0.18] group-hover:opacity-30"
        }`}
        style={{ backgroundColor: color }}
      />
      {ranked && (
        <GameImage
          src={rankEmblemUrl(queue!.tier)}
          alt=""
          className={`pointer-events-none absolute -bottom-24 -right-20 h-64 w-64 max-w-none select-none object-contain opacity-[0.06] ${ease} group-hover:opacity-[0.1]`}
        />
      )}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
        style={{ background: `linear-gradient(90deg, transparent, ${color}${selected ? "ff" : "99"}, transparent)` }}
      />

      <div className={`relative flex shrink-0 items-center justify-center overflow-hidden ${compact ? "h-[76px] w-[76px]" : "h-[96px] w-[96px]"}`}>
        {ranked ? (
          <div
            className={`flex h-full w-full items-center justify-center ${ease} group-hover:scale-[1.06]`}
            style={{ filter: `drop-shadow(0 0 10px ${color}55)` }}
          >
            <GameImage
              src={rankEmblemUrl(queue!.tier)}
              alt={queue!.tier}
              className="pointer-events-none h-[265%] w-[265%] max-w-none select-none object-contain"
            />
          </div>
        ) : (
          <div className="flex h-12 w-12 rotate-45 items-center justify-center border border-dashed border-grey-3 bg-hex-black/60">
            <span className="-rotate-45 font-display text-[9px] uppercase tracking-wider text-grey-2">{t("None")}</span>
          </div>
        )}
      </div>

      <div className="relative min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="lol-eyebrow truncate">{title}</span>
          {onClick && (
            <span
              className={`shrink-0 border px-1.5 py-px text-[9px] font-semibold uppercase tracking-client ${ease} ${
                selected ? "opacity-100" : "opacity-0 group-hover:opacity-70"
              }`}
              style={{ borderColor: `${color}88`, color: selected ? color : undefined }}
            >
              {selected ? t("Filtered") : t("Filter")}
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate font-display text-[19px] font-bold uppercase leading-tight tracking-wider" style={{ color: ranked ? color : undefined }}>
          {queue ? formatRank(queue.tier, queue.division) : t("Unranked")}
        </div>

        {ranked && queue ? (
          <>
            <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px] tabular-nums">
              <span className="font-semibold text-gold-1">{lp} LP</span>
              {step && (
                <span
                  className="truncate text-[10px] text-grey-faint"
                  title={
                    step.cutoff !== undefined
                      ? t("{rank} cutoff on this server: {n} LP (live, replays.lol)", { rank: step.target, n: step.cutoff })
                      : step.target
                  }
                >
                  {step.need > 0 ? (
                    <>
                      {t("Next tier:")} <span className="font-semibold text-grey-1">{t("{n} LP", { n: step.need })}</span>
                    </>
                  ) : (
                    t("Above the {rank} cutoff", { rank: step.target })
                  )}
                </span>
              )}
            </div>
            {step && (
              <div className="mt-1 h-1 w-full overflow-hidden bg-hex-black">
                <motion.div
                  className="h-full"
                  style={{ backgroundColor: color }}
                  initial={reduceMotion ? false : { width: 0 }}
                  animate={{ width: `${Math.max(2, step.progress)}%` }}
                  transition={{ duration: 0.7, ease: EASE, delay: 0.1 }}
                />
              </div>
            )}
            <div className="mt-2 flex items-center gap-2 text-[10.5px] tabular-nums">
              <div className="flex h-1 flex-1 overflow-hidden bg-hex-black">
                <motion.div
                  className="h-full"
                  style={{ backgroundColor: WIN_GREEN }}
                  initial={reduceMotion ? false : { width: 0 }}
                  animate={{ width: `${games > 0 ? (wins / games) * 100 : 0}%` }}
                  transition={{ duration: 0.7, ease: EASE, delay: 0.15 }}
                />
                <div className="h-full flex-1" style={{ backgroundColor: `${LOSS_RED}bb` }} />
              </div>
              <span className="shrink-0 text-grey-muted">
                <span className="text-[#7fe39a]">{t("{n}W", { n: wins })}</span> <span className="text-loss">{t("{n}L", { n: losses })}</span>
              </span>
              <span className={`shrink-0 font-semibold ${wr >= 50 ? "text-[#7fe39a]" : "text-loss"}`}>{formatPercent(wr)}</span>
            </div>
            {peakHigher && peak && (
              <div className="mt-1.5 truncate text-[10px] text-grey-faint">
                {t("Season peak")}:{" "}
                <span className="font-semibold" style={{ color: TIER_COLOR[peak.tier.toUpperCase()] }}>
                  {formatRank(peak.tier, peak.division)} {peak.lp} LP
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="mt-1 text-[11px] text-grey-faint">
            {games > 0 ? t("{w}W {l}L this season", { w: wins, l: losses }) : t("No ranked games this season")}
          </div>
        )}
      </div>
    </Root>
  );
}

/**
 * Where the selected tab sits inside its group, measured from the tab itself. The highlight
 * animates between these boxes; layout-id animations re-measured on every render and jittered
 * whenever the tabs around it shifted (counts changing, a scrollbar appearing).
 */
function useSlidingPill(activeKey: string) {
  // A state, not a ref: the bar comes only once there is data, and must be measured then.
  const [container, containerRef] = useState<HTMLDivElement | null>(null);
  const items = useRef(new Map<string, HTMLElement>());
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const measure = useCallback(() => {
    const el = items.current.get(activeKey);
    if (!el || !container) return;
    const next = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
    setRect((cur) => (cur && cur.x === next.x && cur.y === next.y && cur.w === next.w && cur.h === next.h ? cur : next));
  }, [activeKey, container]);
  useLayoutEffect(measure, [measure]);
  useEffect(() => {
    if (!container) return;
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    for (const el of items.current.values()) ro.observe(el);
    return () => ro.disconnect();
  }, [measure, container]);
  const register = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) items.current.set(key, el);
      else items.current.delete(key);
    },
    [],
  );
  return { containerRef, register, rect };
}

function SlidingPill({
  rect,
  reduceMotion,
  className,
}: {
  rect: { x: number; y: number; w: number; h: number } | null;
  reduceMotion: boolean;
  className: string;
}) {
  // The slide runs on the compositor (transform only, as a CSS transition): picking a filter also
  // redraws every panel, and a frame-by-frame JS animation of left/width stuttered while that ran.
  // The pill takes its final size at once and starts scaled to where it is now (FLIP).
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !rect) return;
    const end = `translate(${rect.x}px, ${rect.y}px)`;
    const parent = el.offsetParent as HTMLElement | null;
    const shown = el.style.width !== "";
    let from: { x: number; y: number; w: number; h: number } | null = null;
    if (shown && parent && !reduceMotion) {
      // Where it is on screen right now, so a click mid-slide carries on from there.
      const pr = parent.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      from = { x: r.left - pr.left - parent.clientLeft, y: r.top - pr.top - parent.clientTop, w: r.width, h: r.height };
    }
    el.style.width = `${rect.w}px`;
    el.style.height = `${rect.h}px`;
    el.style.transition = "none";
    if (!from || from.w <= 0 || rect.w <= 0 || (Math.abs(from.x - rect.x) < 0.5 && Math.abs(from.w - rect.w) < 0.5 && Math.abs(from.y - rect.y) < 0.5)) {
      el.style.transform = end;
      return;
    }
    el.style.transform = `translate(${from.x}px, ${from.y}px) scale(${from.w / rect.w}, ${from.h / rect.h})`;
    void el.offsetWidth; // start from there
    el.style.transition = "transform 300ms cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = end;
  }, [rect, reduceMotion]);
  if (!rect) return null;
  return <span ref={ref} aria-hidden className={`pointer-events-none absolute left-0 top-0 z-0 origin-top-left will-change-transform ${className}`} />;
}

/** Semi-transparent "fetching" layer over one dashboard panel while its data is still loading. */
function PanelBusyOverlay({ show }: { show: boolean }) {
  // Always mounted and faded in and out: a layer that pops on and off reads as a flicker,
  // especially when the data arrives in a few steps. A short wait before showing it keeps loads
  // that finish at once (cached data) from flashing it at all.
  return (
    <div
      role="status"
      aria-hidden={!show}
      className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-hex-black/35 backdrop-blur-[1px] transition-[opacity,visibility] duration-300 ease-out ${
        show ? "visible opacity-100 delay-150" : "invisible opacity-0"
      }`}
    >
      <div className="inline-flex items-center gap-2 border border-gold-4 bg-hex-panel/85 px-3.5 py-2 text-[12px] font-medium text-gold-1 shadow-lg">
        <Spinner size={12} />
        <span>{t("Fetching data…")}</span>
      </div>
    </div>
  );
}

function AnalyticsSkeleton() {
  const reduceMotion = useReduceMotion();
  const pulse = reduceMotion ? "" : "animate-pulse";
  return (
    <FadeSwitch id="analytics-skeleton" className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2 xl:grid-cols-6">
      <div className="lol-panel lg:col-span-2 xl:col-span-2">
        <div className="border-b border-hex-line px-4 py-2.5">
          <div className={`h-3 w-36 bg-hex-line/70 ${pulse}`} />
        </div>
        <div className="divide-y divide-hex-line">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-2.5 px-3.5 py-2.5">
              <div className={`h-8 w-8 shrink-0 border border-hex-line bg-hex-raised ${pulse}`} />
              <div className="flex flex-1 flex-col gap-1.5">
                <div className={`h-3 w-24 bg-hex-line/70 ${pulse}`} />
                <div className={`h-2.5 w-16 bg-hex-line/45 ${pulse}`} />
              </div>
              <div className={`h-2 w-20 bg-hex-line/50 ${pulse}`} />
            </div>
          ))}
        </div>
      </div>
      <div className="lol-panel lg:col-span-1 xl:col-span-2">
        <div className="border-b border-hex-line px-4 py-2.5">
          <div className={`h-3 w-40 bg-hex-line/70 ${pulse}`} />
        </div>
        <div className="flex flex-col gap-3 p-4">
          <div className="grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className={`h-16 border border-hex-line bg-hex-black/40 ${pulse}`} />
            ))}
          </div>
          <div className={`h-14 border-t border-hex-line pt-3 ${pulse}`}>
            <div className="h-10 bg-hex-line/35" />
          </div>
          <div className={`h-24 border-t border-hex-line pt-3 ${pulse}`}>
            <div className="h-20 bg-hex-line/30" />
          </div>
        </div>
      </div>
      <div className="lol-panel lg:col-span-1 xl:col-span-2">
        <div className="border-b border-hex-line px-4 py-2.5">
          <div className={`h-3 w-28 bg-hex-line/70 ${pulse}`} />
        </div>
        <div className="flex flex-col gap-3 p-4">
          <div className={`h-32 border border-hex-line bg-hex-black/45 ${pulse}`} />
          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className={`h-5 w-20 border border-hex-line/60 bg-hex-line/30 ${pulse}`} />
            ))}
          </div>
          <div className={`h-20 bg-hex-line/25 ${pulse}`} />
        </div>
      </div>
    </FadeSwitch>
  );
}

function resolveDashboardSpans(
  isExpanded: boolean,
  showChamps: boolean,
  showStats: boolean,
  showTags: boolean,
) {
  if (isExpanded && showChamps) {
    const bottomSpan = showStats && showTags ? "lg:col-span-1 xl:col-span-3" : "lg:col-span-2 xl:col-span-6";
    return { champsSpan: "lg:col-span-2 xl:col-span-6", statsSpan: bottomSpan, tagsSpan: bottomSpan };
  }

  const count = (showChamps ? 1 : 0) + (showStats ? 1 : 0) + (showTags ? 1 : 0);
  if (count === 3) {
    return {
      champsSpan: "lg:col-span-2 xl:col-span-2",
      statsSpan: "lg:col-span-1 xl:col-span-2",
      tagsSpan: "lg:col-span-1 xl:col-span-2",
    };
  }
  const span = count === 2 ? "lg:col-span-1 xl:col-span-3" : "lg:col-span-2 xl:col-span-6";
  return { champsSpan: span, statsSpan: span, tagsSpan: span };
}

function MostPlayedChampionsPanel({
  summary,
  scopeBadge,
  busy = false,
  className = "",
}: {
  summary: PlayerProfileSummary;
  scopeBadge?: string;
  busy?: boolean;
  className?: string;
}) {
  const champs = useChampions();
  const reduceMotion = useReduceMotion();
  const morph = useMorph();
  // The largest count, wherever it sits in the list (bars never run past their column).
  const maxGames = Math.max(1, ...summary.champions.map((c) => c.games));
  // The list fills the panel down to its footer: as many rows as fit, at least seven.
  const listRef = useRef<HTMLDivElement>(null);
  const [rowsFit, setRowsFit] = useState(COLLAPSED_CHAMP_LIMIT);
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || morph.open) return;
    const measure = () => setRowsFit(Math.max(COLLAPSED_CHAMP_LIMIT, Math.floor(el.clientHeight / CHAMP_ROW_H)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [morph.open]);
  const list = summary.champions.slice(0, rowsFit);
  const emptySlots = Math.max(0, rowsFit - list.length);
  const canToggle = summary.champions.length > rowsFit;
  const nameOf = (id: number) => champs?.get(id)?.name ?? `#${id}`;

  return (
    <>
    <AllChampionsDialog morph={morph} summary={summary} scopeBadge={scopeBadge} nameOf={nameOf} maxGames={maxGames} />
    {/* The panel grows into the full list and shrinks back into it. */}
    <MorphSource
      morph={morph}
      className={`flex flex-col ${className}`}
      frameClassName="lol-panel flex flex-1 flex-col"
      contentClassName="flex min-h-0 flex-1 flex-col"
    >
    <Panel
      title={t("Most played champions")}
      actions={scopeBadge ? <span className="lol-chip">{scopeBadge}</span> : undefined}
      className="flex-1 !border-0 !bg-transparent"
      bodyClassName="flex flex-col p-0"
    >
          <div className="grid grid-cols-[minmax(0,1fr)_68px_82px] items-center gap-2.5 border-b border-hex-line px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-client text-grey-faint">
            <span>{t("Champion")}</span>
            <span>{t("Matches")}</span>
            <span>{t("Win rate")}</span>
          </div>
          {/* Sized by the panel, not by its rows: the rows are laid over it and cut to what fits. */}
          <div ref={listRef} className="relative flex-1 overflow-hidden" style={{ minHeight: COLLAPSED_CHAMP_LIMIT * CHAMP_ROW_H }}>
            {/* A champion that stays slides to its new place; a new one opens in its slot and one that
                isn't in this list any more folds shut where it was, so nothing slides in from the side. */}
            <div className="absolute inset-x-0 top-0">
              <AnimatePresence initial={false}>
                {list.map((c) => (
                  <motion.div
                    key={c.championId}
                    layout={reduceMotion ? false : "position"}
                    initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                    animate={{ height: CHAMP_ROW_H, opacity: 1 }}
                    exit={reduceMotion ? { height: 0, opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0, transition: { duration: 0.24, ease: EASE } }}
                    transition={{ duration: 0.3, ease: EASE, layout: { duration: 0.34, ease: EASE } }}
                    className="overflow-hidden border-b border-hex-line bg-hex-panel"
                  >
                    <ChampionRow champ={c} name={nameOf(c.championId)} maxGames={maxGames} className="h-[48px] px-3.5" />
                  </motion.div>
                ))}
                {Array.from({ length: emptySlots }, (_, i) => (
                  <motion.div
                    key={`empty-${i}`}
                    layout={reduceMotion ? false : "position"}
                    initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                    animate={{ height: CHAMP_ROW_H, opacity: 1 }}
                    exit={reduceMotion ? { height: 0, opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0, transition: { duration: 0.2, ease: EASE } }}
                    transition={{ duration: 0.3, ease: EASE, layout: { duration: 0.34, ease: EASE } }}
                    className="flex items-center gap-2.5 overflow-hidden border-b border-hex-line/60 px-3.5"
                  >
                    <div className="h-8 w-8 shrink-0 border border-dashed border-hex-line/80" />
                    <span className="text-[11.5px] italic text-grey-faint/70">{t("No champion")}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>

      {canToggle && (
        <div className="mt-auto border-t border-hex-line px-3.5 py-1.5 text-center">
          <button
            type="button"
            className="text-[11px] font-medium text-gold-3 transition-colors hover:text-gold-1"
            onClick={morph.show}
          >
            {t("Show all ({n})", { n: summary.champions.length })}
          </button>
        </div>
      )}
      <PanelBusyOverlay show={busy} />
    </Panel>
    </MorphSource>
    </>
  );
}

type ChampSort = "games" | "winRate" | "kda" | "name";
const CHAMP_SORTS: { id: ChampSort; labelKey: string }[] = [
  { id: "games", labelKey: tk("Matches") },
  { id: "winRate", labelKey: tk("Win rate") },
  { id: "kda", labelKey: tk("KDA") },
  { id: "name", labelKey: tk("Name") },
];
const champKda = (c: ChampRowStat) => (c.avgKills + c.avgAssists) / Math.max(1, c.avgDeaths);

/** Every champion of the scope in one dialog, sortable; it grows out of the panel above. */
function AllChampionsDialog({
  morph,
  summary,
  scopeBadge,
  nameOf,
  maxGames,
}: {
  morph: Morph;
  summary: PlayerProfileSummary;
  scopeBadge?: string;
  nameOf: (id: number) => string;
  maxGames: number;
}) {
  const reduceMotion = useReduceMotion();
  const [sort, setSort] = useState<ChampSort>("games");
  const sorted = useMemo(() => {
    if (!morph.open) return [];
    const list = [...summary.champions];
    const byGames = (a: ChampRowStat, b: ChampRowStat) => b.games - a.games;
    if (sort === "games") list.sort(byGames);
    else if (sort === "winRate") list.sort((a, b) => b.winRate - a.winRate || byGames(a, b));
    else if (sort === "kda") list.sort((a, b) => champKda(b) - champKda(a) || byGames(a, b));
    else list.sort((a, b) => nameOf(a.championId).localeCompare(nameOf(b.championId), localeTag()));
    return list;
  }, [morph.open, summary.champions, sort, nameOf]);
  return (
    <MorphDialog morph={morph} label={t("Most played champions")}>
      <MorphDialogHeader
        title={t("Most played champions")}
        extra={scopeBadge ? `${scopeBadge} · ${summary.champions.length}` : String(summary.champions.length)}
        onClose={morph.hide}
        actions={
          <div className="mr-2 flex items-center gap-1 text-[11px]">
            <span className="mr-1 uppercase tracking-client text-grey-faint">{t("Sort by")}</span>
            {CHAMP_SORTS.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSort(o.id)}
                className={`relative px-2 py-1 transition-colors ${sort === o.id ? "text-gold-1" : "text-grey-2 hover:text-gold-1"}`}
              >
                {sort === o.id && (
                  <motion.span
                    layoutId={`${morph.layoutId}-sort`}
                    transition={{ duration: 0.25, ease: EASE }}
                    className="absolute inset-0 border border-gold-4/70 bg-gold-6/30"
                  />
                )}
                <span className="relative">{t(o.labelKey)}</span>
              </button>
            ))}
          </div>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {/* Cards slide to their new places when the order changes. */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((c, idx) => (
            <motion.div
              key={c.championId}
              layout={reduceMotion ? false : "position"}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.22,
                delay: reduceMotion ? 0 : MORPH_DURATION * 0.55 + Math.min(idx, 18) * 0.015,
                ease: EASE,
                layout: { duration: 0.34, ease: EASE },
              }}
            >
              <ChampionRow champ={c} name={nameOf(c.championId)} maxGames={maxGames} className="border border-hex-line bg-hex-black/35 px-3 py-2" />
            </motion.div>
          ))}
        </div>
      </div>
    </MorphDialog>
  );
}

function ChampionRow({
  champ: c,
  name,
  maxGames,
  className,
}: {
  champ: ChampRowStat;
  name: string;
  maxGames: number;
  className: string;
}) {
  const reduceMotion = useReduceMotion();
  const barTransition = reduceMotion ? "" : "transition-[width] duration-300 ease-out";
  const wr = Math.round(c.winRate);
  const goodWr = wr >= 50;
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_68px_82px] items-center gap-2.5 ${className}`}>
      <div className="flex min-w-0 items-center gap-2.5">
        <button type="button" onClick={() => openChampion(c.championId)} title={t("{name}: open in Champion Info", { name })} className="shrink-0 transition-[filter] hover:brightness-125">
          <ChampionIcon id={c.championId} size={32} />
        </button>
        <div className="min-w-0 leading-tight">
          <button type="button" onClick={() => openChampion(c.championId)} className="block max-w-full truncate text-left text-[13px] font-semibold text-gold-1 hover:underline">
            {name}
          </button>
          <div className="mt-0.5 whitespace-nowrap text-[11px] tabular-nums text-grey-faint">
            <span className="text-[#7fe39a]">{c.avgKills.toFixed(1)}</span>
            <span className="mx-[2px]">/</span>
            <span className="text-loss">{c.avgDeaths.toFixed(1)}</span>
            <span className="mx-[2px]">/</span>
            <span className="text-gold-2">{c.avgAssists.toFixed(1)}</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5" title={t("Matches")}>
        <div className="h-1.5 flex-1 bg-hex-black">
          <div className={`h-full bg-win ${barTransition}`} style={{ width: `${Math.min(100, (c.games / maxGames) * 100)}%` }} />
        </div>
        <span className="w-5 shrink-0 text-right text-[12px] font-semibold tabular-nums text-gold-1">{c.games}</span>
      </div>
      <div className="flex items-center gap-1.5" title={t("Win rate")}>
        <div className="h-1.5 flex-1 bg-hex-black">
          <div className={`h-full ${goodWr ? "bg-[#7fe39a]" : "bg-loss"} ${barTransition}`} style={{ width: `${Math.min(100, Math.max(4, wr))}%` }} />
        </div>
        <span className={`w-9 shrink-0 text-right text-[12px] font-semibold tabular-nums ${goodWr ? "text-[#7fe39a]" : "text-loss"}`}>
          {formatPercent(wr)}
        </span>
      </div>
    </div>
  );
}

const WIN_GREEN = "#7fe39a";
const LOSS_RED = "#e2524d";

/** A number that counts from its previous value to the new one (filters and scopes switching). */
function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const reduceMotion = useReduceMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const formatRef = useRef(format);
  formatRef.current = format;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduceMotion || shown.current === value) {
      shown.current = value;
      el.textContent = formatRef.current(value);
      return;
    }
    const controls = animate(shown.current, value, {
      duration: 0.55,
      ease: EASE,
      onUpdate: (v) => {
        shown.current = v;
        el.textContent = formatRef.current(v);
      },
    });
    return () => controls.stop();
  }, [value, reduceMotion]);
  // The text is written by the effect only, so React never fights the animation over it.
  return <span ref={ref} className="tabular-nums" />;
}

/** Win-rate gauge: a ring that fills to the win rate, green from 50 % up and red below. */
function WinRateRing({ winRate, size = 92 }: { winRate: number; size?: number }) {
  const reduceMotion = useReduceMotion();
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, winRate));
  const good = pct >= 50;
  const color = good ? WIN_GREEN : LOSS_RED;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        {/* the 50 % mark */}
        <line x1={size - stroke * 1.6} y1={size / 2} x2={size} y2={size / 2} stroke="rgba(255,255,255,0.22)" strokeWidth={1} transform={`rotate(180 ${size / 2} ${size / 2})`} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="butt"
          strokeDasharray={circ}
          initial={false}
          animate={{ strokeDashoffset: circ * (1 - pct / 100), stroke: color }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.6, ease: EASE }}
          style={{ filter: `drop-shadow(0 0 4px ${color}55)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[19px] font-bold leading-none" style={{ color }}>
          <AnimatedNumber value={pct} format={(v) => formatPercent(Math.round(v))} />
        </span>
        <span className="mt-1 max-w-[62px] text-center text-[7.5px] uppercase leading-tight tracking-wider text-grey-faint">{t("Win rate")}</span>
      </div>
    </div>
  );
}

function kdaTone(ratio: number): string {
  if (ratio >= 4) return "text-[#f5d68a]";
  if (ratio >= 3) return "text-[#7fe39a]";
  if (ratio >= 2) return "text-gold-1";
  return "text-grey-1";
}

function StatTile({ label, children, accent }: { label: string; children: ReactNode; accent?: string }) {
  return (
    <div className="relative overflow-hidden border border-hex-line/80 bg-gradient-to-b from-hex-raised/40 to-hex-black/50 px-3 py-2">
      {accent && <span className="absolute inset-y-0 left-0 w-[2px]" style={{ backgroundColor: accent }} />}
      <div className="truncate text-[9.5px] uppercase tracking-client text-grey-faint">{label}</div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 font-display text-[15px] font-bold leading-tight text-gold-1">{children}</div>
    </div>
  );
}

/** Boxes in "Recent games at a glance" (computePlayerSummary keeps the last 20). */
const FORM_SLOTS = 20;

function BasicStatsAndRolesPanel({
  summary,
  averageEnemyTier,
  laneless = false,
  modeGames,
  scopeBadge,
  busy = false,
  className = "",
}: {
  summary: PlayerProfileSummary;
  averageEnemyTier?: AverageTierInfo;
  /** ARAM, Mayhem and Arena: no lanes, so no roles. */
  laneless?: boolean;
  /** The games behind these stats, for the augment picks of Mayhem and Arena. */
  modeGames?: MatchGame[];
  scopeBadge?: string;
  busy?: boolean;
  className?: string;
}) {
  const reduceMotion = useReduceMotion();
  const hasGames = summary.totalGames > 0;
  const hasAugmentData = !!modeGames?.some((g) => (g.participants[0]?.stats.augments?.length ?? 0) > 0);
  const kdaRatio = summary.avgDeaths > 0 ? (summary.avgKills + summary.avgAssists) / summary.avgDeaths : summary.avgKills + summary.avgAssists;
  const winShare = hasGames ? (summary.wins / Math.max(1, summary.wins + summary.losses)) * 100 : 0;
  const { multiKills, recentForm } = summary;
  const totalMulti = multiKills.double + multiKills.triple + multiKills.quadra + multiKills.penta;
  const highestMulti =
    multiKills.penta > 0
      ? `${multiKills.penta}× ${t("Pentakill")}`
      : multiKills.quadra > 0
        ? `${multiKills.quadra}× ${t("Quadrakill")}`
        : multiKills.triple > 0
          ? `${multiKills.triple}× ${t("Triplekill")}`
          : null;
  const formWins = recentForm.filter((r) => r === "W").length;
  let streak = 0;
  for (const r of recentForm) {
    if (r === recentForm[0]) streak++;
    else break;
  }
  const streakWin = recentForm[0] === "W";
  const barTransition = reduceMotion ? "" : "transition-[width] duration-500 ease-out";
  const bottomKind = summary.roles.length > 0 ? "roles" : !hasGames ? "none" : laneless && hasAugmentData ? "augments" : "empty";

  return (
    <Panel
      title={t("Basic stats")}
      actions={scopeBadge ? <span className="lol-chip">{scopeBadge}</span> : undefined}
      className={className}
      bodyClassName="flex flex-col gap-3.5 p-4"
    >
      {hasGames && (
        <div className="flex items-center gap-4">
          <WinRateRing winRate={summary.winRate} />
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-[22px] font-bold leading-none text-gold-1">
                  <AnimatedNumber value={summary.totalGames} format={(v) => formatNumber(Math.round(v))} />
                  <span className="ml-1.5 font-sans text-[11px] font-normal uppercase tracking-client text-grey-faint">{t("Matches")}</span>
                </span>
              </div>
              <div className="mt-1.5 flex h-1.5 w-full overflow-hidden bg-hex-black">
                <div className={`h-full ${barTransition}`} style={{ width: `${winShare}%`, backgroundColor: WIN_GREEN }} />
                <div className="h-full flex-1" style={{ backgroundColor: `${LOSS_RED}cc` }} />
              </div>
              <div className="mt-1 flex justify-between text-[10.5px] tabular-nums">
                <span className="text-[#7fe39a]">{t("{n} wins", { n: summary.wins })}</span>
                <span className="text-loss">{t("{n} losses", { n: summary.losses })}</span>
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-hex-line/70 pt-2">
              <span className={`font-display text-[18px] font-bold leading-none ${kdaTone(kdaRatio)}`}>
                <AnimatedNumber value={kdaRatio} format={(v) => v.toFixed(2)} />
                <span className="ml-1 font-sans text-[10px] font-normal uppercase tracking-client text-grey-faint">KDA</span>
              </span>
              <span className="whitespace-nowrap text-[12px] font-semibold tabular-nums">
                <span className="text-[#7fe39a]"><AnimatedNumber value={summary.avgKills} format={(v) => v.toFixed(1)} /></span>
                <span className="text-grey-3"> / </span>
                <span className="text-loss"><AnimatedNumber value={summary.avgDeaths} format={(v) => v.toFixed(1)} /></span>
                <span className="text-grey-3"> / </span>
                <span className="text-gold-2"><AnimatedNumber value={summary.avgAssists} format={(v) => v.toFixed(1)} /></span>
              </span>
            </div>
          </div>
        </div>
      )}

      <Collapse open={hasGames && (summary.avgDamage > 0 || summary.avgGold > 0)}>
        <div className="grid grid-cols-2 gap-1.5">
          <StatTile label={t("Average damage")} accent="#e8a849">
            {summary.avgDamage > 0 ? <AnimatedNumber value={summary.avgDamage} format={(v) => formatNumber(Math.round(v))} /> : "—"}
          </StatTile>
          <StatTile label={t("Average gold")} accent="#c8aa6e">
            <span className="text-gold-2">
              {summary.avgGold > 0 ? <AnimatedNumber value={summary.avgGold} format={(v) => formatNumber(Math.round(v))} /> : "—"}
            </span>
          </StatTile>
          <StatTile label={summary.avgKillParticipation !== null ? t("Kill participation") : t("Average game length")} accent="#39a8e8">
            <span className="text-win">
              {summary.avgKillParticipation !== null ? (
                <AnimatedNumber value={summary.avgKillParticipation} format={(v) => formatPercent(Math.round(v))} />
              ) : summary.avgDurationMin > 0 ? (
                duration(Math.round(summary.avgDurationMin * 60))
              ) : (
                "—"
              )}
            </span>
          </StatTile>
          <StatTile label={t("Multi-kills")} accent="#7fe39a">
            <AnimatedNumber value={totalMulti} format={(v) => formatNumber(Math.round(v))} />
            {highestMulti && <span className="truncate font-sans text-[10px] font-medium text-[#7fe39a]">{highestMulti}</span>}
          </StatTile>
        </div>
      </Collapse>

      <Collapse open={!!averageEnemyTier}>
        {averageEnemyTier && (
        <div className="flex items-center gap-3 border border-hex-line/80 bg-hex-black/35 px-2.5 py-1.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden">
            <GameImage src={rankEmblemUrl(averageEnemyTier.tier)} alt={averageEnemyTier.tier} className="h-[210%] w-[210%] max-w-none object-contain" />
          </div>
          <div className="min-w-0">
            <div className="text-[9.5px] uppercase tracking-client text-grey-faint">{t("Average enemies rating")}</div>
            <div className="truncate text-[13px] font-semibold" style={{ color: TIER_COLOR[averageEnemyTier.tier.toUpperCase()] ?? undefined }}>
              {formatRank(averageEnemyTier.tier, averageEnemyTier.division)}
              <span className="ml-1.5 text-[11px] font-normal text-grey-faint">
                ({t("Last {n} matches", { n: averageEnemyTier.matchCount })})
              </span>
            </div>
          </div>
        </div>
        )}
      </Collapse>

      {/* Roles, augment picks or why there are none: the block swaps with a fade while the panel eases to its new height. */}
      <AutoHeight>
      <FadeSwitch id={bottomKind}>
      {summary.roles.length > 0 && (
        <div className="border-t border-hex-line pt-3">
          <div className="mb-2 text-[10px] uppercase tracking-client text-grey-faint">{t("Most played roles")}</div>
          <div className="flex items-center gap-3.5">
            <RoleDonut roles={summary.roles} mainRole={summary.mainRole} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              {summary.roles.map((r) => (
                <motion.div
                  key={r.role}
                  layout={reduceMotion ? false : "position"}
                  transition={{ layout: { duration: 0.35, ease: EASE } }}
                  className="grid grid-cols-[52px_minmax(0,1fr)_26px_38px] items-center gap-2 text-[11.5px] tabular-nums"
                >
                  <span className="truncate font-medium text-gold-1">{t(r.labelKey)}</span>
                  <span className="h-1.5 bg-hex-black">
                    <span className={`block h-full ${barTransition}`} style={{ width: `${Math.max(3, r.pct)}%`, backgroundColor: r.color }} />
                  </span>
                  <span className="text-right text-grey-1" title={t("Games")}>{r.games}</span>
                  <span className={`text-right font-semibold ${r.winRate >= 50 ? "text-[#7fe39a]" : "text-loss"}`} title={t("WR")}>
                    {formatPercent(r.winRate)}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      )}
      {summary.roles.length === 0 && hasGames && laneless && hasAugmentData && (
        <div className="border-t border-hex-line pt-3">
          <div className="mb-2 text-[10px] uppercase tracking-client text-grey-faint">{t("Most picked augments")}</div>
          <MostPickedAugments games={modeGames ?? []} limit={4} />
        </div>
      )}
      {summary.roles.length === 0 && hasGames && !(laneless && hasAugmentData) && (
        <div className="border-t border-hex-line pt-3">
          <div className="mb-2 text-[10px] uppercase tracking-client text-grey-faint">{t("Most played roles")}</div>
          <div className="flex h-[84px] items-center justify-center border border-dashed border-hex-line px-4 text-center text-[11.5px] leading-snug text-grey-faint">
            {laneless
              ? t("This mode has no lanes, so no role is assigned in its games.")
              : t("Not enough games with lane data to work out roles.")}
          </div>
        </div>
      )}
      </FadeSwitch>
      </AutoHeight>

      {recentForm.length > 0 && (
        <div className="mt-auto flex flex-col gap-1.5 border-t border-hex-line pt-3">
          <div className="flex items-center justify-between gap-2 whitespace-nowrap text-[10px] uppercase tracking-client">
            <span className="text-grey-faint">{t("Recent games")}</span>
            <span className="flex items-center gap-2 tabular-nums text-grey-2">
              <span>{t("{w}W {l}L", { w: formWins, l: recentForm.length - formWins })}</span>
              {streak >= 2 && (
                <span className={`font-semibold ${streakWin ? "text-[#7fe39a]" : "text-loss"}`}>
                  {streakWin ? t("Win streak ({n})", { n: streak }) : t("Loss streak ({n})", { n: streak })}
                </span>
              )}
            </span>
          </div>
          {/* A fixed row of slots: boxes never resize as games arrive, a slot just fills in. */}
          <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${FORM_SLOTS}, minmax(0, 1fr))` }}>
            {Array.from({ length: FORM_SLOTS }, (_, idx) => {
              const res = recentForm[idx];
              if (!res) return <span key={idx} className="h-6 border border-hex-line/50 bg-hex-black/30" />;
              return (
                <motion.span
                  key={idx}
                  title={res === "W" ? t("Victory") : t("Defeat")}
                  initial={reduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2, delay: reduceMotion ? 0 : idx * 0.012, ease: EASE }}
                  className={`flex h-6 items-center justify-center border text-[10px] font-bold transition-colors duration-200 ${
                    res === "W" ? "border-[#7fe39a]/45 bg-[#7fe39a]/15 text-[#7fe39a]" : "border-loss/45 bg-loss/15 text-loss"
                  }`}
                >
                  {res === "W" ? t("W") : t("L")}
                </motion.span>
              );
            })}
          </div>
        </div>
      )}
      <PanelBusyOverlay show={busy} />
    </Panel>
  );
}

const AUGMENT_RARITY_COLOR: Record<string, string> = { kPrismatic: "#c98fff", kGold: "#c8aa6e", kSilver: "#a0a8b0" };

/** Arena / ARAM: Mayhem: the augments picked most often in these games, with how they went. */
function MostPickedAugments({ games, limit = 5 }: { games: MatchGame[]; limit?: number }) {
  const reduceMotion = useReduceMotion();
  const { data: augmentsRaw } = useGameData<ClientAugment[]>("cherry-augments.json");
  const byId = useMemo(() => (augmentsRaw ? new Map(augmentsRaw.map((a) => [a.id, a])) : null), [augmentsRaw]);
  const rows = useMemo(() => {
    const picks = new Map<number, { n: number; wins: number }>();
    let withData = 0;
    for (const g of games) {
      const s = g.participants[0]?.stats;
      if (!s?.augments?.length || g.gameDuration < 300) continue;
      withData++;
      for (const id of new Set(s.augments)) {
        const cur = picks.get(id) ?? { n: 0, wins: 0 };
        cur.n++;
        if (s.win) cur.wins++;
        picks.set(id, cur);
      }
    }
    const list = [...picks.entries()]
      .map(([id, v]) => ({ id, ...v, rate: (v.n / Math.max(1, withData)) * 100, wr: (v.wins / v.n) * 100 }))
      .sort((a, b) => b.n - a.n || b.wr - a.wr)
      .slice(0, limit);
    return { list, withData };
  }, [games, limit]);
  if (rows.list.length === 0) return null;
  const max = rows.list[0]!.n;
  return (
    <div className="flex flex-col gap-1.5">
      {rows.list.map((r, idx) => {
        const aug = byId?.get(r.id);
        const color = (aug && AUGMENT_RARITY_COLOR[aug.rarity]) ?? "#a0a8b0";
        const name = augmentLabel(aug, r.id, t("Empowered ability"));
        return (
          <motion.div
            key={r.id}
            layout={reduceMotion ? false : "position"}
            initial={reduceMotion ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25, delay: reduceMotion ? 0 : idx * 0.04, ease: EASE, layout: { duration: 0.35, ease: EASE } }}
            className="grid grid-cols-[24px_minmax(0,1fr)_60px_26px_38px] items-center gap-2 text-[11.5px] tabular-nums"
          >
            <span className="flex h-6 w-6 items-center justify-center overflow-hidden border bg-hex-black" style={{ borderColor: `${color}99` }}>
              {aug?.augmentSmallIconPath && <GameImage src={lcuAssetUrl(aug.augmentSmallIconPath)} alt="" className="h-full w-full" />}
            </span>
            <span className="truncate font-medium text-gold-1" title={name}>
              {name}
            </span>
            <span className="h-1.5 bg-hex-black" title={t("Picked in {p} of games", { p: formatPercent(Math.round(r.rate)) })}>
              <motion.span
                className="block h-full"
                style={{ backgroundColor: color }}
                initial={reduceMotion ? false : { width: 0 }}
                animate={{ width: `${Math.max(4, (r.n / max) * 100)}%` }}
                transition={{ duration: 0.5, delay: reduceMotion ? 0 : 0.1 + idx * 0.04, ease: EASE }}
              />
            </span>
            <span className="text-right text-grey-1" title={t("Games")}>
              {r.n}
            </span>
            <span className={`text-right font-semibold ${r.wr >= 50 ? "text-[#7fe39a]" : "text-loss"}`} title={t("WR")}>
              {formatPercent(Math.round(r.wr))}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
}

function RoleDonut({ roles, mainRole }: { roles: RoleStat[]; mainRole: RoleStat | null }) {
  const size = 84;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const total = Math.max(1, roles.reduce((acc, r) => acc + r.games, 0));
  let offset = 0;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        {roles.map((r) => {
          const frac = r.games / total;
          const len = frac * circ;
          const dashOffset = -offset;
          offset += len;
          return (
            <circle
              key={r.role}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={r.color}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(0, len - 1.5)} ${circ}`}
              strokeDashoffset={dashOffset}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[9px] uppercase tracking-client text-grey-faint">{t("Main")}</span>
        <span className="max-w-[54px] truncate font-display text-[10.5px] font-bold text-gold-1">
          {mainRole ? t(mainRole.labelKey) : "—"}
        </span>
      </div>
    </div>
  );
}

interface ChartPoint {
  key: string;
  rawKey: string;
  xLabel: string;
  tooltipTitle: string;
  tier: string;
  division: string;
  lp: number;
  score: number;
  color: string;
  isCurrent: boolean;
  deltaLp?: number;
  estimated?: boolean;
  /** Point in time, for charts drawn on a time axis. */
  timestamp?: number;
  /** Part of the inactivity-decay tail (drawn dashed). */
  decay?: boolean;
}

interface GridLine {
  key: string;
  y: number;
  label?: string;
}

interface XBox {
  left: number;
  right: number;
}

function estimateLabelBox(x: number, label: string, index: number, total: number): XBox {
  const estW = Math.max(18, label.length * 5.6);
  if (total > 1 && index === 0) return { left: x, right: x + estW };
  if (total > 1 && index === total - 1) return { left: x - estW, right: x };
  return { left: x - estW / 2, right: x + estW / 2 };
}

function selectVisibleXLabels(
  items: { x: number; xLabel: string }[],
  priorityIndices: (number | null)[],
  minPxGap = 10,
): Set<number> {
  const n = items.length;
  const chosen = new Set<number>();
  const boxes: XBox[] = [];

  const tryAdd = (idx: number) => {
    if (idx < 0 || idx >= n || chosen.has(idx)) return;
    const item = items[idx]!;
    if (!item.xLabel) return;
    const box = estimateLabelBox(item.x, item.xLabel, idx, n);
    if (boxes.every((b) => box.right + minPxGap <= b.left || b.right + minPxGap <= box.left)) {
      chosen.add(idx);
      boxes.push(box);
    }
  };

  for (const idx of priorityIndices) {
    if (idx !== null) tryAdd(idx);
  }
  tryAdd(0);
  tryAdd(n - 1);
  const step = n <= 6 ? 1 : Math.ceil(n / 5);
  for (let i = step; i < n - 1; i += step) {
    tryAdd(i);
  }
  return chosen;
}

function buildDetailedGridLines(
  yMin: number,
  yMax: number,
  ySpan: number,
  padT: number,
  plotH: number,
  lang: string,
): GridLine[] {
  const toY = (s: number) => padT + (1 - (s - yMin) / ySpan) * plotH;
  const lines: GridLine[] = [];

  if (yMin >= 2800) {
    // Master+ continuous LP ladder
    const lpMin = Math.max(0, yMin - 2800);
    const lpMax = Math.max(lpMin + 40, yMax - 2800);
    const lpRange = lpMax - lpMin;
    const steps = [25, 50, 100, 200, 250, 500, 1000];
    const step = steps.find((st) => lpRange / st <= 4.2) ?? 500;
    const first = Math.ceil(lpMin / step) * step;
    const mCode = shortTierCode("MASTER", lang);
    for (let lp = first; lp <= lpMax; lp += step) {
      const y = toY(2800 + lp);
      if (y >= padT - 2 && y <= padT + plotH + 2 && lines.every((l) => Math.abs(l.y - y) >= 18)) {
        lines.push({ key: `lp-${lp}`, y, label: `${mCode} ${lp}` });
      }
    }
    return lines;
  }

  const step = ySpan >= 1100 ? 400 : ySpan >= 240 ? 100 : 50;
  const first = Math.ceil(yMin / step) * step;
  for (let s = first; s <= yMax; s += step) {
    const y = toY(s);
    if (y >= padT - 2 && y <= padT + plotH + 2 && lines.every((l) => Math.abs(l.y - y) >= 18)) {
      lines.push({ key: `s-${s}`, y, label: shortRankAtScore(s, lang) });
    }
  }
  return lines;
}

function formatChartDate(ts: number, includeTime = false): string {
  if (!ts || !Number.isFinite(ts)) return "";
  const dt = new Date(ts);
  if (includeTime && (dt.getHours() !== 0 || dt.getMinutes() !== 0)) {
    return new Intl.DateTimeFormat(localeTag(), {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dt);
  }
  return new Intl.DateTimeFormat(localeTag(), { month: "short", day: "numeric" }).format(dt);
}

function pickHigherRank(
  a: { tier: string; division: string; lp: number; color: string } | null,
  b: { tier: string; division: string; lp: number; color?: string } | null | undefined,
  continuousApex: boolean,
): { tier: string; division: string; lp: number; color: string } | null {
  if (!b || !isRanked(b.tier)) return a;
  const bColor = b.color ?? TIER_COLOR[b.tier.toUpperCase()] ?? "#c8aa6e";
  if (!a) return { tier: b.tier, division: b.division, lp: b.lp, color: bColor };
  const sA = rankScore(a.tier, a.division, a.lp, continuousApex);
  const sB = rankScore(b.tier, b.division, b.lp, continuousApex);
  if (sB > sA || (sB === sA && (b.lp || 0) > (a.lp || 0))) {
    return { tier: b.tier, division: b.division, lp: b.lp, color: bColor };
  }
  return a;
}

const RANK_CHART_W = 340;
const RANK_CHART_H = 132;
const RANK_CHART_PAD_L = 38;
const RANK_CHART_PAD_R = 14;

interface ZoomDomain {
  key: string;
  min: number;
  max: number;
  /** Smallest window the user can zoom into. */
  minRange: number;
}

const DAY_MS = 86_400_000;

/** Evenly spaced date ticks for a time axis: days, weeks or calendar months, about 3–5 of them. */
function buildTimeTicks(start: number, end: number): { ts: number; label: string }[] {
  const span = end - start;
  if (!(span > 0)) return [];
  const dayFmt = new Intl.DateTimeFormat(localeTag(), { month: "short", day: "numeric" });
  const out: { ts: number; label: string }[] = [];
  const dayStep = [1, 2, 3, 7, 14].find((d) => span / (d * DAY_MS) <= 5);
  if (dayStep) {
    const first = new Date(start);
    first.setHours(0, 0, 0, 0);
    if (dayStep === 7 || dayStep === 14) {
      // Weeks start on Monday.
      first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    }
    for (let d = new Date(first); d.getTime() <= end; d.setDate(d.getDate() + dayStep)) {
      if (d.getTime() >= start) out.push({ ts: d.getTime(), label: dayFmt.format(d) });
    }
    return out;
  }
  const monthStep = [1, 2, 3, 6].find((m) => span / (m * 30.44 * DAY_MS) <= 5) ?? 12;
  const multiYear = new Date(start).getFullYear() !== new Date(end).getFullYear();
  const monthFmt = new Intl.DateTimeFormat(localeTag(), { month: "short" });
  const monthYearFmt = new Intl.DateTimeFormat(localeTag(), { month: "short", year: "2-digit" });
  const d = new Date(start);
  d.setHours(0, 0, 0, 0);
  d.setDate(1);
  if (d.getTime() < start) d.setMonth(d.getMonth() + 1);
  while (d.getMonth() % monthStep !== 0) d.setMonth(d.getMonth() + 1);
  for (; d.getTime() <= end; d.setMonth(d.getMonth() + monthStep)) {
    out.push({ ts: d.getTime(), label: (multiYear && d.getMonth() === 0 ? monthYearFmt : monthFmt).format(d) });
  }
  return out;
}

/**
 * The chart's hover card, measured after it renders and placed above its point (below when there
 * is no room), always kept inside the chart box so it never spills over the panel's edge.
 */
function ChartTooltip({
  svgRef,
  x,
  y,
  contentKey,
  children,
}: {
  svgRef: RefObject<SVGSVGElement | null>;
  x: number;
  y: number;
  contentKey: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    const svg = svgRef.current;
    const box = tip?.offsetParent as HTMLElement | null;
    const ctm = svg?.getScreenCTM();
    if (!tip || !svg || !box || !ctm) return;
    // Measure at the box's left edge, where nothing squeezes it, not where the last point put it.
    tip.style.left = "0px";
    tip.style.top = "0px";
    const pt = new DOMPoint(x, y).matrixTransform(ctm);
    const b = box.getBoundingClientRect();
    const px = pt.x - b.left - box.clientLeft;
    const py = pt.y - b.top - box.clientTop;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const pad = 4;
    const gap = 10;
    const left = Math.max(pad, Math.min(box.clientWidth - w - pad, px - w / 2));
    let top = py - h - gap;
    if (top < pad) top = Math.max(pad, Math.min(box.clientHeight - h - pad, py + gap));
    setPos({ left, top });
  }, [svgRef, x, y, contentKey]);
  return (
    <div
      ref={ref}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}
      className="pointer-events-none absolute z-20 flex max-w-[calc(100%-8px)] items-center gap-2 whitespace-nowrap border border-gold-4/80 bg-hex-black/95 px-2.5 py-1.5 shadow-lg shadow-black/80"
    >
      {children}
    </div>
  );
}

function switchKeyFor(selected: string, isSeasonView: boolean): string {
  return isSeasonView ? `season-${selected}` : "all";
}

function RankHistoryChart({
  previousSeasons,
  currentRank,
  otherQueueRank,
  currentSeasonHigh,
  lpHistory,
  lpTimeline,
  games,
  queueId = 420,
  passive = false,
  fill = false,
  inDialog = false,
}: {
  previousSeasons?: PreviousSeasonBadge[];
  currentRank?: RankedQueue;
  otherQueueRank?: RankedQueue;
  currentSeasonHigh?: LpHistoryPoint;
  lpHistory?: LpHistoryPoint[];
  lpTimeline?: LpTimelineEntry[];
  games?: MatchGame[];
  queueId?: number;
  passive?: boolean;
  /**
   * The plot fills the height its container gives it (at least its usual size), drawn at its real
   * pixel size. Its own height never pushes the container: it only takes what is there.
   */
  fill?: boolean;
  /** Drawn inside the large dialog: no button to open it larger. */
  inDialog?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const [fillSize, setFillSize] = useState<{ w: number; h: number } | null>(null);
  const chartW = fill && fillSize ? fillSize.w : RANK_CHART_W;
  const chartH = fill && fillSize ? fillSize.h : RANK_CHART_H;
  const chartHRef = useRef(chartH);
  chartHRef.current = chartH;
  const chartWRef = useRef(chartW);
  chartWRef.current = chartW;
  // The small chart opens as a large one in a dialog that grows out of it.
  const morph = useMorph();
  const lang = useLang();
  const reduceMotion = useReduceMotion();
  const [selectedSeason, setSelectedSeason] = useState("all");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  // Zoomed window over the x axis, in the axis' own units (time in ms, or point index). Tied to a
  // key so it resets on its own when the season or the series changes.
  const [zoom, setZoom] = useState<{ key: string; start: number; end: number } | null>(null);
  const zoomCtxRef = useRef<(ZoomDomain & { vs: number; ve: number; enabled: boolean; n: number }) | null>(null);
  const dragRef = useRef<{ x: number; vs: number; ve: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const wheelCleanupRef = useRef<(() => void) | null>(null);

  /** Mouse x → fraction across the plot area (0..1), honouring the SVG's letterboxing. */
  const plotFraction = useCallback((clientX: number): number => {
    const el = svgRef.current;
    if (!el) return 0.5;
    const rect = el.getBoundingClientRect();
    const scale = Math.min(rect.width / chartWRef.current, rect.height / chartHRef.current) || 1;
    const offsetX = (rect.width - chartWRef.current * scale) / 2;
    const svgX = (clientX - rect.left - offsetX) / scale;
    const plotW = chartWRef.current - RANK_CHART_PAD_L - RANK_CHART_PAD_R;
    return Math.min(1, Math.max(0, (svgX - RANK_CHART_PAD_L) / plotW));
  }, []);

  const applyWindow = useCallback((ctx: ZoomDomain, start: number, end: number) => {
    const full = ctx.max - ctx.min;
    const range = Math.min(full, Math.max(ctx.minRange, end - start));
    if (range >= full * 0.999) {
      setZoom(null);
      return;
    }
    const ns = Math.min(ctx.max - range, Math.max(ctx.min, start));
    setZoom({ key: ctx.key, start: ns, end: ns + range });
  }, []);

  // Native, non-passive wheel listener so zooming doesn't also scroll the page.
  const chartBoxRef = useCallback(
    (el: HTMLDivElement | null) => {
      wheelCleanupRef.current?.();
      wheelCleanupRef.current = null;
      if (!el) return;
      // Filling the dialog: the plot is drawn at the box's own size (less its padding).
      const ro = fill
        ? new ResizeObserver(() => {
            const w = Math.max(200, Math.round(el.clientWidth - 12));
            const h = Math.max(RANK_CHART_H, Math.round(el.clientHeight - 10));
            setFillSize((cur) => (cur && cur.w === w && cur.h === h ? cur : { w, h }));
          })
        : null;
      ro?.observe(el);
      const onWheel = (e: WheelEvent) => {
        const ctx = zoomCtxRef.current;
        if (!ctx || !ctx.enabled || ctx.n < 3) return;
        e.preventDefault();
        const range = ctx.ve - ctx.vs;
        if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          const d = (e.shiftKey ? e.deltaY : e.deltaX) || e.deltaY;
          const shift = (Math.sign(d) * range) / 8;
          applyWindow(ctx, ctx.vs + shift, ctx.ve + shift);
          return;
        }
        const fx = plotFraction(e.clientX);
        const anchor = ctx.vs + fx * range;
        const factor = e.deltaY < 0 ? 0.8 : 1.25;
        const next = Math.min(ctx.max - ctx.min, Math.max(ctx.minRange, range * factor));
        applyWindow(ctx, anchor - fx * next, anchor - fx * next + next);
      };
      el.addEventListener("wheel", onWheel, { passive: false });
      wheelCleanupRef.current = () => {
        el.removeEventListener("wheel", onWheel);
        ro?.disconnect();
      };
    },
    [applyWindow, plotFraction, fill],
  );

  const allPoints = useMemo<ChartPoint[]>(() => {
    const sorted = [...(previousSeasons ?? [])]
      .filter((ps) => isRanked(ps.tier))
      .sort((a, b) => a.seasonId - b.seasonId);
    const seenKeys = new Set<string>();
    const list: ChartPoint[] = sorted.map((ps, idx) => {
      const rawKey = `season-${ps.seasonId}`;
      let key = rawKey;
      if (seenKeys.has(key)) {
        const slug = ps.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        key = `${rawKey}-${slug || idx}`;
        if (seenKeys.has(key)) key = `${rawKey}-${idx}`;
      }
      seenKeys.add(key);
      return {
        key,
        rawKey,
        xLabel: displaySeasonLabel(ps.label),
        tooltipTitle: displaySeasonLabel(ps.label),
        tier: ps.tier,
        division: ps.division,
        lp: ps.lp,
        score: rankScore(ps.tier, ps.division, ps.lp, false),
        color: TIER_COLOR[ps.tier.toUpperCase()] ?? "#c8aa6e",
        isCurrent: false,
      };
    });
    if (currentRank && isRanked(currentRank.tier)) {
      list.push({
        key: "current",
        rawKey: "current",
        xLabel: t("Current"),
        tooltipTitle: t("Current"),
        tier: currentRank.tier,
        division: currentRank.division,
        lp: currentRank.leaguePoints,
        score: rankScore(currentRank.tier, currentRank.division, currentRank.leaguePoints, false),
        color: TIER_COLOR[currentRank.tier.toUpperCase()] ?? "#c8aa6e",
        isCurrent: true,
      });
    }
    return list;
  }, [previousSeasons, currentRank]);

  const allOverviewPoints = useMemo<ChartPoint[]>(() => {
    if (allPoints.length === 0) return allPoints;
    if (allPoints.length > 3 || !currentRank || !isRanked(currentRank.tier)) return allPoints;
    const curSeries = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons,
      currentRank,
      otherQueueRank,
      currentSeasonHigh,
      lpHistory,
      lpTimeline,
      games: games ?? [],
      queueId,
    });
    if (curSeries.points.length < 2) return allPoints;

    const pastPoints = allPoints.filter((p) => !p.isCurrent);
    const maxSample = 28;
    const rawPts = curSeries.points;
    let picked: LpHistoryPoint[];
    if (rawPts.length <= maxSample) {
      picked = [...rawPts];
    } else {
      const scores = rawPts.map((pt) => rankScore(pt.tier, pt.division, pt.lp, true));
      const idxSet = new Set<number>([0, rawPts.length - 1]);
      let peakIdx = 0;
      let peakScore = -1;
      let minIdx = 0;
      let minScore = Number.POSITIVE_INFINITY;
      scores.forEach((s, idx) => {
        if (s > peakScore) {
          peakScore = s;
          peakIdx = idx;
        }
        if (s < minScore) {
          minScore = s;
          minIdx = idx;
        }
      });
      idxSet.add(peakIdx);
      idxSet.add(minIdx);
      rawPts.forEach((pt, idx) => {
        if (pt.decay) {
          idxSet.add(idx);
          if (idx > 0) idxSet.add(idx - 1);
        }
      });

      // Preserve local extrema and sharp LP drops (e.g. rank decay / demotion dips).
      const notable: { idx: number; weight: number }[] = [];
      for (let i = 1; i < rawPts.length - 1; i++) {
        const prev = scores[i - 1]!;
        const cur = scores[i]!;
        const next = scores[i + 1]!;
        const dropFromPrev = prev - cur;
        const isLocalPeak = cur > prev && cur >= next;
        const isLocalValley = cur < prev && cur <= next;
        if (dropFromPrev >= 35) {
          // Keep both the point right before the drop and the bottom of the drop.
          notable.push({ idx: i - 1, weight: dropFromPrev + 50 });
          notable.push({ idx: i, weight: dropFromPrev + 60 });
        } else if (isLocalPeak || isLocalValley) {
          const prominence = Math.abs(cur - prev) + Math.abs(cur - next);
          if (prominence >= 20) notable.push({ idx: i, weight: prominence });
        }
      }
      notable.sort((a, b) => b.weight - a.weight);
      const maxNotable = Math.floor(maxSample * 0.65);
      for (const item of notable) {
        if (idxSet.size >= maxNotable) break;
        idxSet.add(item.idx);
      }

      for (let i = 1; i < maxSample - 1 && idxSet.size < maxSample; i++) {
        const idx = Math.round((i / (maxSample - 1)) * (rawPts.length - 1));
        idxSet.add(idx);
      }
      picked = [...idxSet].sort((a, b) => a - b).map((i) => rawPts[i]!);
    }
    const expandedCurrent: ChartPoint[] = picked.map((pt, idx) => {
      const isLast = idx === picked.length - 1;
      const dateStr = formatChartDate(pt.timestamp, false);
      const fullDateStr = formatChartDate(pt.timestamp, true);
      return {
        key: isLast ? "current" : `current-lp-${idx}-${pt.timestamp}`,
        rawKey: "current",
        xLabel: isLast ? t("Current") : idx === 0 && pastPoints.length === 0 ? dateStr || t("Current") : dateStr || "",
        tooltipTitle: pt.decay
          ? `${isLast ? t("Current") : fullDateStr || dateStr} · ${isLast ? t("Inactivity decay") : t("Decay starts")}`
          : isLast
            ? t("Current")
            : fullDateStr || dateStr || t("Current"),
        tier: pt.tier,
        division: pt.division,
        lp: pt.lp,
        score: rankScore(pt.tier, pt.division, pt.lp, false),
        color: TIER_COLOR[pt.tier.toUpperCase()] ?? "#c8aa6e",
        isCurrent: isLast,
        deltaLp: pt.deltaLp,
        estimated: pt.estimated,
        timestamp: pt.timestamp,
        decay: pt.decay,
      };
    });
    return [...pastPoints, ...expandedCurrent];
  }, [allPoints, previousSeasons, currentRank, otherQueueRank, currentSeasonHigh, lpHistory, lpTimeline, games, queueId]);

  const effectiveSelected =
    selectedSeason !== "all" && allPoints.some((p) => p.key === selectedSeason) ? selectedSeason : "all";
  const selectedAllPt =
    effectiveSelected !== "all" ? allPoints.find((p) => p.key === effectiveSelected) ?? null : null;

  const seasonSeries = useMemo(() => {
    if (effectiveSelected === "all" || !selectedAllPt) return null;
    return buildSeasonLpSeries({
      selectedSeasonKey: selectedAllPt.rawKey,
      previousSeasons,
      currentRank,
      otherQueueRank,
      currentSeasonHigh,
      lpHistory,
      lpTimeline,
      games: games ?? [],
      queueId,
    });
  }, [effectiveSelected, selectedAllPt, previousSeasons, currentRank, otherQueueRank, currentSeasonHigh, lpHistory, lpTimeline, games, queueId]);

  if (allPoints.length === 0) return null;

  const isSeasonView = effectiveSelected !== "all" && !!selectedAllPt;
  const detailedPts = seasonSeries?.points ?? [];
  const isDetailedCurve = isSeasonView && detailedPts.length >= 2;
  const isSingleCheckpoint = isSeasonView && detailedPts.length <= 1;

  const selectOptions = [
    { value: "all", label: t("All seasons") },
    ...allPoints.map((p) => ({
      value: p.key,
      label: `${p.xLabel} · ${formatRank(p.tier, p.division)}`,
    })),
  ];

  const handleSelectChange = (val: string) => {
    setHoveredIdx(null);
    setSelectedSeason(val);
  };

  const singleCheckpoint = isSingleCheckpoint ? detailedPts[0] : null;
  const selectedBadge = isSeasonView && effectiveSelected !== "current"
    ? previousSeasons?.find((ps) => `season-${ps.seasonId}` === selectedAllPt?.rawKey)
    : undefined;
  const chartPoints: ChartPoint[] = isDetailedCurve
    ? detailedPts.map((pt, idx) => {
        const dateStr = formatChartDate(pt.timestamp, false);
        const fullDateStr = formatChartDate(pt.timestamp, true);
        const ptLabel = pt.label ? displaySeasonLabel(pt.label) : "";
        const xLabel = ptLabel || dateStr || `#${idx + 1}`;
        const baseTitle = pt.label
          ? dateStr
            ? `${ptLabel} · ${dateStr}`
            : ptLabel
          : fullDateStr || selectedAllPt?.xLabel || "";
        const isLastPt = idx === detailedPts.length - 1;
        const tooltipTitle = pt.decay
          ? `${isLastPt && effectiveSelected === "current" ? t("Current") : baseTitle} · ${isLastPt ? t("Inactivity decay") : t("Decay starts")}`
          : baseTitle;
        return {
          key: `lp-${idx}-${pt.timestamp}`,
          rawKey: selectedAllPt?.rawKey ?? effectiveSelected,
          xLabel,
          tooltipTitle,
          tier: pt.tier,
          division: pt.division,
          lp: pt.lp,
          score: rankScore(pt.tier, pt.division, pt.lp, true),
          color: TIER_COLOR[pt.tier.toUpperCase()] ?? "#c8aa6e",
          isCurrent: idx === detailedPts.length - 1 && effectiveSelected === "current",
          deltaLp: pt.deltaLp,
          estimated: pt.estimated,
          timestamp: pt.timestamp,
          decay: pt.decay,
        };
      })
    : allOverviewPoints;

  const W = chartW;
  const H = chartH;
  const PAD_L = RANK_CHART_PAD_L;
  const PAD_R = RANK_CHART_PAD_R;
  const PAD_T = 16;
  const PAD_B = 24;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  // Points with a date (the matches of a season) sit on a real time axis, so gaps (breaks,
  // decay) keep their length. Earlier seasons in the overview have no date: they take evenly
  // spaced slots on the left, before the current season's time axis.
  const nAll = chartPoints.length;
  const hasTs = (p: ChartPoint) => typeof p.timestamp === "number" && Number.isFinite(p.timestamp) && p.timestamp > 0;
  const firstTimed = chartPoints.findIndex(hasTs);
  const timeAxis =
    firstTimed >= 0 &&
    nAll - firstTimed >= 2 &&
    chartPoints.slice(firstTimed).every(hasTs) &&
    chartPoints[nAll - 1]!.timestamp! > chartPoints[firstTimed]!.timestamp!;
  const pastCount = timeAxis ? firstTimed : 0;
  const t0 = timeAxis ? chartPoints[firstTimed]!.timestamp! : 0;
  const timedSpan = timeAxis ? chartPoints[nAll - 1]!.timestamp! - t0 : 0;
  const pastFrac = Math.min(0.3, 0.12 * pastCount);
  const slotU = pastCount > 0 ? (pastFrac * timedSpan) / ((1 - pastFrac) * pastCount) : 0;
  const timedStartU = pastCount * slotU;
  const tsToU = (ts: number) => timedStartU + (ts - t0);
  const uArr = chartPoints.map((p, i) => (!timeAxis ? i : i < pastCount ? i * slotU : tsToU(p.timestamp!)));
  const uOf = (_p: ChartPoint, i: number) => uArr[i]!;
  const uMin = nAll ? uArr[0]! : 0;
  const uMax = nAll ? uArr[nAll - 1]! : 0;
  const fullSpan = uMax - uMin;
  const zoomKey = `${switchKeyFor(effectiveSelected, isSeasonView)}:${nAll}:${timeAxis ? `t${pastCount}` : "i"}`;
  const domain: ZoomDomain = {
    key: zoomKey,
    min: uMin,
    max: uMax,
    minRange: timeAxis ? Math.min(fullSpan, Math.max(fullSpan / 80, 6 * 3_600_000)) : Math.min(fullSpan, 4),
  };
  const activeZoom = zoom && zoom.key === zoomKey && nAll >= 3 && fullSpan > 0 ? zoom : null;
  const vs = activeZoom ? activeZoom.start : uMin;
  const ve = activeZoom ? activeZoom.end : uMax;
  zoomCtxRef.current = { ...domain, n: nAll, vs, ve, enabled: !passive && fullSpan > 0 };
  let iLo = 0;
  let iHi = nAll - 1;
  if (activeZoom) {
    // Visible points plus one neighbour on each side, so the line runs to the plot edges.
    while (iLo < nAll - 1 && uOf(chartPoints[iLo + 1]!, iLo + 1) <= vs) iLo++;
    while (iHi > 0 && uOf(chartPoints[iHi - 1]!, iHi - 1) >= ve) iHi--;
  }
  const windowPoints = activeZoom ? chartPoints.slice(iLo, iHi + 1) : chartPoints;
  const isZoomed = !!activeZoom;

  const rawMin = Math.min(...windowPoints.map((p) => p.score));
  const rawMax = Math.max(...windowPoints.map((p) => p.score));
  const minSpan = isDetailedCurve ? 80 : 400;
  const span = Math.max(minSpan, rawMax - rawMin);
  const pad = Math.max(isDetailedCurve ? 30 : 120, Math.round(span * 0.22));
  const yMin = Math.max(0, rawMin - pad);
  const yMax = rawMax + pad;
  const ySpan = Math.max(1, yMax - yMin);

  const xSpan = Math.max(1e-6, ve - vs);
  const uToX = (u: number) => PAD_L + ((u - vs) / xSpan) * plotW;
  const plotted = windowPoints.map((p, j) => {
    const i = activeZoom ? iLo + j : j;
    const u = uOf(p, i);
    const eps = xSpan * 1e-6;
    return {
      ...p,
      x: nAll === 1 ? PAD_L + plotW / 2 : uToX(u),
      y: PAD_T + (1 - (p.score - yMin) / ySpan) * plotH,
      inView: u >= vs - eps && u <= ve + eps,
    };
  });
  const timedPlotted = (p: ChartPoint) => timeAxis && hasTs(p);

  const overviewTierLines: GridLine[] = !isDetailedCurve
    ? TIER_ORDER.map<GridLine | null>((tier, idx) => {
        const score = idx * 400;
        if (score < yMin || score > yMax) return null;
        return {
          key: tier,
          y: PAD_T + (1 - (score - yMin) / ySpan) * plotH,
          label: `${shortTierCode(tier, lang)}${idx < 7 ? "4" : ""}`,
        };
      }).filter((g): g is GridLine => g !== null)
    : [];

  const gridLines: GridLine[] = isDetailedCurve
    ? buildDetailedGridLines(yMin, yMax, ySpan, PAD_T, plotH, lang)
    : overviewTierLines.length >= 2
      ? overviewTierLines
      : buildDetailedGridLines(yMin, yMax, ySpan, PAD_T, plotH, lang);

  const linePath =
    plotted.length >= 2
      ? plotted.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")
      : "";
  // Solid line through played matches; the inactivity-decay tail is drawn dashed on top of it.
  const firstDecayIdx = plotted.findIndex((p) => p.decay);
  const solidPts = firstDecayIdx > 0 ? plotted.slice(0, firstDecayIdx) : firstDecayIdx === 0 ? [] : plotted;
  const decayPts = firstDecayIdx > 0 ? plotted.slice(firstDecayIdx - 1) : firstDecayIdx === 0 ? plotted : [];
  const toPath = (pts: { x: number; y: number }[]) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const solidPath = solidPts.length >= 2 ? toPath(solidPts) : "";
  const decayPath = decayPts.length >= 2 ? toPath(decayPts) : "";
  const firstPt = plotted[0]!;
  const lastPt = plotted[plotted.length - 1]!;
  const areaPath =
    plotted.length >= 2
      ? `${linePath} L ${lastPt.x.toFixed(1)} ${(PAD_T + plotH).toFixed(1)} L ${firstPt.x.toFixed(1)} ${(PAD_T + plotH).toFixed(1)} Z`
      : "";

  const activeHoveredIdx = !passive && hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < plotted.length ? hoveredIdx : null;
  const hoveredPt = activeHoveredIdx !== null ? plotted[activeHoveredIdx]! : null;
  // On a time axis dated points get date ticks instead of their own labels (except "Current").
  const visibleLabels = selectVisibleXLabels(
    plotted.map((p) => (p.inView && (!timedPlotted(p) || p.isCurrent) ? p : { ...p, xLabel: "" })),
    timeAxis ? [] : [activeHoveredIdx],
  );
  const labelBoxes = plotted
    .map((p, i) => (visibleLabels.has(i) ? estimateLabelBox(p.x, p.xLabel, i, plotted.length) : null))
    .filter((b): b is XBox => b !== null);
  const timeTicks = timeAxis && ve > timedStartU
    ? buildTimeTicks(t0 + Math.max(0, vs - timedStartU), t0 + (ve - timedStartU))
        .map((tk) => ({ ...tk, x: uToX(tsToU(tk.ts)) }))
        .filter((tk) => {
          const box = estimateLabelBox(tk.x, tk.label, 1, 3);
          return labelBoxes.every((b) => box.right + 6 <= b.left || b.right + 6 <= box.left);
        })
    : [];

  const visibleCount = plotted.filter((p) => p.inView).length;
  const baseDotR =
    visibleCount <= 8 ? 3.8 : visibleCount <= 18 ? 3 : visibleCount <= 30 ? 2.5 : 2;
  const focusDotR = baseDotR + 1.6;

  const fullPeakIdx = chartPoints.reduce(
    (bestIdx, cur, idx) => (cur.score > chartPoints[bestIdx]!.score ? idx : bestIdx),
    0,
  );
  const plottedPeak = chartPoints[fullPeakIdx] ?? null;
  const plottedPeakIdx = plotted.findIndex((p) => p.key === plottedPeak?.key);
  // Each season's highest rank: its recorded peak, or where it ended when that was higher.
  const seasonPeaks = allPoints
    .map((p) => {
      const badge = p.isCurrent ? undefined : previousSeasons?.find((ps) => `season-${ps.seasonId}` === p.rawKey && displaySeasonLabel(ps.label) === p.xLabel);
      const peak = pickHigherRank(
        { tier: p.tier, division: p.division, lp: p.lp, color: p.color },
        p.isCurrent ? currentSeasonHigh : badge?.peak,
        false,
      )!;
      return { key: p.key, label: p.isCurrent ? t("This season") : p.xLabel, ...peak };
    });

  const lineGradId = `rank-line-${uid}`;
  const clipId = `rank-clip-${uid}`;
  const areaGradId = `rank-area-${uid}`;
  const switchId = isSeasonView ? `season-${effectiveSelected}` : "all";
  const isZoomedHeader = isZoomed;

  return (
    <div className={`flex flex-col gap-2 ${fill ? "min-h-0 flex-1" : ""} ${reduceMotion ? "" : "transition-opacity duration-200"} ${passive ? "opacity-45 grayscale-[55%]" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="truncate text-[10px] uppercase tracking-client text-grey-faint">{t("Rank history")}</div>
          {passive && <span className="lol-chip shrink-0 text-[9px]">{t("Ranked queues only")}</span>}
          {!passive && chartPoints.length >= 3 && !isSingleCheckpoint && (
            <span
              className="inline-flex shrink-0 cursor-help text-grey-faint hover:text-gold-2"
              title={t("Scroll to zoom, drag to pan, double-click to reset")}
              aria-label={t("Scroll to zoom, drag to pan, double-click to reset")}
            >
              <ZoomIn size={11} />
            </span>
          )}
        </div>
        <div className={`flex items-center gap-1.5 ${passive ? "pointer-events-none select-none opacity-65" : ""}`}>
          {isZoomedHeader && (
            <button
              type="button"
              onClick={() => setZoom(null)}
              title={t("Reset zoom")}
              aria-label={t("Reset zoom")}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center border border-gold-4/70 bg-gold-6/30 text-gold-2 transition-colors hover:border-gold-2 hover:text-gold-1"
            >
              <ZoomOut size={12} />
            </button>
          )}
          {!inDialog && !passive && !isSingleCheckpoint && (
            <button
              type="button"
              onClick={() => {
                setHoveredIdx(null);
                morph.show();
              }}
              title={t("Open larger")}
              aria-label={t("Open larger")}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center border border-hex-line text-grey-2 transition-colors hover:border-gold-4 hover:text-gold-1"
            >
              <Maximize2 size={11} />
            </button>
          )}
          <Select
            size="xs"
            className="w-[136px] shrink-0"
            value={effectiveSelected}
            onChange={handleSelectChange}
            aria-label={t("Rank history")}
            options={selectOptions}
          />
        </div>
      </div>

      <ChartBody fill={fill}>
        <FadeSwitch id={switchId} className={fill ? "flex min-h-0 flex-1 flex-col" : ""}>
          {isSingleCheckpoint && selectedAllPt ? (
            <div
              className={`flex items-center gap-3.5 border border-hex-line bg-hex-black/45 px-3 py-3 ${fill ? "flex-1" : ""}`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden border border-hex-line bg-hex-black/60">
                <GameImage
                  src={rankEmblemUrl(singleCheckpoint?.tier ?? selectedAllPt.tier)}
                  alt={singleCheckpoint?.tier ?? selectedAllPt.tier}
                  className="h-[210%] w-[210%] max-w-none object-contain"
                />
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-[10px] uppercase tracking-client text-grey-faint">{selectedAllPt.xLabel}</div>
                <div className="truncate text-[13px] font-semibold" style={{ color: selectedAllPt.color }}>
                  {formatRank(
                    singleCheckpoint?.tier ?? selectedAllPt.tier,
                    singleCheckpoint?.division ?? selectedAllPt.division,
                  )}
                  <span className="ml-1.5 font-normal tabular-nums text-gold-1">
                    {singleCheckpoint?.lp ?? selectedAllPt.lp} LP
                  </span>
                </div>
                {selectedBadge?.peak && isRanked(selectedBadge.peak.tier) && (
                  <div className="mt-1 text-[10.5px] text-grey-muted">
                    {t("Peak")}:{" "}
                    <strong className="text-gold-1">
                      {formatRank(selectedBadge.peak.tier, selectedBadge.peak.division)} {selectedBadge.peak.lp} LP
                    </strong>
                  </div>
                )}
                <div className="mt-0.5 text-[10.5px] text-grey-faint">
                  {t("No detailed match history for this season.")}
                </div>
              </div>
            </div>
          ) : (
            <div className={`flex flex-col gap-2 ${fill ? "min-h-0 flex-1" : ""}`}>
              {/* The bordered box is what grows into the large chart's dialog. */}
              <MorphSource
                morph={morph}
                className={fill ? "flex min-h-0 flex-1 flex-col" : ""}
                frameClassName={`border border-hex-line bg-hex-black/45 ${fill ? "flex min-h-0 flex-1 flex-col" : ""}`}
                contentClassName={fill ? "flex min-h-0 flex-1 flex-col" : ""}
              >
              <div
                ref={chartBoxRef}
                className={`relative px-1.5 pt-1.5 pb-1 ${fill ? "min-h-[142px] flex-1" : ""} ${passive ? "pointer-events-none select-none" : ""} ${isZoomed ? "cursor-grab active:cursor-grabbing" : ""}`}
              >
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${W} ${H}`}
                  // Filling: laid over the box, so its size never adds to the box's own.
                  className={fill ? "absolute left-1.5 top-1.5 overflow-visible" : "w-full overflow-visible"}
                  style={fill ? { width: chartW, height: chartH } : { height: chartH }}
                  role="img"
                  aria-label={t("Rank history")}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onDoubleClick={() => setZoom(null)}
                  onPointerDown={(e) => {
                    if (!isZoomed || e.button !== 0) return;
                    dragRef.current = { x: e.clientX, vs, ve, moved: false };
                  }}
                  onPointerMove={(e) => {
                    const d = dragRef.current;
                    if (!d) return;
                    const dx = plotFraction(e.clientX) - plotFraction(d.x);
                    if (!d.moved && Math.abs(e.clientX - d.x) < 3) return;
                    if (!d.moved) {
                      d.moved = true;
                      (e.currentTarget as SVGSVGElement).setPointerCapture?.(e.pointerId);
                    }
                    const shift = -dx * (d.ve - d.vs);
                    applyWindow(domain, d.vs + shift, d.ve + shift);
                  }}
                  onPointerUp={(e) => {
                    const d = dragRef.current;
                    dragRef.current = null;
                    if (d?.moved) {
                      suppressClickRef.current = true;
                      (e.currentTarget as SVGSVGElement).releasePointerCapture?.(e.pointerId);
                    }
                  }}
                >
                  <defs>
                    {plotted.length >= 2 && (
                      <linearGradient id={lineGradId} gradientUnits="userSpaceOnUse" x1={PAD_L} y1={0} x2={W - PAD_R} y2={0}>
                        {plotted.map((p) => (
                          <stop
                            key={p.key}
                            offset={`${Math.min(100, Math.max(0, ((p.x - PAD_L) / plotW) * 100))}%`}
                            stopColor={p.color}
                          />
                        ))}
                      </linearGradient>
                    )}
                    <clipPath id={clipId}>
                      <rect x={PAD_L - 1} y={0} width={plotW + 2} height={H} />
                    </clipPath>
                    <linearGradient id={areaGradId} gradientUnits="userSpaceOnUse" x1={0} y1={PAD_T} x2={0} y2={PAD_T + plotH}>
                      <stop offset="0%" stopColor={lastPt.color} stopOpacity={0.26} />
                      <stop offset="100%" stopColor={lastPt.color} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>

                  {gridLines.map((g) => (
                    <g key={g.key}>
                      <line
                        x1={PAD_L}
                        x2={W - PAD_R}
                        y1={g.y}
                        y2={g.y}
                        stroke="rgba(255,255,255,0.07)"
                        strokeDasharray="2 3"
                        strokeWidth={1}
                      />
                      {g.label && (
                        <text
                          x={PAD_L - 4}
                          y={g.y + 3}
                          textAnchor="end"
                          fontSize={8.2}
                          fill="#8a857b"
                        >
                          {g.label}
                        </text>
                      )}
                    </g>
                  ))}

                  {timeTicks.map((tk, k) => {
                    if (tk.x < PAD_L - 0.5 || tk.x > W - PAD_R + 0.5) return null;
                    const anchor = tk.x - PAD_L < 16 ? "start" : W - PAD_R - tk.x < 16 ? "end" : "middle";
                    return (
                      <g key={`tick-${tk.ts}-${k}`}>
                        <line x1={tk.x} x2={tk.x} y1={PAD_T} y2={PAD_T + plotH} stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
                        <text x={tk.x} y={H - 6} textAnchor={anchor} fontSize={9.5} fill="#8a857b">
                          {tk.label}
                        </text>
                      </g>
                    );
                  })}

                  {plotted.length === 1 && (
                    <line
                      x1={PAD_L}
                      x2={W - PAD_R}
                      y1={firstPt.y}
                      y2={firstPt.y}
                      stroke={firstPt.color}
                      strokeOpacity={0.35}
                      strokeDasharray="3 3"
                      strokeWidth={1.5}
                    />
                  )}

                  {plotted.length >= 2 && (
                    <g clipPath={isZoomed ? `url(#${clipId})` : undefined}>
                      <path d={areaPath} fill={`url(#${areaGradId})`} />
                      {solidPath && (
                        <path
                          d={solidPath}
                          fill="none"
                          stroke={`url(#${lineGradId})`}
                          strokeWidth={2}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      )}
                      {decayPath && (
                        <path
                          d={decayPath}
                          fill="none"
                          stroke={`url(#${lineGradId})`}
                          strokeOpacity={0.8}
                          strokeWidth={1.6}
                          strokeDasharray="4 3"
                          strokeLinejoin="round"
                        />
                      )}
                    </g>
                  )}

                  {plotted.map((p, i) => {
                    if (!p.inView) return null;
                    const isFocused = i === activeHoveredIdx;
                    const isPlottedPeak = plotted.length >= 2 && i === plottedPeakIdx;
                    const showLabel = visibleLabels.has(i);
                    const anchor =
                      i === 0 && plotted.length > 1
                        ? "start"
                        : i === plotted.length - 1 && plotted.length > 1
                          ? "end"
                          : "middle";

                    return (
                      <g key={p.key}>
                        {isPlottedPeak && !isFocused && (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={baseDotR + 2.4}
                            fill="none"
                            stroke="rgb(var(--gold-2))"
                            strokeOpacity={0.75}
                            strokeWidth={1.2}
                          />
                        )}
                        {isFocused && (
                          <>
                            <line
                              x1={p.x}
                              x2={p.x}
                              y1={PAD_T}
                              y2={PAD_T + plotH}
                              stroke={p.color}
                              strokeOpacity={0.4}
                              strokeDasharray="2 2"
                              strokeWidth={1}
                            />
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={focusDotR + 3}
                              fill="none"
                              stroke={p.color}
                              strokeOpacity={0.55}
                              strokeWidth={1.5}
                            />
                          </>
                        )}
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={isFocused ? focusDotR : p.isCurrent ? baseDotR + 0.5 : baseDotR}
                          fill={p.color}
                          stroke="#0a1017"
                          strokeWidth={plotted.length > 22 ? 1 : 1.5}
                        />
                        {showLabel && (
                          <text
                            x={p.x}
                            y={H - 6}
                            textAnchor={anchor}
                            fontSize={9.5}
                            fontWeight={isFocused || p.isCurrent ? 600 : 400}
                            fill={isFocused ? "rgb(var(--gold-1))" : p.isCurrent ? "rgb(var(--gold-2))" : "#8a857b"}
                          >
                            {p.xLabel}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Non-overlapping Voronoi horizontal hit-bands guarantee strictly one active dot */}
                  {plotted.map((p, i) => {
                    if (!p.inView) return null;
                    const leftEdge = plotted.length === 1 || i === 0 ? 0 : (plotted[i - 1]!.x + p.x) / 2;
                    const rightEdge =
                      plotted.length === 1 || i === plotted.length - 1 ? W : (p.x + plotted[i + 1]!.x) / 2;
                    return (
                      <rect
                        key={`hit-${p.key}`}
                        x={Math.max(0, leftEdge)}
                        y={0}
                        width={Math.max(1, Math.min(W, rightEdge) - Math.max(0, leftEdge))}
                        height={H}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(i)}
                        onClick={() => {
                          if (suppressClickRef.current) {
                            suppressClickRef.current = false;
                            return;
                          }
                          if (!isSeasonView) {
                            setHoveredIdx(null);
                            setSelectedSeason(p.rawKey);
                          }
                        }}
                      />
                    );
                  })}
                </svg>

                {hoveredPt && (() => {
                  const hasDelta = typeof hoveredPt.deltaLp === "number" && hoveredPt.deltaLp !== 0;
                  return (
                    <ChartTooltip svgRef={svgRef} x={hoveredPt.x} y={hoveredPt.y} contentKey={`${activeHoveredIdx}`}>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden">
                        <GameImage
                          src={rankEmblemUrl(hoveredPt.tier)}
                          alt={hoveredPt.tier}
                          className="h-[210%] w-[210%] max-w-none object-contain"
                        />
                      </div>
                      <div className="leading-tight">
                        <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-grey-2">
                          <span>{hoveredPt.tooltipTitle}</span>
                          {hasDelta && (
                            <span className={hoveredPt.deltaLp! > 0 ? "text-[#7fe39a]" : "text-loss"}>
                              {hoveredPt.deltaLp! > 0 ? `+${hoveredPt.deltaLp}` : hoveredPt.deltaLp} LP
                            </span>
                          )}
                        </div>
                        <div className="text-[11.5px] font-semibold" style={{ color: hoveredPt.color }}>
                          {formatRank(hoveredPt.tier, hoveredPt.division)}
                          <span className="ml-1.5 font-normal tabular-nums text-grey-1">{hoveredPt.lp} LP</span>
                        </div>
                      </div>
                    </ChartTooltip>
                  );
                })()}
              </div>
              </MorphSource>
            </div>
          )}
        </FadeSwitch>
      </ChartBody>

      {/* The highest rank reached in each season, oldest first, in the tier's colour; one opens that season above. */}
      {seasonPeaks.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {seasonPeaks.map((sp) => {
            const active = effectiveSelected === sp.key;
            return (
              <button
                key={sp.key}
                type="button"
                disabled={passive}
                onClick={() => handleSelectChange(active ? "all" : sp.key)}
                title={`${sp.label} · ${t("Peak")}: ${formatRank(sp.tier, sp.division)} ${sp.lp} LP`}
                className={`flex items-center gap-1 border px-1.5 py-[3px] text-[10.5px] leading-none transition-colors disabled:cursor-default ${
                  active ? "bg-hex-raised" : "hover:bg-hex-raised/60"
                }`}
                style={{ borderColor: `${sp.color}${active ? "cc" : "59"}`, backgroundColor: active ? `${sp.color}26` : `${sp.color}12` }}
              >
                <span className="tabular-nums text-grey-2">{sp.label}</span>
                <span className="font-semibold" style={{ color: sp.color }}>
                  {formatRank(sp.tier, sp.division)}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {!inDialog && (
        <MorphDialog morph={morph} label={t("Rank history")} className="h-[min(600px,100%)] w-[min(1040px,100%)]">
          <MorphDialogHeader title={t("Rank history")} extra={queueId === 440 ? t("Ranked Flex") : t("Ranked Solo/Duo")} onClose={morph.hide} />
          <div className="flex min-h-0 flex-1 flex-col p-4">
            <RankHistoryChart
              previousSeasons={previousSeasons}
              currentRank={currentRank}
              otherQueueRank={otherQueueRank}
              currentSeasonHigh={currentSeasonHigh}
              lpHistory={lpHistory}
              lpTimeline={lpTimeline}
              games={games}
              queueId={queueId}
              fill
              inDialog
            />
          </div>
        </MorphDialog>
      )}
    </div>
  );
}

/** The rank chart's body: eases to its content's height, or fills the large dialog. */
function ChartBody({ fill, children }: { fill: boolean; children: ReactNode }) {
  if (fill) return <div className="flex min-h-0 flex-1 flex-col">{children}</div>;
  return <AutoHeight>{children}</AutoHeight>;
}

/** No colour: the theme's own. */
const MODE_META: Record<QueueFilterId, { color?: string; icon: LucideIcon; blurbKey?: string }> = {
  all: { icon: Layers },
  solo: { icon: User },
  flex: { color: "#5caeff", icon: Users },
  normal: { color: "#4ec990", icon: Swords, blurbKey: tk("Unranked Summoner's Rift games: Draft, Blind, Quickplay and Swiftplay.") },
  aram: { color: "#8c7bff", icon: Mountain, blurbKey: tk("All Random, All Mid: one lane on the Howling Abyss.") },
  mayhem: { color: "#e06c88", icon: Flame, blurbKey: tk("ARAM with augments: a new power-up every few levels.") },
  arena: { color: "#f3a15a", icon: Crown, blurbKey: tk("2v2v2v2 rounds with augments; the final placing decides the result.") },
};

export interface ModeOverviewData {
  mode: QueueFilterId;
  /** Games of this mode in the active scope (remakes left out). */
  games: MatchGame[];
  /** Games per queue tab in the active scope. */
  counts: Map<QueueFilterId, number>;
  /** Every loaded game, to say when the mode was last played even outside the scope. */
  allGames: MatchGame[];
  scopeLabel?: string;
}

function ModeOverview({
  data,
  onOpenMatch,
  openingMatchId,
}: {
  data: ModeOverviewData;
  onOpenMatch?: (g: MatchGame) => void;
  openingMatchId?: number | null;
}) {
  const reduceMotion = useReduceMotion();
  const accent = accentHex(useShownTheme());
  const meta = { ...MODE_META[data.mode], color: MODE_META[data.mode].color ?? accent };
  const Icon = meta.icon;
  const label = t(QUEUE_FILTER_TABS.find((q) => q.id === data.mode)?.labelKey ?? "All queues");
  const total = data.counts.get("all") ?? 0;
  const mine = data.games.length;
  const share = total > 0 ? (mine / total) * 100 : 0;
  const segments = QUEUE_FILTER_TABS.filter((q) => q.id !== "all")
    .map((q) => ({ id: q.id, n: data.counts.get(q.id) ?? 0, color: MODE_META[q.id].color ?? accent }))
    .filter((s) => s.n > 0);

  const lastPlayed = useMemo(() => {
    let last = 0;
    for (const g of data.allGames) if (g.gameDuration >= 300 && matchesQueueFilter(g, data.mode) && g.gameCreation > last) last = g.gameCreation;
    return last;
  }, [data.allGames, data.mode]);
  const records = useMemo(() => {
    let kills: MatchGame | null = null;
    let damage: MatchGame | null = null;
    let seconds = 0;
    for (const g of data.games) {
      const s = g.participants[0]?.stats;
      if (!s) continue;
      seconds += g.gameDuration;
      if (!kills || s.kills > kills.participants[0]!.stats.kills) kills = g;
      if (!damage || s.totalDamageDealtToChampions > damage.participants[0]!.stats.totalDamageDealtToChampions) damage = g;
    }
    return { kills, damage, seconds, avg: data.games.length ? seconds / data.games.length : 0 };
  }, [data.games]);
  const hours = Math.floor(records.seconds / 3600);
  const minutes = Math.round((records.seconds % 3600) / 60);
  const dateOf = (g: MatchGame) => (g.gameCreation > 0 ? formatChartDate(g.gameCreation) : "");

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-start gap-3">
        <motion.div
          initial={reduceMotion ? false : { scale: 0.6, rotate: -12, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ duration: 0.35, ease: EASE }}
          className="flex h-11 w-11 shrink-0 items-center justify-center border"
          style={{ borderColor: `${meta.color}80`, background: `radial-gradient(circle at 50% 35%, ${meta.color}40, transparent 75%)` }}
        >
          <Icon size={20} style={{ color: meta.color }} />
        </motion.div>
        <div className="min-w-0">
          <div className="font-display text-[15px] font-bold uppercase tracking-wider" style={{ color: meta.color }}>
            {label}
          </div>
          {meta.blurbKey && <div className="mt-0.5 text-[11px] leading-snug text-grey-muted">{t(meta.blurbKey)}</div>}
        </div>
      </div>

      {total > 0 && (
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[10px] uppercase tracking-client">
            <span className="text-grey-faint">{data.scopeLabel ? t("Share of games · {scope}", { scope: data.scopeLabel }) : t("Share of games")}</span>
            <span className="normal-case tracking-normal tabular-nums text-grey-1">
              <span className="font-semibold" style={{ color: meta.color }}>
                {formatPercent(Math.round(share))}
              </span>
              <span className="text-grey-faint"> · {t("{n} of {total} games", { n: mine, total })}</span>
            </span>
          </div>
          <div className="flex h-2 w-full gap-px overflow-hidden bg-hex-black">
            {segments.map((s, i) => (
              <motion.span
                key={s.id}
                title={`${t(QUEUE_FILTER_TABS.find((q) => q.id === s.id)!.labelKey)} · ${s.n}`}
                initial={reduceMotion ? false : { width: 0 }}
                animate={{ width: `${(s.n / total) * 100}%`, opacity: s.id === data.mode ? 1 : 0.22 }}
                transition={{ duration: 0.5, delay: reduceMotion ? 0 : i * 0.04, ease: EASE }}
                className="h-full"
                style={{ backgroundColor: s.color }}
              />
            ))}
          </div>
        </div>
      )}

      {mine > 0 ? (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            <StatTile label={t("Last played")} accent={meta.color}>
              <span className="text-[13px] leading-tight">{lastPlayed > 0 ? timeAgo(lastPlayed) : "—"}</span>
            </StatTile>
            <StatTile label={t("Avg duration")} accent={meta.color}>
              <span className="text-[13px] leading-tight">{records.avg > 0 ? duration(Math.round(records.avg)) : "—"}</span>
            </StatTile>
            <StatTile label={t("Time played")} accent={meta.color}>
              <span className="text-[13px] leading-tight">{hours > 0 ? t("{h}h {m}m", { h: hours, m: minutes }) : t("{n} min", { n: minutes })}</span>
            </StatTile>
          </div>
          <div className="flex flex-col gap-1.5">
            {records.kills && (
              <ModeRecordRow
                label={t("Most kills")}
                game={records.kills}
                value={t("{n} kills", { n: records.kills.participants[0]!.stats.kills })}
                date={dateOf(records.kills)}
                color={meta.color}
                onOpen={onOpenMatch}
                opening={openingMatchId === records.kills.gameId}
              />
            )}
            {records.damage && records.damage.participants[0]!.stats.totalDamageDealtToChampions > 0 && (
              <ModeRecordRow
                label={t("Most damage")}
                game={records.damage}
                value={formatNumber(records.damage.participants[0]!.stats.totalDamageDealtToChampions)}
                date={dateOf(records.damage)}
                color={meta.color}
                onOpen={onOpenMatch}
                opening={openingMatchId === records.damage.gameId}
              />
            )}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-3 border border-dashed border-hex-line px-3.5 py-3">
          <Icon size={26} className="shrink-0 opacity-30" style={{ color: meta.color }} />
          <div className="min-w-0 text-[12px] leading-snug">
            <div className="font-semibold text-gold-1">
              {data.scopeLabel ? t("No {mode} games · {scope}", { mode: label, scope: data.scopeLabel }) : t("No {mode} games", { mode: label })}
            </div>
            <div className="mt-0.5 text-grey-faint">
              {lastPlayed > 0 ? t("Last played {when}.", { when: timeAgo(lastPlayed) }) : t("No game of this mode in the loaded history.")}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ModeRecordRow({
  label,
  game,
  value,
  date,
  color,
  onOpen,
  opening = false,
}: {
  label: string;
  game: MatchGame;
  value: string;
  date: string;
  color: string;
  onOpen?: (g: MatchGame) => void;
  /** The history is still paging back to this match. */
  opening?: boolean;
}) {
  const reduceMotion = useReduceMotion();
  const p = game.participants[0]!;
  const Root = onOpen ? "button" : "div";
  return (
    <Root
      {...(onOpen ? { type: "button" as const, onClick: () => onOpen(game), title: t("Show this match in the match history") } : {})}
      className={`flex w-full items-center gap-2.5 border border-hex-line/70 bg-hex-black/30 px-2.5 py-1.5 text-left ${
        onOpen ? "cursor-pointer transition-colors hover:border-gold-4 hover:bg-hex-raised/40" : ""
      } ${opening ? "relative overflow-hidden border-gold-4" : ""}`}
    >
      {opening && !reduceMotion && <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-[record-scan_1.1s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-gold-3/15 to-transparent" />}
      <ChampionIcon id={p.championId} size={28} />
      <div className="min-w-0 flex-1">
        <div className="text-[9.5px] uppercase tracking-client text-grey-faint">{label}</div>
        <div className="truncate text-[12.5px] font-semibold" style={{ color }}>
          {value}
        </div>
      </div>
      <div className="shrink-0 text-right text-[10.5px] leading-tight">
        {opening ? (
          <div className="flex items-center gap-1.5 text-gold-2">
            <Spinner size={10} />
            {t("Loading match…")}
          </div>
        ) : (
          <>
            <div className={p.stats.win ? "font-semibold text-[#7fe39a]" : "font-semibold text-loss"}>{p.stats.win ? t("Victory") : t("Defeat")}</div>
            <div className="text-grey-faint">{date}</div>
          </>
        )}
      </div>
    </Root>
  );
}

function TagsAndPatternsPanel({
  summary,
  games,
  previousSeasons,
  currentRank,
  otherQueueRank,
  currentSeasonHigh,
  lpHistory,
  lpTimeline,
  queueId = 420,
  modeView,
  onOpenMatch,
  openingMatchId,
  busy = false,
  className = "",
}: {
  summary: PlayerProfileSummary;
  games: MatchGame[];
  previousSeasons?: PreviousSeasonBadge[];
  currentRank?: RankedQueue;
  otherQueueRank?: RankedQueue;
  currentSeasonHigh?: LpHistoryPoint;
  lpHistory?: LpHistoryPoint[];
  lpTimeline?: LpTimelineEntry[];
  queueId?: number;
  /** A mode without ranks is selected: the rank chart folds away and this mode's overview takes its place. */
  modeView?: ModeOverviewData;
  onOpenMatch?: (g: MatchGame) => void;
  openingMatchId?: number | null;
  busy?: boolean;
  className?: string;
}) {
  const reduceMotion = useReduceMotion();
  const barTransition = reduceMotion ? "" : "transition-[width] duration-300 ease-out";
  const hasHistory = (previousSeasons?.some((ps) => isRanked(ps.tier)) ?? false) || isRanked(currentRank?.tier);
  const showChart = hasHistory && !modeView;
  const hasTags = summary.tags.length > 0;
  const hasTop = showChart || !!modeView;
  return (
    <Panel
      title={modeView ? t("Mode overview") : t("History summary")}
      className={className}
      bodyClassName="flex flex-col p-4"
    >
      {/* The chart takes the room the panel has to spare (it stretches to its row), up to a point. */}
        <Collapse open={showChart} className="flex min-h-0 flex-1 flex-col">
          <FadeSwitch id={String(queueId)} className="flex min-h-0 flex-1 flex-col pb-3">
            <RankHistoryChart
              previousSeasons={previousSeasons}
              currentRank={currentRank}
              otherQueueRank={otherQueueRank}
              currentSeasonHigh={currentSeasonHigh}
              lpHistory={lpHistory}
              lpTimeline={lpTimeline}
              games={games}
              queueId={queueId}
              fill
            />
          </FadeSwitch>
        </Collapse>
      <Collapse open={!!modeView}>
        {modeView && (
          <AutoHeight>
            <FadeSwitch id={modeView.mode} className="pb-3">
              <ModeOverview data={modeView} onOpenMatch={onOpenMatch} openingMatchId={openingMatchId} />
            </FadeSwitch>
          </AutoHeight>
        )}
      </Collapse>
      {hasTags && (
        <div className={`${hasTop ? "border-t border-hex-line pt-3" : ""} mb-3 flex flex-wrap gap-1.5`}>
          {summary.tags.map((tag) => (
            <motion.span
              key={tag.id}
              layout={!reduceMotion}
              initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, ease: EASE }}
              className={`border px-2 py-0.5 text-[11px] font-medium ${TAG_TONE[tag.tone]}`}
            >
              {t(tag.labelKey, tag.params)}
            </motion.span>
          ))}
        </div>
      )}
      {summary.patterns.length > 0 && (
        // Compact: one line per pattern (what, a short bar, the value).
        <div className={`${hasTop || hasTags ? "border-t border-hex-line pt-2.5" : ""} mt-auto flex flex-col justify-end gap-1.5`}>
          {summary.patterns.map((p) => (
            <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_64px_auto] items-center gap-2.5 text-[11px]">
              <span className="truncate text-grey-1" title={t(p.labelKey)}>{t(p.labelKey)}</span>
              <span className="h-1 w-full bg-hex-black">
                <span
                  className={`block h-full ${BAR_TONE[p.tone]} ${barTransition}`}
                  style={{ width: `${Math.min(100, Math.max(4, p.barPct))}%` }}
                />
              </span>
              <span className="min-w-[64px] text-right font-semibold tabular-nums text-gold-1">{p.valueText}</span>
            </div>
          ))}
        </div>
      )}
      <PanelBusyOverlay show={busy} />
    </Panel>
  );
}
