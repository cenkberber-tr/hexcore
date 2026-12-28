// One queue's rank in Profile Analysis.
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
 * A ranked queue beside the player's panel: the emblem, LP with the way to the next division, wins against
 * losses, the season peak on hover. Clicking it filters the page by that queue (again: clears it).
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
  const grow = { duration: 0.7, ease: EASE };
  const start = reduceMotion ? (false as const) : { width: 0 };
  return (
    <Root
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": selected, title: selected ? t("Show all queues again") : t("Filter stats by {queue}", { queue: title }) } : {})}
      className={`group relative flex h-full w-full min-w-0 items-center gap-[14px] overflow-hidden border bg-hex-panel/80 px-[14px] text-left transition-[border-color] duration-200 ${selected ? "" : `border-hex-line ${onClick ? "hover:border-gold-5" : ""}`}`}
      style={selected ? { borderColor: color } : undefined}
    >
      {/* The tier's colour glows behind the emblem, stronger for the queue the page is filtered by. */}
      <span aria-hidden className={`pointer-events-none absolute -left-[50px] top-1/2 h-[190px] w-[190px] -translate-y-1/2 transition-opacity duration-300 ${selected ? "opacity-50" : "opacity-20 group-hover:opacity-35"}`} style={{ background: `radial-gradient(closest-side, ${color}, transparent)` }} />
      <span className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center overflow-hidden">
        {ranked ? (
          <GameImage src={rankEmblemUrl(queue!.tier)} alt="" className="pointer-events-none h-[265%] w-[265%] max-w-none select-none object-contain" />
        ) : (
          <span className="h-9 w-9 rotate-45 border border-dashed border-grey-3" />
        )}
      </span>
      <span className="relative min-w-0 flex-1 text-[11px] leading-[15px] tabular-nums">
        <span className="block truncate text-grey-muted">{title}</span>
        <span className="block truncate font-display text-[18px] font-bold leading-[23px]" style={{ color: ranked ? color : undefined }}>
          {queue ? formatRank(queue.tier, queue.division) : t("Unranked")}
        </span>
        {ranked ? (
          <>
            <span className="flex justify-between gap-2" title={stepTitle ?? undefined}>
              <span className="shrink-0 font-semibold text-gold-1">{t("{n} LP", { n: lp })}</span>
              {said && <span className="truncate text-grey-faint">{said}</span>}
            </span>
            <span className="mt-[3px] block h-[4px] bg-hex-black/80">
              <motion.span className="block h-full" style={{ backgroundColor: color }} initial={start} animate={{ width: `${step ? Math.max(2, step.progress) : 100}%` }} transition={grow} />
            </span>
            <span className="mt-[6px] flex items-center gap-[8px]" title={peakHigher && peak ? `${t("Season peak")}: ${formatRank(peak.tier, peak.division)} ${t("{n} LP", { n: peak.lp })}` : undefined}>
              <span className="flex h-[4px] min-w-0 flex-1 bg-loss/70">
                <motion.span className="block h-full bg-win" initial={start} animate={{ width: `${games > 0 ? (wins / games) * 100 : 0}%` }} transition={grow} />
              </span>
              <span className="shrink-0 text-grey-1">{t("{w}W {l}L", { w: wins, l: losses })}</span>
              <span className={`shrink-0 font-semibold ${wr >= 50 ? "text-win" : "text-loss"}`}>{formatPercent(wr)}</span>
            </span>
          </>
        ) : (
          <span className="block text-grey-faint">{games > 0 ? t("{w}W {l}L this season", { w: wins, l: losses }) : t("No ranked games this season")}</span>
        )}
      </span>
    </Root>
  );
}
