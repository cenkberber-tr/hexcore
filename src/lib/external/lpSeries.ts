// The LP line of a season, put together from daily points and single games.
import type { MatchGame, RankedQueue } from "@/lib/types";
import type { LpTimelineEntry } from "@/lib/externalProfile";
import type { LpHistoryPoint, PreviousSeasonBadge } from "@/lib/external/types";
import { SEASON_WINDOWS, deduplicatePreviousSeasons, getSeasonWindow, normalizeSeasonLabel, resolveSeasonBadge, splitBaseSeason } from "@/lib/external/seasons";
import { normalizeDivision, normalizeTierName } from "@/lib/external/opggPage";

export function parseTimestampMs(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === "string" && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}
const RANK_TIER_ORDER = [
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
const MASTER_PLUS_TIERS = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"]);
const DIV_TO_INDEX: Record<string, number> = { IV: 0, "4": 0, III: 1, "3": 1, II: 2, "2": 2, I: 3, "1": 3 };
const INDEX_TO_DIV = ["IV", "III", "II", "I"] as const;
const ESTIMATED_LP_DELTA = 20;
function rankToAbsoluteLp(tier: string, division: string, lp: number): number {
  const t = normalizeTierName(tier);
  const idx = RANK_TIER_ORDER.indexOf(t as (typeof RANK_TIER_ORDER)[number]);
  if (idx < 0) return 0;
  if (idx >= 7) {
    return 2800 + Math.max(0, Math.round(lp || 0));
  }
  const divIdx = DIV_TO_INDEX[division.trim().toUpperCase()] ?? 0;
  const clampedLp = Math.max(0, Math.min(99, Math.round(lp || 0)));
  return idx * 400 + divIdx * 100 + clampedLp;
}
function absoluteLpToRank(absLp: number, masterTier: string): { tier: string; division: string; lp: number } {
  const clamped = Math.max(0, Math.round(absLp));
  if (clamped >= 2800) {
    const mTier = MASTER_PLUS_TIERS.has(masterTier) ? masterTier : "MASTER";
    return { tier: mTier, division: "", lp: clamped - 2800 };
  }
  const tierIdx = Math.floor(clamped / 400);
  const rem = clamped % 400;
  const divIdx = Math.floor(rem / 100);
  const lp = rem % 100;
  return {
    tier: RANK_TIER_ORDER[tierIdx] ?? "IRON",
    division: INDEX_TO_DIV[divIdx] ?? "IV",
    lp,
  };
}
function sameRankPoint(a: Pick<LpHistoryPoint, "tier" | "division" | "lp">, b: Pick<LpHistoryPoint, "tier" | "division" | "lp">): boolean {
  return (
    normalizeTierName(a.tier) === normalizeTierName(b.tier) &&
    normalizeDivision(a.division, normalizeTierName(a.tier)) === normalizeDivision(b.division, normalizeTierName(b.tier)) &&
    Math.round(a.lp || 0) === Math.round(b.lp || 0)
  );
}
/**
 * Merge a primary RankedQueue (e.g. LCU) with a fallback RankedQueue (e.g. OP.GG / U.GG)
 * so missing `losses` from LCU (e.g. players whose loss count is omitted as 0) are filled in.
 */
export function mergeRankedQueue(primary?: RankedQueue, fallback?: RankedQueue): RankedQueue | undefined {
  const isQueueRanked = (q?: RankedQueue): q is RankedQueue => !!q && !!normalizeTierName(q.tier) && normalizeTierName(q.tier) !== "NONE";
  if (!isQueueRanked(primary)) return isQueueRanked(fallback) ? fallback : (primary ?? fallback);
  if (!isQueueRanked(fallback)) return primary;
  if ((primary.losses ?? 0) === 0 && (fallback.losses ?? 0) > 0) {
    return {
      ...primary,
      wins: Math.max(primary.wins ?? 0, fallback.wins ?? 0),
      losses: fallback.losses,
    };
  }
  return primary;
}
const LP_GAME_WINDOW_BEFORE_MS = 12 * 3_600_000;
const LP_GAME_WINDOW_AFTER_MS = 30 * 60_000;
function hasGameNearTimestamp(endTimes: number[], ts: number): boolean {
  const minTs = ts - LP_GAME_WINDOW_BEFORE_MS;
  const maxTs = ts + LP_GAME_WINDOW_AFTER_MS;
  return endTimes.some((t) => t >= minTs && t <= maxTs);
}
/**
 * Filter untyped LP history snapshots (`queueVerified !== true`, such as OP.GG's
 * `lp_histories` without `game_type`) so Flex 5v5 snapshots never pollute the
 * Solo / Duo progression chart and vice versa.
 */
function filterQueueLpPoints(
  points: LpHistoryPoint[],
  targetQueueId: number,
  games: MatchGame[],
  currentRank?: RankedQueue,
  otherQueueRank?: RankedQueue,
): LpHistoryPoint[] {
  if (!points.length) return points;
  const otherQueueId = targetQueueId === 440 ? 420 : 440;
  const targetEnds: number[] = [];
  const otherEnds: number[] = [];
  for (const g of games) {
    if (!g.gameCreation || g.gameDuration < 300) continue;
    const endMs = g.gameCreation + Math.max(0, g.gameDuration) * 1000;
    if (g.queueId === targetQueueId) targetEnds.push(endMs);
    else if (g.queueId === otherQueueId) otherEnds.push(endMs);
  }

  const curTier = normalizeTierName(currentRank?.tier);
  const otherTier = normalizeTierName(otherQueueRank?.tier);
  const hasBothRanks =
    !!curTier &&
    curTier !== "NONE" &&
    !!otherTier &&
    otherTier !== "NONE";
  const curAbs = hasBothRanks
    ? rankToAbsoluteLp(curTier, normalizeDivision(currentRank?.division, curTier), currentRank?.leaguePoints ?? 0)
    : 0;
  const otherAbs = hasBothRanks
    ? rankToAbsoluteLp(otherTier, normalizeDivision(otherQueueRank?.division, otherTier), otherQueueRank?.leaguePoints ?? 0)
    : 0;
  const ranksSeparated = hasBothRanks && Math.abs(curAbs - otherAbs) >= 150;

  const pass1: LpHistoryPoint[] = [];
  for (const pt of points) {
    if (pt.queueVerified || pt.isPeak) {
      pass1.push(pt);
      continue;
    }
    const hasTarget = hasGameNearTimestamp(targetEnds, pt.timestamp);
    const hasOther = hasGameNearTimestamp(otherEnds, pt.timestamp);
    if (targetQueueId === 440) {
      if (!hasTarget || hasOther) continue;
    } else if (hasOther && !hasTarget) {
      continue;
    }
    if (ranksSeparated && !hasTarget) {
      const ptAbs = rankToAbsoluteLp(pt.tier, pt.division, pt.lp);
      if (Math.abs(ptAbs - otherAbs) <= 120 && Math.abs(ptAbs - curAbs) >= 220) {
        continue;
      }
    }
    pass1.push(pt);
  }

  // Drop isolated V-spike outliers among untyped points when neighboring points align.
  const scoreList = pass1.map((p) => rankToAbsoluteLp(p.tier, p.division, p.lp));
  const tailVirtual =
    curTier && curTier !== "NONE"
      ? rankToAbsoluteLp(curTier, normalizeDivision(currentRank?.division, curTier), currentRank?.leaguePoints ?? 0)
      : null;

  return pass1.filter((pt, i) => {
    if (pt.queueVerified || pt.isPeak) return true;
    const prev = i > 0 ? scoreList[i - 1]! : null;
    const next = i < pass1.length - 1 ? scoreList[i + 1]! : tailVirtual;
    if (prev === null || next === null) return true;
    const cur = scoreList[i]!;
    if (
      Math.abs(cur - prev) >= 180 &&
      Math.abs(cur - next) >= 180 &&
      Math.abs(prev - next) <= 120 &&
      !hasGameNearTimestamp(targetEnds, pt.timestamp)
    ) {
      return false;
    }
    return true;
  });
}
/** Inactivity after the last ranked game long enough for Diamond+ LP decay to start. */
const DECAY_INACTIVITY_MS = 14 * 86_400_000;
/** One ranked match used to reconstruct an LP curve. */
interface LpCurveEntry {
  timestamp: number;
  win: boolean;
  /** Real LP change, when known. */
  lpDelta?: number;
  /** Division this match promoted the player to, when known. */
  promotedTo?: { tier: string; division: string };
}
/**
 * Reconstruct a season's LP curve from ranked matches, using every hard fact available
 * instead of a blind ±20 LP walk:
 *
 * - Real per-match LP changes where the source knows them; elsewhere the last known
 *   win / loss change (so Master+ games do not count as +30 when the player gains ~+20).
 * - Promotions as fixed points: the curve between two promotions is corrected so it lands
 *   exactly on the next promoted division.
 * - The season peak: the part after the last fixed point is scaled so its highest point is
 *   exactly the peak LP, and no point is ever drawn above it. The peak's date is not trusted
 *   (OP.GG's "season high" date can be wrong), only its LP.
 * - The live rank: while the player is still active the end of the curve is corrected onto
 *   it; after a long inactivity the drop to the live rank is kept as decay at the end.
 *
 * Returned points are the rank after each match, plus a final live-rank point.
 */
function reconstructLpCurve(opts: {
  entries: LpCurveEntry[];
  current: { tier: string; division: string; lp: number };
  peak?: { tier: string; division: string; lp: number } | null;
  seasonLabel: string;
  seasonId?: number;
  nowMs?: number;
}): LpHistoryPoint[] {
  const entries = [...opts.entries].sort((a, b) => a.timestamp - b.timestamp);
  const n = entries.length;
  const nowMs = opts.nowMs ?? Date.now();
  const currentAbs = rankToAbsoluteLp(opts.current.tier, opts.current.division, opts.current.lp);
  const peakAbsRaw = opts.peak ? rankToAbsoluteLp(opts.peak.tier, opts.peak.division, opts.peak.lp) : null;
  const peakAbs = peakAbsRaw !== null && peakAbsRaw >= currentAbs ? peakAbsRaw : null;
  const apexTier = MASTER_PLUS_TIERS.has(normalizeTierName(opts.peak?.tier))
    ? normalizeTierName(opts.peak?.tier)
    : MASTER_PLUS_TIERS.has(normalizeTierName(opts.current.tier))
      ? normalizeTierName(opts.current.tier)
      : "MASTER";

  // 1. Per-match LP changes: real where known, otherwise the closest known win / loss change.
  const clampWin = (v: number) => Math.min(35, Math.max(10, v));
  const clampLoss = (v: number) => Math.max(-35, Math.min(-10, v));
  const firstWin = entries.find((e) => e.lpDelta !== undefined && e.lpDelta > 0)?.lpDelta;
  const firstLoss = entries.find((e) => e.lpDelta !== undefined && e.lpDelta < 0)?.lpDelta;
  let lastWin = firstWin !== undefined ? clampWin(firstWin) : ESTIMATED_LP_DELTA;
  let lastLoss = firstLoss !== undefined ? clampLoss(firstLoss) : -ESTIMATED_LP_DELTA;
  const deltas = entries.map((e) => {
    if (e.lpDelta !== undefined) {
      if (e.lpDelta > 0) lastWin = clampWin(e.lpDelta);
      else lastLoss = clampLoss(e.lpDelta);
      return e.lpDelta;
    }
    return e.win ? lastWin : lastLoss;
  });

  // 2. Fixed points: promotions (Master is the only apex tier with a known LP floor).
  const anchors: { idx: number; abs: number }[] = [];
  entries.forEach((e, idx) => {
    const p = e.promotedTo;
    if (!p) return;
    const tier = normalizeTierName(p.tier);
    if (tier === "GRANDMASTER" || tier === "CHALLENGER") return;
    // LP right after a promotion is the overflow above 100, usually a few to ~20 LP.
    const overflow = Math.max(0, Math.round(Math.min(deltas[idx]!, 40) / 2));
    anchors.push({ idx, abs: rankToAbsoluteLp(tier, normalizeDivision(p.division, tier), overflow) });
  });

  const abs: number[] = new Array(n).fill(0);
  const walkBack = (fromIdx: number, fromAbs: number) => {
    abs[fromIdx] = fromAbs;
    for (let i = fromIdx - 1; i >= 0; i--) abs[i] = Math.max(0, abs[i + 1]! - deltas[i + 1]!);
  };
  const walkForward = (fromIdx: number) => {
    for (let i = fromIdx + 1; i < n; i++) abs[i] = Math.max(0, abs[i - 1]! + deltas[i]!);
  };

  let tailStart: number;
  if (anchors.length > 0) {
    walkBack(anchors[0]!.idx, anchors[0]!.abs);
    for (let k = 1; k < anchors.length; k++) {
      const a = anchors[k - 1]!;
      const b = anchors[k]!;
      let x = a.abs;
      const raw: number[] = [];
      for (let i = a.idx + 1; i <= b.idx; i++) {
        x += deltas[i]!;
        raw.push(x);
      }
      const err = b.abs - raw[raw.length - 1]!;
      raw.forEach((v, j) => {
        abs[a.idx + 1 + j] = Math.max(0, Math.round(v + (err * (j + 1)) / raw.length));
      });
    }
    tailStart = anchors[anchors.length - 1]!.idx;
    walkForward(tailStart);
  } else if (peakAbs !== null && peakAbs > currentAbs) {
    // No fixed point: the peak most likely sits where the running LP balance is highest.
    let run = 0;
    let best = Number.NEGATIVE_INFINITY;
    let peakIdx = 0;
    deltas.forEach((d, i) => {
      run += d;
      if (run > best) {
        best = run;
        peakIdx = i;
      }
    });
    walkBack(peakIdx, peakAbs);
    walkForward(peakIdx);
    tailStart = peakIdx;
  } else {
    walkBack(n - 1, currentAbs);
    tailStart = n - 1;
  }

  // 3. Scale the part after the last fixed point so it peaks exactly at the season peak.
  if (peakAbs !== null && tailStart < n - 1) {
    const start = abs[tailStart]!;
    let mx = start;
    for (let i = tailStart; i < n; i++) mx = Math.max(mx, abs[i]!);
    if (mx > start && peakAbs > start && mx !== peakAbs) {
      const f = (peakAbs - start) / (mx - start);
      for (let i = tailStart + 1; i < n; i++) {
        if (abs[i]! > start) abs[i] = Math.round(start + (abs[i]! - start) * f);
      }
    }
  }

  // 4. Land on the live rank while the player is active; otherwise keep decay at the end.
  const active = n > 0 && nowMs - entries[n - 1]!.timestamp < DECAY_INACTIVITY_MS;
  if (active && n > 0 && abs[n - 1] !== currentAbs) {
    let from = tailStart;
    for (let i = tailStart; i < n; i++) if (abs[i]! >= abs[from]!) from = i;
    if (from >= n - 1) from = Math.max(0, tailStart);
    const span = n - 1 - from;
    if (span > 0) {
      const err = currentAbs - abs[n - 1]!;
      for (let i = from + 1; i < n; i++) abs[i] = Math.max(0, Math.round(abs[i]! + (err * (i - from)) / span));
    }
  }
  if (peakAbs !== null) {
    for (let i = 0; i < n; i++) abs[i] = Math.min(abs[i]!, peakAbs);
  }

  const toRank = (a: number) => absoluteLpToRank(a, a >= 2800 ? apexTier : "MASTER");
  let peakMarked = false;
  const points: LpHistoryPoint[] = entries.map((e, i) => {
    const r = toRank(abs[i]!);
    const isPeak = peakAbs !== null && !peakMarked && abs[i] === peakAbs;
    if (isPeak) peakMarked = true;
    return {
      timestamp: e.timestamp,
      tier: r.tier,
      division: r.division,
      lp: r.lp,
      seasonId: opts.seasonId,
      seasonLabel: opts.seasonLabel,
      ...(e.lpDelta !== undefined ? { deltaLp: e.lpDelta } : {}),
      win: e.win,
      estimated: !isPeak && !e.promotedTo,
      ...(isPeak ? { isPeak: true } : {}),
    };
  });

  const live: LpHistoryPoint = {
    timestamp: Math.max(nowMs, (points[points.length - 1]?.timestamp ?? 0) + 1),
    tier: normalizeTierName(opts.current.tier),
    division: normalizeDivision(opts.current.division, normalizeTierName(opts.current.tier)),
    lp: opts.current.lp,
    seasonId: opts.seasonId,
    seasonLabel: opts.seasonLabel,
    estimated: false,
  };
  const last = points[points.length - 1];
  if (!last) return [live];
  if (sameRankPoint(last, live)) {
    points[points.length - 1] = { ...last, estimated: false };
  } else {
    // After a long break the drop to the live rank is inactivity decay: the rank holds until
    // decay can start, then falls to the live rank. On a time axis this reads as "held, then
    // decayed" instead of one huge loss right after the last game.
    const decayStart = last.timestamp + DECAY_INACTIVITY_MS;
    const isDecay = !active && currentAbs < abs[n - 1]!;
    if (isDecay && decayStart < live.timestamp) {
      points.push({
        timestamp: decayStart,
        tier: last.tier,
        division: last.division,
        lp: last.lp,
        seasonId: opts.seasonId,
        seasonLabel: opts.seasonLabel,
        estimated: true,
        decay: true,
      });
    }
    points.push({ ...live, ...(isDecay ? { deltaLp: currentAbs - abs[n - 1]! } : {}), ...(isDecay ? { decay: true } : {}) });
  }
  return points;
}
/**
 * Build an intra-season LP progression series for `"current"` or a selected previous season:
 * 1) Real `lpHistory` checkpoints matching that season + peak/current checkpoints (`isEstimated: false`).
 * 2) Reconstructed per-match Solo/Duo (`queueId === 420`, non-remake >= 300s) LP trajectory
 *    anchored to `currentRank` or the season badge (`isEstimated: true`).
 * 3) Previous season `[peak, seasonEnd]` or multi-split checkpoints (`S13 S1/S2`, `S14 S1/S2/S3`)
 *    when match history does not reach back far enough.
 * 4) Single fallback checkpoint when only one summary badge exists (`isDetailed: false`).
 */
export function buildSeasonLpSeries(opts: {
  selectedSeasonKey: string;
  previousSeasons?: PreviousSeasonBadge[];
  currentRank?: RankedQueue;
  otherQueueRank?: RankedQueue;
  currentSeasonHigh?: LpHistoryPoint;
  lpHistory?: LpHistoryPoint[];
  games: MatchGame[];
  queueId?: number;
  /** Ranked matches with real LP changes / promotions (U.GG), preferred over `games`. */
  lpTimeline?: LpTimelineEntry[];
}): { points: LpHistoryPoint[]; isDetailed: boolean; isEstimated: boolean } {
  const prevSeasons = deduplicatePreviousSeasons(opts.previousSeasons ?? []);
  const isCurrent = opts.selectedSeasonKey === "current";
  const badge = isCurrent ? undefined : resolveSeasonBadge(opts.selectedSeasonKey, prevSeasons);
  if (!isCurrent && !badge) {
    return { points: [], isDetailed: false, isEstimated: false };
  }

  const targetQueueId = opts.queueId ?? 420;
  const rankedGames = opts.games.filter(
    (g) => g.queueId === targetQueueId && g.gameDuration >= 300 && g.participants[0] !== undefined,
  );
  const window = getSeasonWindow(badge?.label ?? "current", isCurrent, prevSeasons, rankedGames);

  // 1. Real LP history points matching the selected season.
  const prevSeasonIds = new Set(prevSeasons.map((ps) => ps.seasonId));
  const realPointsRaw: LpHistoryPoint[] = (opts.lpHistory ?? [])
    .filter((pt) => {
      if (!normalizeTierName(pt.tier)) return false;
      if (isCurrent) {
        if (pt.seasonLabel && normalizeSeasonLabel(pt.seasonLabel) === "CURRENT") return true;
        if (pt.seasonId !== undefined && prevSeasonIds.has(pt.seasonId)) return false;
        return pt.timestamp >= window.startMs && pt.timestamp < window.endMs;
      }
      if (pt.seasonId !== undefined && pt.seasonId === badge!.seasonId) return true;
      if (pt.seasonLabel && normalizeSeasonLabel(pt.seasonLabel) === normalizeSeasonLabel(badge!.label)) return true;
      return pt.seasonId === undefined && !pt.seasonLabel && pt.timestamp >= window.startMs && pt.timestamp < window.endMs;
    })
    .map((pt) => ({
      ...pt,
      tier: normalizeTierName(pt.tier),
      division: normalizeDivision(pt.division, normalizeTierName(pt.tier)),
      estimated: false,
    }))
    .sort((a, b) => a.timestamp - b.timestamp);

  const realPoints = filterQueueLpPoints(
    realPointsRaw,
    targetQueueId,
    opts.games,
    isCurrent ? opts.currentRank : undefined,
    isCurrent ? opts.otherQueueRank : undefined,
  );

  // Inject current season's official high tier if provided (e.g. from OP.GG current_season_high_tiers).
  const normalizedSeasonHigh =
    isCurrent && opts.currentSeasonHigh && normalizeTierName(opts.currentSeasonHigh.tier)
      ? {
          ...opts.currentSeasonHigh,
          tier: normalizeTierName(opts.currentSeasonHigh.tier),
          division: normalizeDivision(opts.currentSeasonHigh.division, normalizeTierName(opts.currentSeasonHigh.tier)),
          timestamp:
            opts.currentSeasonHigh.timestamp && opts.currentSeasonHigh.timestamp > 0
              ? opts.currentSeasonHigh.timestamp
              : window.startMs + 86_400_000,
          isPeak: true,
          estimated: false,
        }
      : null;

  if (normalizedSeasonHigh && realPoints.length > 0) {
    const highAbs = rankToAbsoluteLp(normalizedSeasonHigh.tier, normalizedSeasonHigh.division, normalizedSeasonHigh.lp);
    const maxRealAbs = Math.max(...realPoints.map((p) => rankToAbsoluteLp(p.tier, p.division, p.lp)));
    if (highAbs > maxRealAbs && !realPoints.some((p) => sameRankPoint(p, normalizedSeasonHigh))) {
      realPoints.push(normalizedSeasonHigh);
      realPoints.sort((a, b) => a.timestamp - b.timestamp);
    }
  }

  // Ensure live currentRank terminates the current-season curve when real points exist and differ.
  const anchorTierRaw = normalizeTierName(isCurrent ? opts.currentRank?.tier : badge?.tier);
  if (isCurrent && anchorTierRaw && realPoints.length >= 1) {
    const livePt: LpHistoryPoint = {
      timestamp: Math.max(Date.now(), realPoints[realPoints.length - 1]!.timestamp + 1),
      tier: anchorTierRaw,
      division: normalizeDivision(opts.currentRank?.division, anchorTierRaw),
      lp: opts.currentRank?.leaguePoints ?? 0,
      seasonLabel: "Current",
      estimated: false,
    };
    const lastReal = realPoints[realPoints.length - 1]!;
    if (!sameRankPoint(lastReal, livePt)) {
      realPoints.push(livePt);
    }
  }

  if (realPoints.length >= 2) {
    return { points: realPoints, isDetailed: true, isEstimated: false };
  }

  // Anchor rank for reconstruction / fallback.
  const anchorTier = anchorTierRaw;
  const anchor = anchorTier
    ? {
        tier: anchorTier,
        division: normalizeDivision(isCurrent ? opts.currentRank?.division : badge?.division, anchorTier),
        lp: isCurrent ? (opts.currentRank?.leaguePoints ?? 0) : (badge?.lp ?? 0),
      }
    : null;

  // 2. Reconstruct intra-season trajectory walking backward from anchor across Solo/Duo games.
  const seasonGames = rankedGames
    .filter((g) => g.gameCreation >= window.startMs && g.gameCreation < window.endMs)
    .sort((a, b) => b.gameCreation - a.gameCreation);

  // Current season: rebuild the curve from real LP changes / promotions when U.GG has them,
  // bounded by the season peak and closed on the live rank.
  if (isCurrent && anchor) {
    const timelineEntries: LpCurveEntry[] = (opts.lpTimeline ?? [])
      .filter(
        (e) =>
          e.queueId === targetQueueId &&
          e.durationSec >= 300 &&
          e.timestamp >= window.startMs &&
          e.timestamp < window.endMs,
      )
      .map((e) => ({ timestamp: e.timestamp, win: e.win, lpDelta: e.lpDelta, promotedTo: e.promotedTo }));
    const gameEntries: LpCurveEntry[] = seasonGames.map((g) => ({
      timestamp: g.gameCreation,
      win: !!g.participants[0]!.stats.win,
    }));
    const useTimeline = timelineEntries.length >= 2 && timelineEntries.length >= gameEntries.length * 0.6;
    const entries = useTimeline ? timelineEntries : gameEntries;
    if (entries.length >= 2) {
      const curve = reconstructLpCurve({
        entries,
        current: anchor,
        peak: normalizedSeasonHigh,
        seasonLabel: "Current",
      });
      return { points: curve, isDetailed: true, isEstimated: true };
    }
  }

  const reconstructed: LpHistoryPoint[] = [];
  if (anchor && seasonGames.length > 0) {
    let absLp = rankToAbsoluteLp(anchor.tier, anchor.division, anchor.lp);
    let activeMasterTier = MASTER_PLUS_TIERS.has(anchor.tier) ? anchor.tier : "MASTER";
    for (const g of seasonGames) {
      const win = !!g.participants[0]!.stats.win;
      const deltaLp = win ? ESTIMATED_LP_DELTA : -ESTIMATED_LP_DELTA;
      if (absLp < 2800) activeMasterTier = "MASTER";
      const rank = absoluteLpToRank(absLp, activeMasterTier);
      reconstructed.push({
        timestamp: g.gameCreation,
        tier: rank.tier,
        division: rank.division,
        lp: rank.lp,
        seasonId: badge?.seasonId,
        seasonLabel: badge?.label ?? "Current",
        win,
        estimated: true,
      });
      absLp = Math.max(0, absLp - deltaLp);
    }
    reconstructed.reverse();
  }

  if (reconstructed.length >= 2) {
    return { points: reconstructed, isDetailed: true, isEstimated: true };
  }

  // 3. Multi-split seasons or season Peak -> End trajectory when match history is too short.
  if (badge) {
    const normLabel = normalizeSeasonLabel(badge.label);
    const base = splitBaseSeason(normLabel) ?? normLabel;
    const splitBadges = prevSeasons.filter((ps) => {
      const lbl = normalizeSeasonLabel(ps.label);
      return (splitBaseSeason(lbl) ?? lbl) === base && !!normalizeTierName(ps.tier);
    });
    if (splitBadges.length >= 2) {
      const splitPoints: LpHistoryPoint[] = splitBadges.map((sb) => {
        const sbWin = SEASON_WINDOWS[normalizeSeasonLabel(sb.label)];
        const fallbackTs = sbWin && Number.isFinite(sbWin.endMs) ? sbWin.endMs : Date.now();
        return {
          timestamp: sb.timestamp ?? fallbackTs,
          label: sb.label,
          tier: normalizeTierName(sb.tier),
          division: normalizeDivision(sb.division, normalizeTierName(sb.tier)),
          lp: sb.lp,
          seasonId: sb.seasonId,
          seasonLabel: sb.label,
          estimated: false,
        };
      });
      return { points: splitPoints, isDetailed: true, isEstimated: false };
    }

    if (badge.peak && normalizeTierName(badge.peak.tier)) {
      const peakTier = normalizeTierName(badge.peak.tier);
      const peakDiv = normalizeDivision(badge.peak.division, peakTier);
      const endTs = badge.timestamp ?? (Number.isFinite(window.endMs) ? window.endMs : Date.now());
      const peakTs = badge.peak.timestamp && badge.peak.timestamp > 0 ? badge.peak.timestamp : Math.min(endTs - 86_400_000, window.startMs + 86_400_000);
      const peakPt: LpHistoryPoint = {
        timestamp: peakTs,
        label: badge.peak.timestamp ? undefined : badge.label,
        tier: peakTier,
        division: peakDiv,
        lp: badge.peak.lp,
        seasonId: badge.seasonId,
        seasonLabel: badge.label,
        isPeak: true,
        estimated: false,
      };
      const endPt: LpHistoryPoint = {
        timestamp: Math.max(peakTs + 1, endTs),
        label: badge.timestamp ? undefined : badge.label,
        tier: normalizeTierName(badge.tier),
        division: normalizeDivision(badge.division, normalizeTierName(badge.tier)),
        lp: badge.lp,
        seasonId: badge.seasonId,
        seasonLabel: badge.label,
        estimated: false,
      };
      if (!sameRankPoint(peakPt, endPt)) {
        return { points: [peakPt, endPt].sort((a, b) => a.timestamp - b.timestamp), isDetailed: true, isEstimated: false };
      }
    }
  }

  // 4. Single-point fallback.
  if (reconstructed.length === 1) {
    return { points: reconstructed, isDetailed: false, isEstimated: true };
  }
  if (anchor) {
    const fallbackTs =
      badge?.timestamp ?? (Number.isFinite(window.endMs) ? window.endMs : Date.now());
    return {
      points: [
        {
          timestamp: fallbackTs,
          label: badge?.label ?? "Current",
          tier: anchor.tier,
          division: anchor.division,
          lp: anchor.lp,
          seasonId: badge?.seasonId,
          seasonLabel: badge?.label,
          estimated: false,
        },
      ],
      isDetailed: false,
      isEstimated: false,
    };
  }
  return { points: [], isDetailed: false, isEstimated: false };
}
