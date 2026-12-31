// Profile Analysis below the player's strip: one bar (Overview, Progress, Champions, Matchups, Teammates, Hours,
// Items and runes, and the mode and period they all count) with the open part under it.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, PresenceContext } from "framer-motion";
import { DURATION, FadeSwitch, useTransition } from "@/components/motion";
import { PlayerRecords } from "./PlayerRecords";
import { Notice, Spinner, Tabs } from "@/components/ui";
import { type AverageTierInfo, type LpHistoryPoint, type LpTimelineEntry, type PreviousSeasonBadge, type SeasonSummary } from "@/lib/externalProfile";
import { isCustomMatch } from "@/lib/countedGames";
import { computePlayerSummary, matchesQueueFilter, type PlayerProfileSummary, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import type { PlayerIdentity } from "@/lib/seasonMatchLoader";
import type { MatchDetail, MatchGame, RankedQueue } from "@/lib/types";
import { formatNumber } from "@/lib/format";
import { useNav, useNavState } from "@/stores/navigation";
import { setSessionValue, useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";
import { ChampionsPanel } from "@/features/lookup/widgets/ChampionsPanel";
import { HoursPanel } from "@/features/lookup/widgets/HoursPanel";
import { LoadoutsPanel } from "@/features/lookup/widgets/LoadoutsPanel";
import { QUEUE_FILTER_TABS } from "@/features/lookup/widgets/shared";
import { TeammatesPanel } from "@/features/lookup/widgets/TeammatesPanel";
import { MatchupsPanel } from "@/features/lookup/widgets/MatchupsPanel";
import { ProgressPanel } from "@/features/lookup/widgets/ProgressPanel";
import { AugmentsPanel, BasicStatsPanel } from "@/features/lookup/widgets/StatsPanel";
import { type ModeOverviewData, PlaystylePanel, RankPanel } from "@/features/lookup/widgets/ModeOverview";
import { ProfileCommentRow } from "@/features/lookup/page/ProfileCommentRow";

/** One of a few, side by side, with how many games each has; the light slides to the chosen one. */
function Pills<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; count?: number; title?: string; disabled?: boolean }[]; onChange: (id: T) => void }) {
  const light = useId();
  const slide = useTransition(DURATION.size);
  return (
    // Kept out of exit animations around it, as in Tabs (ui.tsx).
    <PresenceContext.Provider value={null}>
      <div role="group" aria-label={label} className="flex shrink-0 gap-[4px]">
        {options.map((o) => {
          const on = o.id === value;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              disabled={o.disabled}
              title={o.disabled ? t("No games in this queue for the chosen period") : o.title}
              onClick={() => onChange(o.id)}
              className={`relative flex h-[28px] items-center gap-[5px] whitespace-nowrap border px-[8px] text-[11px] transition-[color,border-color,opacity] duration-150 ${on ? "border-transparent text-gold-1" : "border-hex-line2 bg-hex-black/40 text-grey-1 enabled:hover:border-gold-5 enabled:hover:text-gold-1 disabled:opacity-40"}`}
            >
              {on && <motion.span layoutDependency={0} layoutId={light} transition={slide} className="absolute -inset-px border border-gold-2 bg-gold-6/60" />}
              <span className="relative">{o.label}</span>
              {o.count !== undefined && <span className="relative tabular-nums text-grey-faint">{formatNumber(o.count)}</span>}
            </button>
          );
        })}
      </div>
    </PresenceContext.Provider>
  );
}

/** The period every panel counts: this season, the last 30 days, or every match the sources still keep. */
export type StatsScope = "season" | "30d" | "all";
/** Loading starts a moment after it is asked for. */
const TURN_MS = 250;
/** Modes whose games have no lanes. */
const LANELESS: QueueFilterId[] = ["aram", "mayhem", "arena"];
const THIRTY_DAYS_MS = 30 * 86_400_000;
type View = "overview" | "progress" | "champions" | "matchups" | "teammates" | "hours" | "loadouts";
/** The modes that are played in positions. */
const RIFT: QueueFilterId[] = ["all", "solo", "flex", "normal"];

