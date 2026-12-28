// Profile Analysis › Progress: four numbers as lines over the chosen period, and the games of each
// week as bars under them (lib/progress.ts).
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { TrendingDown, TrendingUp } from "lucide-react";
import { EASE, useReduceMotion } from "@/components/motion";
import { Panel } from "@/components/ui";
import { formatDecimal, formatNumber } from "@/lib/format";
import { PROGRESS, progressOf, trendOf, WINDOW, type Progress, type ProgressMetric, type Step } from "@/lib/progress";
import { formatPercent } from "@/lib/statNames";
import type { MatchGame } from "@/lib/types";
import { localeTag, t } from "@/i18n";
import { BusyMark } from "@/features/lookup/widgets/shared";
import { Nothing } from "@/features/lookup/widgets/StatsPanel";

const written = (metric: ProgressMetric, v: number) => (PROGRESS[metric].percent ? formatPercent(Math.round(v)) : PROGRESS[metric].digits ? formatDecimal(v, PROGRESS[metric].digits) : formatNumber(Math.round(v)));
const dayOf = (at: number, by: Progress["by"]) => new Date(at).toLocaleDateString(localeTag(), by === "month" ? { month: "long", year: "numeric" } : { day: "numeric", month: "short" });

/** The first week of every month, thinned out to what fits. */
function ticks(steps: Step[], by: Progress["by"]): { i: number; label: string }[] {
  const firsts = steps.flatMap((s, i) => {
    const d = new Date(s.start);
    const before = i ? new Date(steps[i - 1]!.start) : null;
    return !before || before.getMonth() !== d.getMonth() ? [{ i, label: d.toLocaleDateString(localeTag(), { month: "short", ...(by === "month" && d.getMonth() === 0 ? { year: "2-digit" } : {}) }) }] : [];
  });
  const every = Math.ceil(firsts.length / 7);
  return firsts.filter((_, n) => n % every === 0);
}

/** Left edge of a step's place, in percent. */
const middle = (i: number, n: number) => ((i + 0.5) / n) * 100;

function Months({ steps, by }: { steps: Step[]; by: Progress["by"] }) {
  return (
    <div className="relative mt-1.5 h-[14px] text-[11px] leading-[14px] text-grey-faint">
      {ticks(steps, by).map((x) => (
        <span key={x.i} className="absolute whitespace-nowrap" style={{ left: `${(x.i / steps.length) * 100}%` }}>
          {x.label}
        </span>
      ))}
    </div>
  );
}

