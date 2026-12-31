// Ranked seasons: their names on each site, one name for all, their order and their dates.
import { seasonStartMs } from "@/lib/season";
import type { MatchGame } from "@/lib/types";
import type { PreviousSeasonBadge } from "@/lib/external/types";

const OPGG_SEASON_LABELS: Record<number, string> = {
  13: "S2019",
  15: "S2020",
  17: "S2021",
  19: "S2022",
  21: "S13 S1",
  23: "S13 S2",
  25: "S14 S1",
  27: "S14 S2",
  29: "S14 S3",
  31: "S2025",
  33: "S2026",
};
const UGG_SEASON_LABELS: Record<number, string> = {
  14: "S2019",
  16: "S2020",
  18: "S2021",
  20: "S2022",
  21: "S13",
  22: "S14 S1",
  23: "S14 S2",
  24: "S14 S3",
  25: "S2025",
  26: "S2026",
};
export const CANONICAL_SEASON_BY_LABEL: Record<string, { seasonId: number; order: number }> = {
  S2019: { seasonId: 13, order: 20190 },
  S2020: { seasonId: 15, order: 20200 },
  S2021: { seasonId: 17, order: 20210 },
  S2022: { seasonId: 19, order: 20220 },
  S13: { seasonId: 21, order: 20230 },
  "S13 S1": { seasonId: 21, order: 20231 },
  "S13 S2": { seasonId: 23, order: 20232 },
  S14: { seasonId: 25, order: 20240 },
  "S14 S1": { seasonId: 25, order: 20241 },
  "S14 S2": { seasonId: 27, order: 20242 },
  "S14 S3": { seasonId: 29, order: 20243 },
  S2025: { seasonId: 31, order: 20250 },
  S2026: { seasonId: 33, order: 20260 },
};
/**
 * A season's name as the UI shows it: always the season number, never the year Riot used for a
 * while ("S2022" → "S12", "S2025" → "S15"), and splits with a dot ("S14 S3" → "S14.3").
 * Only for display: the stored labels stay as they are, since matching and sorting use them.
 */
export function displaySeasonLabel(label: string): string {
  const m = /^S(\d+)(?:\s*S(\d+))?$/i.exec(label.trim().replace(/\s+/g, " "));
  if (!m) return label;
  const raw = Number(m[1]);
  const season = raw >= 2010 ? raw - 2010 : raw;
  return m[2] ? `S${season}.${Number(m[2])}` : `S${season}`;
}
export function normalizeSeasonLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toUpperCase();
}
export function splitBaseSeason(normLabel: string): string | null {
  const m = /^(S\d+)\s+S\d+$/.exec(normLabel);
  return m ? m[1]! : null;
}
function seasonSortOrder(badge: Pick<PreviousSeasonBadge, "label" | "seasonId">): number {
  const norm = normalizeSeasonLabel(badge.label);
  const canonical = CANONICAL_SEASON_BY_LABEL[norm];
  if (canonical) return canonical.order;
  const m = /^S(\d+)(?:\s+S(\d+))?$/.exec(norm);
  if (m) {
    const rawYear = Number(m[1]);
    const split = m[2] ? Number(m[2]) : 0;
    const year = rawYear >= 2000 ? rawYear : 2010 + rawYear;
    return year * 10 + split;
  }
  return badge.seasonId;
}
/**
 * Deduplicate and chronologically sort previous season badges across OP.GG and U.GG.
 * Later lists override earlier ones on matching normalized label or colliding seasonId,
 * and unsplit base labels (e.g. "S13") are collapsed when split entries ("S13 S1"/"S13 S2") exist.
 */
