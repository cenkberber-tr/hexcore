// One queue's rank in Profile Analysis.
import { useEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import { motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useApexCutoff } from "@/lib/apexCutoffs";
import { rankEmblemUrl } from "@/lib/assets";
import { formatRank, isRanked } from "@/lib/format";
import { type LpHistoryPoint } from "@/lib/externalProfile";
import type { RankedQueue } from "@/lib/types";
import { formatPercent } from "@/lib/statNames";
import { t } from "@/i18n";
import { TIER_COLOR, nextDivision, rankScore } from "@/features/lookup/widgets/ranks";

/**
 * A ranked queue beside the player's panel: the emblem in a ring that is the way to the next division, LP,
 * wins against losses, the season peak on hover. Clicking it filters the page by that queue (again: clears it).
 */
export function RankedQueueCard({
  title,
  queue,
  peak,
  region,
  soloQueue = false,
  selected = false,
  onClick,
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
  const said = step && (step.need > 0 ? `${step.target}: ${t("{n} LP", { n: step.need })}` : t("Above the {rank} cutoff", { rank: step.target }));
  const stepTitle = step && (step.cutoff !== undefined ? t("{rank} cutoff on this server: {n} LP (live, replays.lol)", { rank: step.target, n: step.cutoff }) : `${t("Next tier:")} ${said}`);
  const Root = onClick ? "button" : "div";
  const card = useRef<HTMLElement>(null);
  const frame = useRef(0);
  // The light follows the pointer and the emblem turns to it (`.rank-card` in index.css). Only the
  // art moves: the client's browser blurs text in a turned box.
  const follow = (e: MouseEvent) => {
    if (reduceMotion) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = card.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const [x, y] = [(clientX - r.left) / r.width, (clientY - r.top) / r.height];
      el.style.setProperty("--x", `${(x * 100).toFixed(1)}%`);
      el.style.setProperty("--y", `${(y * 100).toFixed(1)}%`);
      el.style.setProperty("--rx", `${((0.5 - y) * 26).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${((x - 0.5) * 34).toFixed(2)}deg`);
    });
  };
  const rest = () => {
    cancelAnimationFrame(frame.current);
    card.current?.style.setProperty("--rx", "0deg");
    card.current?.style.setProperty("--ry", "0deg");
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const share = step ? Math.max(2, step.progress) : 100;
  return (
    <Root
      ref={card as never}
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": selected, title: selected ? t("Show all queues again") : t("Filter stats by {queue}", { queue: title }) } : {})}
      onMouseMove={follow}
      onMouseLeave={rest}
      data-on={selected || undefined}
      className={`rank-card group relative flex h-full w-full min-w-0 items-center border bg-hex-black text-left transition-[border-color,box-shadow] duration-200 ${onClick ? "" : "cursor-default"}`}
      style={{ "--tier": color } as CSSProperties}
    >
      {/* What stands behind: the tier's colour in cut planes, its emblem large and faint, the light. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="rank-card-plane absolute inset-0" />
        <span className="rank-card-cut absolute inset-0" />
        {ranked && <GameImage src={rankEmblemUrl(queue!.tier)} alt="" className="rank-card-ghost absolute right-[-150px] top-1/2 h-[330px] w-[587px] max-w-none object-contain" />}
        <span className="rank-card-light absolute inset-0" />
        {ranked && !reduceMotion && <span className="rank-card-sheen absolute inset-y-0 left-0 w-[70px]" />}
        <span className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${color}, transparent)` }} />
      </span>

      {/* The emblem in the ring of its LP: it stands in front of the card and may reach past its edge. */}
      <span className="relative ml-[12px] flex h-[92px] w-[92px] shrink-0 items-center justify-center [perspective:420px]" title={stepTitle ?? undefined}>
        <span className="rank-card-stage relative flex h-full w-full items-center justify-center">
          {ranked && <span aria-hidden className="rank-card-rays absolute inset-[-6px]" />}
          <svg aria-hidden viewBox="0 0 92 92" className="absolute inset-0 -rotate-90">
            <circle cx="46" cy="46" r="42" fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="5" />
            <circle cx="46" cy="46" r="42" fill="none" stroke={color} strokeOpacity="0.22" strokeWidth="1" />
            {ranked && (
              <motion.circle
                cx="46"
                cy="46"
                r="42"
                fill="none"
                stroke={color}
                strokeWidth="3"
                pathLength={100}
                strokeDasharray={100}
                initial={reduceMotion ? false : { strokeDashoffset: 100 }}
                animate={{ strokeDashoffset: 100 - share }}
                transition={{ duration: 0.9, ease: EASE }}
                style={{ filter: `drop-shadow(0 0 3px ${color})` }}
              />
            )}
          </svg>
          {ranked ? (
            // The crest is the middle quarter of its picture.
            <span className="rank-card-emblem relative flex h-[64px] w-[92px] items-center justify-center">
              <GameImage src={rankEmblemUrl(queue!.tier)} alt="" className="pointer-events-none h-[190px] w-[338px] max-w-none shrink-0 select-none object-contain" />
            </span>
          ) : (
            <span className="h-[34px] w-[34px] rotate-45 border border-dashed border-grey-3" />
          )}
        </span>
      </span>

      <span className="relative min-w-0 flex-1 pl-[14px] pr-[14px] text-[11px] leading-[15px] tabular-nums">
        <span className="block truncate text-grey-1">{title}</span>
        <span className="block truncate font-display text-[20px] font-bold leading-[24px] text-gold-1" style={ranked ? { color, textShadow: `0 0 14px ${color}66` } : undefined}>
          {queue ? formatRank(queue.tier, queue.division) : t("Unranked")}
        </span>
        {ranked ? (
          <>
            <span className="mt-[2px] flex items-baseline justify-between gap-2" title={stepTitle ?? undefined}>
              <span className="shrink-0 text-[13px] font-bold text-gold-1">{t("{n} LP", { n: lp })}</span>
              {said && <span className="truncate text-grey-1">{said}</span>}
            </span>
            <span className="mt-[7px] block" title={peakHigher && peak ? `${t("Season peak")}: ${formatRank(peak.tier, peak.division)} ${t("{n} LP", { n: peak.lp })}` : undefined}>
              <span className="flex h-[3px] bg-loss/70">
                <motion.span className="block h-full bg-win" initial={reduceMotion ? false : { width: 0 }} animate={{ width: `${games > 0 ? (wins / games) * 100 : 0}%` }} transition={{ duration: 0.7, ease: EASE }} />
              </span>
              <span className="mt-[4px] flex justify-between">
                <span className="text-grey-1">{t("{w}W {l}L", { w: wins, l: losses })}</span>
                <span className={`font-semibold ${wr >= 50 ? "text-win" : "text-loss"}`}>{t("{wr} wins", { wr: formatPercent(wr) })}</span>
              </span>
            </span>
          </>
        ) : (
          <span className="block text-grey-faint">{games > 0 ? t("{w}W {l}L this season", { w: wins, l: losses }) : t("No ranked games this season")}</span>
        )}
      </span>
    </Root>
  );
}