export function PlayerAnalyticsDashboard({
  puuid,
  games: allGames,
  details,
  identity,
  matches,
  teammates,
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
  statsScope,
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
  openingMatchId = null,
  onSelectPlayer,
}: {
  /** Whose matches these are, as the match list keeps its filters by it. */
  puuid: string;
  games: MatchGame[];
  /** The same games with everyone in them, of the chosen mode and period. */
  details: MatchDetail[];
  identity: PlayerIdentity;
  /** The match history, under the numbers. */
  matches: ReactNode;
  /** Who was played with, beside it. */
  teammates: (onMore: () => void) => ReactNode;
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
  queueFilter: QueueFilterId;
  onQueueFilterChange: (filter: QueueFilterId) => void;
  statsScope: StatsScope;
  onStatsScopeChange: (scope: StatsScope) => void;
  loading30d?: boolean;
  loadingSeason?: boolean;
  /** The full history is still loading. */
  loadingAll?: boolean;
  /** Saved data is shown and being brought up to date. */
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
  /** Load the history back to a match (a record) and open it in the match list. */
  onOpenMatch: (g: MatchGame) => void;
  /** A match asked for through `onOpenMatch` that the history is still loading. */
  openingMatchId?: number | null;
  /** Another player, picked among the teammates. */
  onSelectPlayer: (riotId: string, puuid?: string) => void;
}) {
  const [view, setView] = useNavState<View>("view", "overview");
  // Opened from elsewhere on one match, or on the matches with one champion (lib/links.ts).
  const focusGameId = useNav((s) => s.focusGameId);
  const [showMatches] = useSessionState<number>(`matches.${puuid}.show`, 0);
  useEffect(() => {
    if (focusGameId || showMatches) setView("overview", { push: false });
  }, [focusGameId, showMatches, setView]);
  // Another part starts at its top, with the bar where it is, not halfway down the last one.
  const parts = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const page = parts.current?.closest("main");
    const above = parts.current?.previousElementSibling;
    if (!page || !above) return;
    const past = above.getBoundingClientRect().bottom - page.getBoundingClientRect().top;
    if (past < 0) page.scrollTop += past;
  }, [view]);
  // A match picked in Matchups: an old one takes the history a while to reach, and only then does the
  // page turn to it.
  const [turning, setTurning] = useState<number | null>(null);
  useEffect(() => {
    if (turning === null || openingMatchId !== null) return;
    const id = window.setTimeout(() => {
      setTurning(null);
      setView("overview");
    }, TURN_MS);
    return () => window.clearTimeout(id);
  }, [turning, openingMatchId, setView]);
  const openFromPart = (g: MatchGame) => {
    onOpenMatch(g);
    setTurning(g.gameId);
  };
  const openChampionMatches = (championId: number) => {
    for (const [key, value] of Object.entries({ champ: championId, queue: "all", result: "all", with: "all", from: null, open: null, show: Date.now() })) setSessionValue(`matches.${puuid}.${key}`, value);
    setView("overview");
  };

  // Custom games stay in the match history but count nowhere here.
  const games = useMemo(() => allGames.filter((g) => !isCustomMatch(g)), [allGames]);
  const hasSeasonSummary = !!(seasonSummary && seasonSummary.totalGames > 0 && seasonSummary.champions.length > 0);
  const canUseSeason = hasSeasonSummary || hasSeasonGames || loadingSeason;
  const scope: StatsScope = statsScope === "season" && !canUseSeason ? "all" : statsScope;
  const isSeason = scope === "season";
  // No season data at all (the sources had none): the page switches to the full history, so it
  // counts what the box shows.
  useEffect(() => {
    if (statsScope === "season" && !canUseSeason && !loading) onStatsScopeChange("all");
  }, [statsScope, canUseSeason, loading, onStatsScopeChange]);

  const scopedGames = useMemo(() => {
    if (scope !== "30d") return games;
    const cutoff = Date.now() - THIRTY_DAYS_MS;
    return games.filter((g) => g.gameCreation >= cutoff);
  }, [games, scope]);
  const queueCounts = useMemo(() => {
    // Remakes don't count as played games (Riot's W/L and the stats skip them too).
    const played = scopedGames.filter((g) => g.gameDuration >= 300);
    return new Map(QUEUE_FILTER_TABS.map((tab) => [tab.id, played.filter((g) => matchesQueueFilter(g, tab.id)).length]));
  }, [scopedGames]);
  const shownGames = useMemo(() => (queueFilter === "all" ? scopedGames : scopedGames.filter((g) => matchesQueueFilter(g, queueFilter))), [scopedGames, queueFilter]);
  const baseSummary = useMemo(() => computePlayerSummary(shownGames), [shownGames]);
  const summary = useMemo<PlayerProfileSummary>(() => {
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
      champions: [
        ...seasonSummary.champions,
        ...baseSummary.champions.filter((c) => !seasonSummary.champions.some((s) => s.championId === c.championId)),
      ].sort((a, b) => b.games - a.games),
    };
  }, [baseSummary, isSeason, seasonSummary]);

  const flexChart = queueFilter === "flex";
  const modeLabel = t(QUEUE_FILTER_TABS.find((q) => q.id === queueFilter)?.labelKey ?? "All queues");
  const scopeLabel = isSeason ? t("Full season") : scope === "30d" ? t("Last 30 days") : t("All available history");
  const modeView: ModeOverviewData | undefined = ["normal", "aram", "mayhem", "arena"].includes(queueFilter)
    ? { mode: queueFilter, games: shownGames.filter((g) => g.gameDuration >= 300), counts: queueCounts, allGames: games, scopeLabel }
    : undefined;

  // What is there shows at once and follows as more comes in; a small mark in a heading says so.
  const gamesComing = loading || (isSeason && (loadingSeason || loadingSummary)) || (scope === "30d" && loading30d) || (scope === "all" && loadingAll);
  const coming = gamesComing || refreshing;
  const needsClient = queueFilter === "mayhem" && shownGames.length === 0 && !connected;

  /** The rank's line: this season's beside the matches, all of it under Progress. */
  const rank = (mini: boolean) => (
    <RankPanel
      mini={mini}
      games={games}
      previousSeasons={flexChart ? flexPreviousSeasons : previousSeasons}
      currentRank={flexChart ? flexRank : currentRank}
      otherQueueRank={flexChart ? currentRank : flexRank}
      currentSeasonHigh={flexChart ? flexSeasonHigh : currentSeasonHigh}
      lpHistory={flexChart ? flexLpHistory : lpHistory}
      lpTimeline={lpTimeline}
      queueId={flexChart ? 440 : 420}
      modeView={modeView}
      busy={loading || loadingEnrichment || loadingTimeline}
    />
  );

  return (
    // "contents": the bar sits directly in the page's column, so it stays at the top all the way down.
    <div ref={parts} className="contents">
      <div data-sticky-bar className="sticky top-0 z-20 border border-hex-line bg-hex-panel px-4">
        <Tabs
          className="h-[42px] items-end !flex-nowrap"
          tabs={[
            { id: "overview", label: t("Overview##profile") },
            { id: "progress", label: t("Progress") },
            { id: "champions", label: t("Champions") },
            { id: "matchups", label: t("Matchups") },
            { id: "teammates", label: t("Teammates") },
            { id: "hours", label: t("Hours") },
            { id: "loadouts", label: t("Items and runes") },
          ]}
          value={view}
          onChange={setView}
        />
        {/* At the end of the tabs' row, where nothing else stands: over it, so nothing moves for it. */}
        <span role="status" aria-hidden={!coming} className={`pointer-events-none absolute right-4 top-0 flex h-[42px] items-center gap-[8px] text-[11px] text-grey-1 transition-opacity duration-300 ${coming ? "opacity-100 delay-150" : "opacity-0"}`}>
          <Spinner size={12} /> {refreshing && !gamesComing ? t("Checking for new matches…") : t("Loading matches…")}
        </span>
        {/* What every part counts: the mode and the period. */}
        <div className="flex h-[48px] items-center gap-[8px]" title={refreshing ? t("Saved games shown; checking for newer ones") : undefined}>
          <Pills
            label={t("Mode")}
            value={queueFilter}
            onChange={onQueueFilterChange}
            options={QUEUE_FILTER_TABS.map((q) => {
              const n = queueCounts.get(q.id) ?? 0;
              return { id: q.id, label: t(q.labelKey), count: q.id === queueFilter ? summary.totalGames : n, disabled: n === 0 && q.id !== "all" && q.id !== queueFilter && !gamesComing };
            })}
          />
          <span className="flex-1" />
          <Pills
            label={t("Period")}
            value={scope}
            onChange={onStatsScopeChange}
            options={[
              { id: "season", label: t("Full season"), disabled: !canUseSeason },
              { id: "30d", label: t("Last 30 days") },
              { id: "all", label: t("All available history##short"), title: t("Every match the client, OP.GG and U.GG still keep") },
            ]}
          />
        </div>
      </div>

      <FadeSwitch id={view}>
        {view === "champions" ? (
          <ChampionsPanel champions={summary.champions} loading={gamesComing} onPick={openChampionMatches} />
        ) : view === "progress" ? (
          <div className="flex flex-col gap-3">
            {!modeView && rank(false)}
            <ProgressPanel games={shownGames} rift={RIFT.includes(queueFilter)} busy={gamesComing} />
          </div>
        ) : view === "matchups" ? (
          <MatchupsPanel
            details={details}
            identity={identity}
            busy={gamesComing}
            onOpenMatch={openFromPart}
            openingId={turning}
          />
        ) : view === "teammates" ? (
          <TeammatesPanel details={details} identity={identity} busy={gamesComing} onOpenMatch={openFromPart} openingId={turning} onSelect={onSelectPlayer} />
        ) : view === "hours" ? (
          <HoursPanel games={shownGames} busy={gamesComing} />
        ) : view === "loadouts" ? (
          <LoadoutsPanel games={shownGames} busy={gamesComing} shop={queueFilter === "aram" || queueFilter === "mayhem" || queueFilter === "arena" ? queueFilter : "sr"} />
        ) : (
          <div className="flex flex-col gap-3">
            {needsClient && <Notice>{t("The client is closed. To see ARAM: Mayhem matches, the client must be open and on the same server.")}</Notice>}
            <ProfileCommentRow games={shownGames} loading={gamesComing} />
            {/* The right column is as wide as the one beside the matches. */}
            <div className="grid grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)_260px] gap-3">
              <BasicStatsPanel summary={summary} averageEnemyTier={queueFilter === "all" || queueFilter === "solo" ? averageEnemyTier : undefined} busy={gamesComing} />
              <PlayerRecords games={shownGames} scopeLabel={`${modeLabel} · ${scopeLabel}`} busy={gamesComing} onOpenMatch={onOpenMatch} openingMatchId={openingMatchId} />
              <PlaystylePanel summary={summary} busy={gamesComing} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_260px] items-start gap-3">
              {matches}
              <div className="flex min-w-0 flex-col gap-3">
                {teammates(() => setView("teammates"))}
                {rank(true)}
                {LANELESS.includes(queueFilter) && <AugmentsPanel games={shownGames} />}
              </div>
            </div>
          </div>
        )}
      </FadeSwitch>
    </div>
  );
}