function MetricPanel({ games, metric, busy, hovered, onHover }: { games: MatchGame[]; metric: ProgressMetric; busy: boolean; hovered: number | null; onHover: (i: number | null) => void }) {
  const reduceMotion = useReduceMotion();
  const p = useMemo(() => progressOf(games, metric), [games, metric]);
  const { label, low } = PROGRESS[metric];
  const trend = trendOf(p, metric);
  const n = p.steps.length;
  const known = p.steps.flatMap((s) => (s.line === null ? [] : [s.line])).concat(p.usual ?? []);
  // Room over and under the line; dots of single wild weeks stop at the edge.
  const pad = Math.max((Math.max(...known) - Math.min(...known)) * 0.35, Math.abs(p.usual ?? 0) * 0.06, 0.01);
  const [least, most] = [Math.max(0, Math.min(...known) - pad), PROGRESS[metric].percent ? Math.min(100, Math.max(...known) + pad) : Math.max(...known) + pad];
  const up = (v: number) => Math.min(100, Math.max(0, ((v - least) / (most - least)) * 100));
  const points = p.steps.flatMap((s, i) => (s.line === null ? [] : [{ x: middle(i, n), y: 100 - up(s.line) }]));
  const path = points.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(2)} ${q.y.toFixed(2)}`).join(" ");
  const tone = trend > 0 ? "text-win" : trend < 0 ? "text-loss" : "text-grey-faint";
  const shown = hovered !== null ? p.steps[hovered] : undefined;
  // The last week with games that count: behind the others after weeks of ARAM only.
  const last = p.steps.reduce((at, s, i) => (s.line === null ? at : i), 0);
  return (
    <Panel title={t(label)} actions={<BusyMark show={busy} />} bodyClassName="flex flex-col p-4">
      {p.now === null || p.usual === null ? (
        <Nothing busy={busy}>{PROGRESS[metric].rift ? t("Only Summoner's Rift games count here.") : t("No matches in this mode and period.")}</Nothing>
      ) : (
        <>
          <div className="mb-3 flex h-[34px] items-end justify-between gap-3">
            <span className="flex items-baseline gap-2">
              <span className="font-display text-[26px] font-bold leading-[30px] tabular-nums text-gold-1">{shown ? (shown.line === null ? "—" : written(metric, shown.line)) : written(metric, p.now)}</span>
              {shown ? (
                <span className="text-[12px] text-grey-1">{dayOf(shown.start, p.by)}</span>
              ) : (
                <span className={`flex items-center gap-1 text-[12px] ${tone}`}>
                  {trend !== 0 && (trend > 0 !== !!low ? <TrendingUp size={14} /> : <TrendingDown size={14} />)}
                  {trend > 0 ? t("better than usual") : trend < 0 ? t("worse than usual") : t("as usual")}
                  {last < n - 1 && <span className="text-grey-faint">· {dayOf(p.steps[last]!.start, p.by)}</span>}
                </span>
              )}
            </span>
            <span className="text-[12px] tabular-nums text-grey-faint">{t("Average: {value}", { value: written(metric, p.usual) })}</span>
          </div>
          <div className="relative h-[132px] border-b border-hex-line2" onMouseLeave={() => onHover(null)}>
            <span aria-hidden className="absolute inset-x-0 border-t border-dashed border-gold-4/70" style={{ bottom: `${up(p.usual)}%` }} />
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
              {points.length > 1 && <path d={`${path} L${points[points.length - 1]!.x} 100 L${points[0]!.x} 100 Z`} fill="rgb(var(--gold-3) / 0.12)" />}
              <motion.path
                key={path}
                d={path}
                fill="none"
                stroke="rgb(var(--gold-2))"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.35, ease: EASE }}
              />
            </svg>
            {p.steps.map((s, i) => (
              <span key={s.start} aria-hidden>
                {s.own !== null && <span className="absolute h-[4px] w-[4px] -translate-x-1/2 translate-y-1/2 rounded-full bg-grey-2/70" style={{ left: `${middle(i, n)}%`, bottom: `${up(s.own)}%` }} />}
                {s.line !== null && (hovered === i || (hovered === null && i === last)) && <span className="absolute h-[8px] w-[8px] -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-hex-black bg-gold-1" style={{ left: `${middle(i, n)}%`, bottom: `${up(s.line)}%` }} />}
              </span>
            ))}
            {hovered !== null && <span aria-hidden className="absolute inset-y-0 w-px bg-gold-3/50" style={{ left: `${middle(hovered, n)}%` }} />}
            <div className="absolute inset-0 flex">
              {p.steps.map((s, i) => (
                <span key={s.start} className="flex-1" onMouseEnter={() => onHover(i)} />
              ))}
            </div>
          </div>
          <Months steps={p.steps} by={p.by} />
        </>
      )}
    </Panel>
  );
}

function GamesPanel({ games, busy, hovered, onHover }: { games: MatchGame[]; busy: boolean; hovered: number | null; onHover: (i: number | null) => void }) {
  const p = useMemo(() => progressOf(games, "wins"), [games]);
  const most = Math.max(1, ...p.steps.map((s) => s.games));
  const shown = hovered !== null ? p.steps[hovered] : undefined;
  return (
    <Panel
      title={p.by === "week" ? t("Games each week") : t("Games each month")}
      actions={
        <span className="flex items-center gap-4 text-[12px] tabular-nums text-grey-1">
          {shown ? (
            <span>
              {dayOf(shown.start, p.by)} · {shown.games ? t("{w} wins, {l} losses", { w: shown.wins, l: shown.games - shown.wins }) : t("No games")}
            </span>
          ) : (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-[8px] w-[8px] bg-win" /> {t("Wins")}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-[8px] w-[8px] bg-loss" /> {t("Losses")}
              </span>
            </>
          )}
        </span>
      }
      bodyClassName="p-4"
    >
      {p.steps.length === 0 ? (
        <Nothing busy={busy}>{t("No matches in this mode and period.")}</Nothing>
      ) : (
        <>
          <div className="flex h-[110px] border-b border-hex-line2" onMouseLeave={() => onHover(null)}>
            {p.steps.map((s, i) => (
              <span key={s.start} onMouseEnter={() => onHover(i)} className={`flex h-full min-w-0 flex-1 flex-col justify-end transition-colors duration-100 ${hovered === i ? "bg-gold-1/[0.07]" : ""}`}>
                <span className="mx-auto w-3/4 max-w-[36px] bg-loss transition-[height] duration-300" style={{ height: `${((s.games - s.wins) / most) * 100}%` }} />
                <span className="mx-auto w-3/4 max-w-[36px] bg-win transition-[height] duration-300" style={{ height: `${(s.wins / most) * 100}%` }} />
              </span>
            ))}
          </div>
          <Months steps={p.steps} by={p.by} />
        </>
      )}
    </Panel>
  );
}

/** `rift`: the chosen mode can have lanes; elsewhere minions and vision say nothing. */
export function ProgressPanel({ games, rift, busy }: { games: MatchGame[]; rift: boolean; busy: boolean }) {
  // One week under the pointer in every chart at once.
  const [hovered, setHovered] = useState<number | null>(null);
  const by = useMemo(() => progressOf(games, "wins"), [games]);
  const at = hovered !== null && hovered < by.steps.length ? hovered : null;
  const metrics: ProgressMetric[] = rift ? ["wins", "kda", "cs", "vision"] : ["wins", "kda", "damage", "deaths"];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        {metrics.map((m) => (
          <MetricPanel key={m} games={games} metric={m} busy={busy} hovered={at} onHover={setHovered} />
        ))}
      </div>
      <GamesPanel games={games} busy={busy} hovered={at} onHover={setHovered} />
      <p className="px-1 text-[12px] text-grey-faint">
        {by.by === "week" ? t("The line is the average of the last {n} weeks, each dot a single week, the dashed line the whole period.", { n: WINDOW.week }) : t("The line is the average of the last {n} months, each dot a single month, the dashed line the whole period.", { n: WINDOW.month })}
      </p>
    </div>
  );
}
