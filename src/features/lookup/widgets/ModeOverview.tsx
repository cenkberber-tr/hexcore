// What a mode without ranks shows in place of the rank, and the player's tags and patterns.
import { useMemo } from "react";
import { motion } from "framer-motion";
import { Crown, Flame, Layers, Mountain, Swords, Users, User, type LucideIcon } from "lucide-react";
import { AutoHeight, Collapse, EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { ChampionIcon } from "@/components/league";
import { Panel, Spinner } from "@/components/ui";
import { duration, formatNumber, isRanked, timeAgo } from "@/lib/format";
import { type LpHistoryPoint, type LpTimelineEntry, type PreviousSeasonBadge } from "@/lib/externalProfile";
import { matchesQueueFilter, type PlayerProfileSummary, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import type { MatchGame, RankedQueue } from "@/lib/types";
import { formatPercent } from "@/lib/statNames";
import { t, tk } from "@/i18n";
import { accentHex } from "@/lib/themes";
import { useShownTheme } from "@/stores/theme";
import { BAR_TONE, BusyMark, QUEUE_FILTER_TABS, TAG_TONE } from "@/features/lookup/widgets/shared";
import { Nothing, StatTile } from "@/features/lookup/widgets/StatsPanel";
import { RankHistoryChart, formatChartDate } from "@/features/lookup/widgets/RankHistoryChart";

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
          <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[12px]">
            <span className="text-grey-faint">{data.scopeLabel ? t("Share of games · {scope}", { scope: data.scopeLabel }) : t("Share of games")}</span>
            <span className="tabular-nums text-grey-1">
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
          <div className="grid grid-cols-3 gap-4">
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
        <div className="flex items-center gap-3 py-3">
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
      className={`flex w-full items-center gap-2.5 border-b border-hex-line/60 py-2 text-left ${
        onOpen ? "cursor-pointer transition-colors hover:bg-gold-1/[0.04]" : ""
      } ${opening ? "relative overflow-hidden" : ""}`}
    >
      {opening && !reduceMotion && <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-[record-scan_1.1s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-gold-3/15 to-transparent" />}
      <ChampionIcon id={p.championId} size={28} />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] text-grey-faint">{label}</div>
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
            <div className={p.stats.win ? "font-semibold text-win" : "font-semibold text-loss"}>{p.stats.win ? t("Victory") : t("Defeat")}</div>
            <div className="text-grey-faint">{date}</div>
          </>
        )}
      </div>
    </Root>
  );
}
export function RankPanel({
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
}: {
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
}) {
  const showChart = !modeView && ((previousSeasons?.some((ps) => isRanked(ps.tier)) ?? false) || isRanked(currentRank?.tier));
  return (
    <Panel title={modeView ? t("Mode overview") : t("Rank")} actions={<BusyMark show={busy} />} bodyClassName="flex min-h-[250px] flex-col p-4">
      {!showChart && !modeView && <Nothing busy={busy}>{t("Not ranked in this queue yet.")}</Nothing>}
        <Collapse open={showChart} className="flex min-h-0 flex-1 flex-col">
          <FadeSwitch id={String(queueId)} className="flex min-h-0 flex-1 flex-col">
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
            <FadeSwitch id={modeView.mode} className="">
              <ModeOverview data={modeView} onOpenMatch={onOpenMatch} openingMatchId={openingMatchId} />
            </FadeSwitch>
          </AutoHeight>
        )}
      </Collapse>
    </Panel>
  );
}

/** What stands out in how they play: tags, then rates as bars. */
export function PlaystylePanel({ summary, busy }: { summary: PlayerProfileSummary; busy: boolean }) {
  const reduceMotion = useReduceMotion();
  const barTransition = reduceMotion ? "" : "transition-[width] duration-300 ease-out";
  const hasTags = summary.tags.length > 0;
  return (
    <Panel title={t("Playstyle")} bodyClassName="flex flex-col justify-between gap-3 p-4">
      {!hasTags && summary.patterns.length === 0 && <Nothing busy={busy}>{t("Too few games to say how they play.")}</Nothing>}
      {hasTags && (
        <div className="flex flex-wrap gap-1.5">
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
        <div className="flex flex-col gap-2">
          {summary.patterns.map((p) => (
            <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_40px_auto] items-center gap-2.5 text-[12px]">
              <span className="truncate text-grey-1" title={t(p.labelKey)}>{t(p.labelKey)}</span>
              <span className="h-1 w-full bg-hex-black">
                <span
                  className={`block h-full ${BAR_TONE[p.tone]} ${barTransition}`}
                  style={{ width: `${Math.min(100, Math.max(4, p.barPct))}%` }}
                />
              </span>
              <span className="min-w-[58px] text-right font-semibold tabular-nums text-gold-1">{p.valueText}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
