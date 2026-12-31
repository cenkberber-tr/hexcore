// The rank history chart: its lines, zoom, time ticks and tooltip.
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { AutoHeight, FadeSwitch, useReduceMotion } from "@/components/motion";
import { MorphDialog, MorphDialogHeader, MorphSource, useMorph } from "@/components/MorphDialog";
import { GameImage, Select } from "@/components/ui";
import { rankEmblemUrl } from "@/lib/assets";
import { formatRank, isRanked } from "@/lib/format";
import { buildSeasonLpSeries, displaySeasonLabel, type LpHistoryPoint, type LpTimelineEntry, type PreviousSeasonBadge } from "@/lib/externalProfile";
import type { MatchGame, RankedQueue } from "@/lib/types";
import { localeTag, t, useLang } from "@/i18n";
import { TIER_COLOR, TIER_ORDER, pickHigherRank, rankScore, shortRankAtScore, shortTierCode } from "@/features/lookup/widgets/ranks";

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
export function formatChartDate(ts: number, includeTime = false): string {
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
export function RankHistoryChart({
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
  mini = false,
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
  /** Beside the matches: no heading and no choice of season; both are in the large one. */
  mini?: boolean;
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
  /** This season in detail, or every season. */
  const [view, setView] = useState<"current" | "all">("current");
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

  // Unranked this season: only the seasons before it.
  const ranksNow = allPoints.some((p) => p.key === "current");
  const effectiveSelected = view === "current" && ranksNow ? "current" : "all";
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
    ...(ranksNow ? [{ value: "current", label: t("This season") }] : []),
    { value: "all", label: t("All history") },
  ];

  const handleSelectChange = (val: string) => {
    setHoveredIdx(null);
    setView(val === "all" ? "all" : "current");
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
          <div className="truncate text-[10px] uppercase tracking-client text-grey-faint">{mini ? t("This season") : t("Rank history")}</div>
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
          {!mini && (
            <Select
              size="xs"
              className="w-[136px] shrink-0"
              value={effectiveSelected}
              onChange={handleSelectChange}
              aria-label={t("Rank history")}
              options={selectOptions}
            />
          )}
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
                        className={!isSeasonView && p.rawKey === "current" ? "cursor-pointer" : undefined}
                        onMouseEnter={() => setHoveredIdx(i)}
                        onClick={() => {
                          if (suppressClickRef.current) {
                            suppressClickRef.current = false;
                            return;
                          }
                          if (!isSeasonView && p.rawKey === "current") handleSelectChange("current");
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

      {/* The highest rank reached in each season, oldest first, in the tier's colour. */}
      {seasonPeaks.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {seasonPeaks.map((sp) => {
            const active = effectiveSelected === sp.key;
            return (
              <span
                key={sp.key}
                title={`${sp.label} · ${t("Peak")}: ${formatRank(sp.tier, sp.division)} ${sp.lp} LP`}
                className="flex items-center gap-1 border px-1.5 py-[3px] text-[10.5px] leading-none transition-colors"
                style={{ borderColor: `${sp.color}${active ? "cc" : "59"}`, backgroundColor: active ? `${sp.color}26` : `${sp.color}12` }}
              >
                <span className="tabular-nums text-grey-2">{sp.label}</span>
                <span className="font-semibold" style={{ color: sp.color }}>
                  {formatRank(sp.tier, sp.division)}
                </span>
              </span>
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