export function deduplicatePreviousSeasons(...lists: PreviousSeasonBadge[][]): PreviousSeasonBadge[] {
  const byLabel = new Map<string, PreviousSeasonBadge>();
  for (const list of lists) {
    for (const raw of list) {
      if (!raw || !raw.tier) continue;
      const normLabel = normalizeSeasonLabel(raw.label || `S${raw.seasonId}`);
      const canonical = CANONICAL_SEASON_BY_LABEL[normLabel];
      const prev = byLabel.get(normLabel);
      byLabel.set(normLabel, {
        ...raw,
        label: normLabel,
        seasonId: canonical ? canonical.seasonId : raw.seasonId,
        timestamp: raw.timestamp ?? prev?.timestamp,
        peak: raw.peak ?? prev?.peak,
      });
    }
  }

  // Collapse unsplit base entries (e.g. "S13") when split entries ("S13 S1", "S13 S2") exist.
  const basesWithSplits = new Set<string>();
  for (const label of byLabel.keys()) {
    const base = splitBaseSeason(label);
    if (base) basesWithSplits.add(base);
  }
  for (const base of basesWithSplits) {
    byLabel.delete(base);
  }

  // Enforce strict seasonId uniqueness so chart keys never collide.
  const byId = new Map<number, PreviousSeasonBadge>();
  for (const badge of byLabel.values()) {
    const existing = byId.get(badge.seasonId);
    if (!existing) {
      byId.set(badge.seasonId, badge);
      continue;
    }
    const curIsSplit = splitBaseSeason(badge.label) !== null;
    const prevIsSplit = splitBaseSeason(existing.label) !== null;
    if (curIsSplit || !prevIsSplit) {
      byId.set(badge.seasonId, {
        ...badge,
        timestamp: badge.timestamp ?? existing.timestamp,
        peak: badge.peak ?? existing.peak,
      });
    } else if (!existing.peak && badge.peak) {
      byId.set(badge.seasonId, {
        ...existing,
        timestamp: existing.timestamp ?? badge.timestamp,
        peak: badge.peak,
      });
    }
  }

  return [...byId.values()].sort((a, b) => seasonSortOrder(a) - seasonSortOrder(b));
}
export const SEASON_WINDOWS: Record<string, { startMs: number; endMs: number }> = {
  S2019: { startMs: Date.UTC(2019, 0, 1), endMs: Date.UTC(2020, 0, 1) },
  S2020: { startMs: Date.UTC(2020, 0, 1), endMs: Date.UTC(2021, 0, 1) },
  S2021: { startMs: Date.UTC(2021, 0, 1), endMs: Date.UTC(2022, 0, 1) },
  S2022: { startMs: Date.UTC(2022, 0, 1), endMs: Date.UTC(2023, 0, 1) },
  S13: { startMs: Date.UTC(2023, 0, 1), endMs: Date.UTC(2024, 0, 10) },
  "S13 S1": { startMs: Date.UTC(2023, 0, 1), endMs: Date.UTC(2023, 6, 19) },
  "S13 S2": { startMs: Date.UTC(2023, 6, 19), endMs: Date.UTC(2024, 0, 10) },
  S14: { startMs: Date.UTC(2024, 0, 10), endMs: Date.UTC(2025, 0, 9) },
  "S14 S1": { startMs: Date.UTC(2024, 0, 10), endMs: Date.UTC(2024, 4, 15) },
  "S14 S2": { startMs: Date.UTC(2024, 4, 15), endMs: Date.UTC(2024, 8, 25) },
  "S14 S3": { startMs: Date.UTC(2024, 8, 25), endMs: Date.UTC(2025, 0, 9) },
  S2025: { startMs: Date.UTC(2025, 0, 1), endMs: Date.UTC(2026, 0, 1) },
  S2026: { startMs: Date.UTC(2026, 0, 1), endMs: Date.UTC(2027, 0, 7) },
};
function seasonCalendarYear(label: string): number | null {
  const norm = normalizeSeasonLabel(label);
  const m = /^S(\d+)(?:\s+S\d+)?$/.exec(norm);
  if (!m) return null;
  const raw = Number(m[1]);
  return raw >= 2000 ? raw : 2010 + raw;
}
/** The first days of January still belong to the season before. */
const yearOfSeason = (ms: number) => new Date(seasonStartMs(ms)).getUTCFullYear();
export function getSeasonWindow(
  label: string,
  isCurrent: boolean,
  previousSeasons: PreviousSeasonBadge[],
  rankedGames: MatchGame[],
): { startMs: number; endMs: number } {
  if (isCurrent) {
    let year: number | null = null;
    for (const ps of previousSeasons) {
      const y = seasonCalendarYear(ps.label);
      if (y !== null) year = year === null ? y + 1 : Math.max(year, y + 1);
    }
    // Previous-season badges can be years old (e.g. last ranked in 2019), so the newest
    // ranked game also bounds the current season's start year.
    const newestGameYear = rankedGames.length
      ? yearOfSeason(Math.max(...rankedGames.map((g) => g.gameCreation)))
      : null;
    if (year === null) {
      year = newestGameYear ?? yearOfSeason(Date.now());
    } else if (newestGameYear !== null && newestGameYear > year) {
      year = newestGameYear;
    }
    return { startMs: Date.UTC(year, 0, 1), endMs: Number.POSITIVE_INFINITY };
  }
  const norm = normalizeSeasonLabel(label);
  const known = SEASON_WINDOWS[norm];
  if (known) return known;
  const year = seasonCalendarYear(norm);
  if (year !== null) {
    return { startMs: Date.UTC(year, 0, 1), endMs: Date.UTC(year + 1, 0, 1) };
  }
  return { startMs: 0, endMs: Number.POSITIVE_INFINITY };
}
export function resolveSeasonBadge(
  selectedSeasonKey: string,
  previousSeasons: PreviousSeasonBadge[],
): PreviousSeasonBadge | undefined {
  const raw = selectedSeasonKey.trim();
  const idStr = raw.startsWith("season-") ? raw.slice("season-".length) : raw;
  const idNum = Number(idStr);
  if (Number.isFinite(idNum) && idStr !== "") {
    const byId = previousSeasons.find((ps) => ps.seasonId === idNum);
    if (byId) return byId;
  }
  const norm = normalizeSeasonLabel(raw);
  return previousSeasons.find((ps) => normalizeSeasonLabel(ps.label) === norm);
}
/**
 * OP.GG's summoner `name` is the legacy Summoner Name only for accounts that existed before
 * Riot IDs (Nov 2023). For newer accounts it is an internal name the player never chose,
 * often the same as their sign-in username, so it is used only when ranked seasons up to
 * 2023 split 1 prove the account is that old.
 */
export function hadAccountBeforeRiotIds(seasons: { seasonId: number }[]): boolean {
  return seasons.some((s) => s.seasonId > 0 && s.seasonId <= 21);
}
export function opggSeasonLabel(seasonId: number): string {
  // From 2025 on a year is one season and OP.GG's ids go up by two: 35 should be 2027 (not seen yet).
  const later = seasonId > 33 && seasonId % 2 === 1 ? `S${2026 + (seasonId - 33) / 2}` : undefined;
  return OPGG_SEASON_LABELS[seasonId] ?? later ?? `S${seasonId}`;
}
export function uggSeasonLabel(season: number): string {
  // From 2025 on U.GG counts by the year (25, 26…).
  return UGG_SEASON_LABELS[season] ?? (season > 26 ? `S${2000 + season}` : `S${season}`);
}
