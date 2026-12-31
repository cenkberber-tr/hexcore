// What a mode without ranks shows in place of the rank, and the player's tags and patterns.
import { useMemo } from "react";
import { motion } from "framer-motion";
import { Crown, Flame, Layers, Mountain, Swords, Users, User, type LucideIcon } from "lucide-react";
import { AutoHeight, Collapse, EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { HoverTip } from "@/components/HoverTip";
import { Panel } from "@/components/ui";
import { duration, isRanked, timeAgo } from "@/lib/format";
import { type LpHistoryPoint, type LpTimelineEntry, type PreviousSeasonBadge } from "@/lib/externalProfile";
import { matchesQueueFilter, type PlayerProfileSummary, type PlayerTag, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import type { MatchGame, RankedQueue } from "@/lib/types";
import { formatPercent } from "@/lib/statNames";
import { t, tk } from "@/i18n";
import { accentHex } from "@/lib/themes";
import { useShownTheme } from "@/stores/theme";
import { BAR_TONE, BusyMark, QUEUE_FILTER_TABS, TAG_TONE } from "@/features/lookup/widgets/shared";
import { Lanes, Nothing } from "@/features/lookup/widgets/StatsPanel";
import { RankHistoryChart } from "@/features/lookup/widgets/RankHistoryChart";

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
function ModeOverview({ data }: { data: ModeOverviewData }) {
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
  const spent = useMemo(() => {
    const seconds = data.games.reduce((n, g) => n + g.gameDuration, 0);
    return { seconds, avg: data.games.length ? seconds / data.games.length : 0 };
  }, [data.games]);
  const hours = Math.floor(spent.seconds / 3600);
  const minutes = Math.round((spent.seconds % 3600) / 60);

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
            <span className="text-grey-faint">{t("Share of games")}</span>
            <span className="tabular-nums text-grey-1">
              <span className="font-semibold" style={{ color: meta.color }}>
                {formatPercent(Math.round(share))}
              </span>
              <span className="text-grey-faint">{` · ${mine} / ${total}`}</span>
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
          <div className="flex flex-col divide-y divide-hex-line/60 text-[12px]">
            {[
              [t("Last played"), lastPlayed > 0 ? timeAgo(lastPlayed) : "—"],
              [t("Avg duration"), spent.avg > 0 ? duration(Math.round(spent.avg)) : "—"],
              [t("Time played"), hours > 0 ? t("{h}h {m}m", { h: hours, m: minutes }) : t("{n} min", { n: minutes })],
            ].map(([label, value]) => (
              <span key={label} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <span className="text-grey-1">{label}</span>
                <span className="font-semibold tabular-nums text-gold-1">{value}</span>
              </span>
            ))}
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
  mini = false,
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
  /** Beside the matches: only this season's line, which opens large. */
  mini?: boolean;
  busy?: boolean;
}) {
  const showChart = !modeView && ((previousSeasons?.some((ps) => isRanked(ps.tier)) ?? false) || isRanked(currentRank?.tier));
  return (
    <Panel title={modeView ? t("Mode overview") : t("Rank")} actions={<BusyMark show={busy} />} bodyClassName={`flex flex-col p-4 ${mini ? "" : "min-h-[320px]"}`}>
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
              mini={mini}
            />
          </FadeSwitch>
        </Collapse>
      <Collapse open={!!modeView}>
        {modeView && (
          <AutoHeight>
            <FadeSwitch id={modeView.mode} className="">
              <ModeOverview data={modeView} />
            </FadeSwitch>
          </AutoHeight>
        )}
      </Collapse>
    </Panel>
  );
}

/** What a tag means, the player's own number and from where it is given. */
function TagTip({ tag }: { tag: PlayerTag }) {
  const i = tag.info!;
  return (
    <div className="w-[230px] p-[12px]">
      <div className="font-display text-[14px] font-bold leading-[18px] text-gold-1">{t(tag.labelKey, tag.params)}</div>
      <p className="mt-[4px]">{t(i.about)}</p>
      {i.unit && (
        <div className="mt-[8px] space-y-[3px] border-t border-grey-3 pt-[8px]">
          <div className="flex justify-between gap-3">
            <span>{t(i.unit)}</span>
            <span className="font-bold tabular-nums text-gold-1">{i.mine}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span>{t("Given from")}</span>
            <span className="tabular-nums">{i.from}</span>
          </div>
        </div>
      )}
    </div>
  );
}

const Heading = ({ children }: { children: string }) => <h3 className="mb-[8px] text-[11px] leading-[14px] text-grey-faint">{children}</h3>;

/** What stands out in how they play: tags, the lanes, then rates as bars. */
export function PlaystylePanel({ summary, busy }: { summary: PlayerProfileSummary; busy: boolean }) {
  const reduceMotion = useReduceMotion();
  const barTransition = reduceMotion ? "" : "transition-[width] duration-300 ease-out";
  const hasTags = summary.tags.length > 0;
  return (
    <Panel title={t("Playstyle")} bodyClassName="flex flex-col gap-[14px] p-4">
      {!hasTags && summary.patterns.length === 0 && <Nothing busy={busy}>{t("Too few games to say how they play.")}</Nothing>}
      {hasTags && (
        <div className="flex flex-wrap gap-1.5">
          {summary.tags.map((tag) => (
            <HoverTip key={tag.id} side="left" tip={tag.info ? <TagTip tag={tag} /> : null} className="inline-flex">
              <span className={`cursor-help border px-2 py-0.5 text-[11px] font-medium transition-[filter] duration-150 hover:brightness-125 ${TAG_TONE[tag.tone]}`}>{t(tag.labelKey, tag.params)}</span>
            </HoverTip>
          ))}
        </div>
      )}
      {summary.roles.length > 0 && (
        <div className={hasTags ? "border-t border-hex-line/70 pt-[12px]" : ""}>
          <Heading>{t("Lanes and win rates")}</Heading>
          <Lanes roles={summary.roles} />
        </div>
      )}
      {summary.patterns.length > 0 && (
        <div className="flex flex-1 flex-col justify-between gap-[8px] border-t border-hex-line/70 pt-[12px]">
          {summary.patterns.map((p) => (
            <div key={p.id} className="text-[12px] leading-[16px]">
              <div className="flex justify-between gap-2">
                <span className="truncate text-grey-1">{t(p.labelKey)}</span>
                <span className="shrink-0 font-semibold tabular-nums text-gold-1">{p.valueText}</span>
              </div>
              <span className="mt-[4px] block h-[3px] bg-hex-black">
                <span className={`block h-full ${BAR_TONE[p.tone]} ${barTransition}`} style={{ width: `${Math.min(100, Math.max(4, p.barPct))}%` }} />
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
