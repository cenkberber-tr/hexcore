// External Cloudflare-free profile and match-history engine powered by
// OP.GG Public MCP (https://mcp-api.op.gg/mcp) and U.GG GraphQL (https://u.gg/api).
// Provides full profile stats, previous-season badges, average enemy tier,
// paginated matches, and encounter checking both offline and as an online fallback.
import { invoke } from "@tauri-apps/api/core";
import {
  extractEncounter,
  getCachedMatchDetail,
  getSgpPlayerRunes,
  mergePastNameSources,
  normalizePastNameRecords,
  primeMatchDetailCache,
  isLegacyNameTime,
  type EncounterMatch,
  type PastNameCoverage,
  type PastNameRecord,
  type PastNameScanResult,
  type PastNameSource,
} from "./matchAnalytics";
import type { ChampRowStat } from "./playerProfileAnalytics";
import { currentSeasonYear, seasonStartMs } from "./season";
import { findSeenPuuid } from "./seenPlayers";
import type { MatchDetail, MatchGame, RankedQueue } from "./types";

const DIV_ROMAN: Record<number, string> = { 1: "I", 2: "II", 3: "III", 4: "IV" };
const ROMAN_NUM: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };

const PLATFORM_TO_UGG: Record<string, string> = {
  TR: "tr1", TR1: "tr1",
  EUW: "euw1", EUW1: "euw1",
  EUN: "eun1", EUN1: "eun1", EUNE: "eun1",
  NA: "na1", NA1: "na1",
  KR: "kr",
  JP: "jp1", JP1: "jp1",
  BR: "br1", BR1: "br1",
  LA1: "la1", LAN: "la1",
  LA2: "la2", LAS: "la2",
  OC1: "oc1", OCE: "oc1",
  RU: "ru",
  ME: "me1", ME1: "me1",
  SG: "sg2", SG2: "sg2",
  TW: "tw2", TW2: "tw2",
  VN: "vn2", VN2: "vn2",
  PH: "ph2", PH2: "ph2",
  TH: "th2", TH2: "th2",
};

const PLATFORM_TO_OPGG: Record<string, string> = {
  TR: "TR", TR1: "TR",
  EUW: "EUW", EUW1: "EUW",
  EUN: "EUNE", EUN1: "EUNE", EUNE: "EUNE",
  NA: "NA", NA1: "NA",
  KR: "KR",
  JP: "JP", JP1: "JP",
  BR: "BR", BR1: "BR",
  LA1: "LAN", LAN: "LAN",
  LA2: "LAS", LAS: "LAS",
  OC1: "OCE", OCE: "OCE",
  RU: "RU",
  ME: "ME", ME1: "ME",
  SG: "SG", SG2: "SG",
  TW: "TW", TW2: "TW",
  VN: "VN", VN2: "VN",
  PH: "PH", PH2: "PH",
  TH: "TH", TH2: "TH",
};

const PLATFORM_CANONICAL: Record<string, string> = {
  TR: "TR1", TR1: "TR1",
  EUW: "EUW1", EUW1: "EUW1",
  EUNE: "EUN1", EUN1: "EUN1", EUN: "EUN1",
  NA: "NA1", NA1: "NA1",
  KR: "KR",
  JP: "JP1", JP1: "JP1",
  BR: "BR1", BR1: "BR1",
  LAN: "LA1", LA1: "LA1",
  LAS: "LA2", LA2: "LA2",
  OCE: "OC1", OC1: "OC1",
  RU: "RU",
  ME: "ME1", ME1: "ME1",
  SG: "SG2", SG2: "SG2",
  TW: "TW2", TW2: "TW2",
  VN: "VN2", VN2: "VN2",
  PH: "PH2", PH2: "PH2",
  TH: "TH2", TH2: "TH2",
};

export function platformToUggRegion(platformOrRegion: string): string {
  return PLATFORM_TO_UGG[platformOrRegion.trim().toUpperCase()] ?? "tr1";
}

export function platformToOpggRegion(platformOrRegion: string): string {
  return PLATFORM_TO_OPGG[platformOrRegion.trim().toUpperCase()] ?? "TR";
}

export function canonicalPlatform(platformOrRegion: string): string {
  return PLATFORM_CANONICAL[platformOrRegion.trim().toUpperCase()] ?? "TR1";
}

export function externalPuuid(gameName: string, tagLine: string): string {
  return `ext:${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}`;
}

function stableGameId(raw: string | number): number {
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0) return raw;
  const s = String(raw);
  const asNum = Number(s);
  if (Number.isSafeInteger(asNum) && asNum > 0) return asNum;
  // Deterministic 50-bit positive integer hash from opaque match id strings.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return (h1 & 0x3fffff) * 0x10000000 + (h2 & 0x0fffffff) + 1;
}

export interface PreviousSeasonPeak {
  tier: string;
  division: string;
  lp: number;
  timestamp?: number;
}

export interface PreviousSeasonBadge {
  seasonId: number;
  label: string;
  tier: string;
  division: string;
  lp: number;
  timestamp?: number;
  peak?: PreviousSeasonPeak;
}

export interface LpHistoryPoint {
  timestamp: number;
  label?: string;
  tier: string;
  division: string;
  lp: number;
  seasonId?: number;
  seasonLabel?: string;
  /** What the match really did, only where the source tells. A guess draws the line, it is never given as a number: a win under a penalty can bring nothing. */
  deltaLp?: number;
  win?: boolean;
  estimated?: boolean;
  isPeak?: boolean;
  /** Part of the inactivity-decay tail after the last ranked game (not a played match). */
  decay?: boolean;
  /** True when the upstream provider tagged this LP snapshot with an explicit queue type (Solo vs Flex). */
  queueVerified?: boolean;
}

export interface AverageTierInfo {
  tier: string;
  division: string;
  matchCount: number;
}

export interface ExternalProfile {
  source: "opgg" | "ugg" | "combined";
  gameName: string;
  tagLine: string;
  platformId: string;
  region: string;
  puuid: string;
  profileIconId: number;
  summonerLevel: number;
  soloQueue?: RankedQueue;
  flexQueue?: RankedQueue;
  previousSeasons: PreviousSeasonBadge[];
  flexPreviousSeasons?: PreviousSeasonBadge[];
  lpHistory?: LpHistoryPoint[];
  flexLpHistory?: LpHistoryPoint[];
  currentSeasonHigh?: LpHistoryPoint;
  flexSeasonHigh?: LpHistoryPoint;
  previousNames?: string[];
  averageEnemyTier?: AverageTierInfo;
  updatedAt?: string;
  renewableAt?: string;
}

export interface ExternalMatchesPage {
  games: MatchGame[];
  hasMore: boolean;
  nextPage: number;
  totalMatches: number;
  averageEnemyTier?: AverageTierInfo;
  opggNextCursor?: string;
  sources?: ("opgg" | "ugg")[];
}

export interface OpggNode {
  __type: string;
  [key: string]: unknown;
}

function isOpggNode(v: unknown, typeName?: string): v is OpggNode {
  return typeof v === "object" && v !== null && !Array.isArray(v) && (typeName === undefined || (v as OpggNode).__type === typeName);
}

/**
 * Parse OP.GG Public MCP's typed-constructor text payload:
 *   class Foo: bar,baz
 *   Foo("x", [Bar(1)])
 */
export function parseOpggTree(text: string): unknown {
  if (!text || !text.trim()) return null;
  const schema = new Map<string, string[]>();
  const lines = text.split(/\r?\n/);
  const bodyLines: string[] = [];
  for (const line of lines) {
    const m = /^class\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(line.trim());
    if (m) {
      const fields = m[2]!
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean);
      schema.set(m[1]!, fields);
    } else if (line.trim()) {
      bodyLines.push(line);
    }
  }
  const src = bodyLines.join("\n").trim();
  if (!src) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < src.length && /\s/.test(src[pos]!)) pos++;
  };

  const parseString = (): string => {
    pos++; // opening quote
    let out = "";
    while (pos < src.length) {
      const ch = src[pos++]!;
      if (ch === '"') return out;
      if (ch === "\\" && pos < src.length) {
        const esc = src[pos++]!;
        if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else out += esc;
      } else {
        out += ch;
      }
    }
    return out;
  };

  const parseIdentOrLiteral = (): string => {
    const start = pos;
    while (pos < src.length && /[A-Za-z0-9_.-]/.test(src[pos]!)) pos++;
    return src.slice(start, pos);
  };

  const parseValue = (): unknown => {
    skipWs();
    if (pos >= src.length) return undefined;
    const ch = src[pos]!;
    if (ch === '"') return parseString();
    if (ch === "[") {
      pos++;
      const arr: unknown[] = [];
      while (pos < src.length) {
        skipWs();
        if (src[pos] === "]") {
          pos++;
          return arr;
        }
        const v = parseValue();
        arr.push(v);
        skipWs();
        if (src[pos] === ",") pos++;
        else if (src[pos] === "]") {
          pos++;
          return arr;
        } else break;
      }
      return arr;
    }
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      const tok = parseIdentOrLiteral();
      const num = Number(tok);
      return Number.isFinite(num) ? num : tok;
    }
    const ident = parseIdentOrLiteral();
    if (!ident) return undefined;
    skipWs();
    if (src[pos] === "(") {
      pos++;
      const args: unknown[] = [];
      while (pos < src.length) {
        skipWs();
        if (src[pos] === ")") {
          pos++;
          break;
        }
        args.push(parseValue());
        skipWs();
        if (src[pos] === ",") pos++;
        else if (src[pos] === ")") {
          pos++;
          break;
        } else break;
      }
      const fields = schema.get(ident) ?? [];
      const obj: OpggNode = { __type: ident };
      for (let i = 0; i < args.length; i++) {
        const key = fields[i] ?? `_${i}`;
        obj[key] = args[i];
      }
      return obj;
    }
    if (ident === "null") return null;
    if (ident === "true") return true;
    if (ident === "false") return false;
    return ident;
  };

  try {
    const root = parseValue();
    return root === undefined ? null : root;
  } catch {
    return null;
  }
}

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

const CANONICAL_SEASON_BY_LABEL: Record<string, { seasonId: number; order: number }> = {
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

function splitBaseSeason(normLabel: string): string | null {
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

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === "string" && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

function parseOpggLpHistories(rawList: unknown, targetQueue: "solo" | "flex" = "solo"): LpHistoryPoint[] | undefined {
  if (!Array.isArray(rawList) || rawList.length === 0) return undefined;
  const points: LpHistoryPoint[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const rawGt = rec.game_type ?? rec.queue_type ?? rec.type;
    const gt = typeof rawGt === "string" ? rawGt.trim().toUpperCase() : "";
    const isExplicitSolo = gt === "SOLORANKED" || gt === "RANKED_SOLO_5X5" || gt === "SOLO";
    const isExplicitFlex = gt === "FLEXRANKED" || gt === "RANKED_FLEX_SR" || gt === "FLEX";
    let queueVerified = false;
    if (targetQueue === "flex") {
      if (isExplicitFlex) queueVerified = true;
      else if (gt !== "") continue;
    } else {
      if (isExplicitSolo) queueVerified = true;
      else if (gt !== "") continue;
    }
    const ti =
      rec.tier_info && typeof rec.tier_info === "object" && !Array.isArray(rec.tier_info)
        ? (rec.tier_info as Record<string, unknown>)
        : rec;
    const tier = normalizeTierName(ti.tier);
    if (!tier) continue;
    const ts = parseTimestampMs(rec.created_at ?? rec.updated_at ?? rec.timestamp ?? ti.created_at);
    if (ts <= 0) continue;
    const seasonId = typeof rec.season_id === "number" ? rec.season_id : undefined;
    points.push({
      timestamp: ts,
      tier,
      division: normalizeDivision(ti.division, tier),
      lp: typeof ti.lp === "number" ? ti.lp : 0,
      seasonId,
      seasonLabel: seasonId !== undefined ? opggSeasonLabel(seasonId) : undefined,
      estimated: false,
      queueVerified,
    });
  }
  if (!points.length) return undefined;
  points.sort((a, b) => a.timestamp - b.timestamp);
  return points;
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

const SEASON_WINDOWS: Record<string, { startMs: number; endMs: number }> = {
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

function getSeasonWindow(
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

function resolveSeasonBadge(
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

/**
 * OP.GG's summoner `name` is the legacy Summoner Name only for accounts that existed before
 * Riot IDs (Nov 2023). For newer accounts it is an internal name the player never chose,
 * often the same as their sign-in username, so it is used only when ranked seasons up to
 * 2023 split 1 prove the account is that old.
 */
function hadAccountBeforeRiotIds(seasons: { seasonId: number }[]): boolean {
  return seasons.some((s) => s.seasonId > 0 && s.seasonId <= 21);
}

function opggSeasonLabel(seasonId: number): string {
  // From 2025 on a year is one season and OP.GG's ids go up by two: 35 should be 2027 (not seen yet).
  const later = seasonId > 33 && seasonId % 2 === 1 ? `S${2026 + (seasonId - 33) / 2}` : undefined;
  return OPGG_SEASON_LABELS[seasonId] ?? later ?? `S${seasonId}`;
}

function uggSeasonLabel(season: number): string {
  // From 2025 on U.GG counts by the year (25, 26…).
  return UGG_SEASON_LABELS[season] ?? (season > 26 ? `S${2000 + season}` : `S${season}`);
}

function normalizeTierName(tier: unknown): string {
  return typeof tier === "string" ? tier.trim().toUpperCase() : "";
}

function normalizeDivision(div: unknown, tier: string): string {
  if (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier)) return "";
  if (typeof div === "number") return DIV_ROMAN[div] ?? "";
  if (typeof div === "string") {
    const up = div.trim().toUpperCase();
    if (ROMAN_NUM[up]) return up;
    const n = Number(up);
    if (DIV_ROMAN[n]) return DIV_ROMAN[n]!;
  }
  return "";
}

export function extractIconFromUrl(url: unknown): number {
  if (typeof url !== "string") return 29;
  const m = /profileIcon(\d+)/i.exec(url);
  return m ? Number(m[1]) || 29 : 29;
}

export function parseOpggProfile(
  rawText: string,
  fallback: { gameName: string; tagLine: string; platformId: string },
): ExternalProfile | null {
  const tree = parseOpggTree(rawText);
  if (!isOpggNode(tree)) return null;
  const data = isOpggNode(tree.data) ? tree.data : null;
  const summoner = data && isOpggNode(data.summoner) ? data.summoner : isOpggNode(tree, "Summoner") ? tree : null;
  if (!summoner) return null;

  const gameName = typeof summoner.game_name === "string" && summoner.game_name ? summoner.game_name : fallback.gameName;
  const tagLine = typeof summoner.tagline === "string" && summoner.tagline ? summoner.tagline : fallback.tagLine;
  const puuid = typeof summoner.puuid === "string" && summoner.puuid ? summoner.puuid : externalPuuid(gameName, tagLine);
  const profileIconId = extractIconFromUrl(summoner.profile_image_url);
  const summonerLevel = typeof summoner.level === "number" ? summoner.level : 0;

  let soloQueue: RankedQueue | undefined;
  let flexQueue: RankedQueue | undefined;
  if (Array.isArray(summoner.league_stats)) {
    for (const ls of summoner.league_stats) {
      if (!isOpggNode(ls)) continue;
      const gt = String(ls.game_type ?? "").toUpperCase();
      const ti = isOpggNode(ls.tier_info) ? ls.tier_info : null;
      const mr = isOpggNode(ls.match_record) ? ls.match_record : null;
      const tier = normalizeTierName(ti?.tier);
      const rawWin = typeof ls.win === "number" ? ls.win : 0;
      const rawLose = typeof ls.lose === "number" ? ls.lose : 0;
      const mrWin = mr && typeof mr.win === "number" ? mr.win : 0;
      const mrLose = mr && typeof mr.lose === "number" ? mr.lose : 0;
      const q: RankedQueue = {
        queueType: gt === "FLEXRANKED" ? "RANKED_FLEX_SR" : gt === "SOLORANKED" ? "RANKED_SOLO_5x5" : gt,
        tier,
        division: tier ? normalizeDivision(ti?.division, tier) : "",
        leaguePoints: typeof ti?.lp === "number" ? ti.lp : 0,
        wins: rawWin > 0 ? rawWin : mrWin,
        losses: rawLose > 0 ? rawLose : mrLose,
        isProvisional: false,
      };
      if (gt === "SOLORANKED") soloQueue = q;
      else if (gt === "FLEXRANKED") flexQueue = q;
    }
  }

  const seasonList: PreviousSeasonBadge[] = [];
  const flexSeasonList: PreviousSeasonBadge[] = [];
  const extractSeasonBadge = (seasonId: number, entry: OpggNode): PreviousSeasonBadge | null => {
    if (!isOpggNode(entry.rank_info)) return null;
    const ri = entry.rank_info;
    const tier = normalizeTierName(ri.tier);
    if (!tier) return null;
    const ts = parseTimestampMs(ri.created_at);
    let peak: PreviousSeasonPeak | undefined;
    if (isOpggNode(entry.high_rank_info)) {
      const hi = entry.high_rank_info;
      const hiTier = normalizeTierName(hi.tier);
      if (hiTier) {
        const hiTs = parseTimestampMs(hi.created_at);
        peak = {
          tier: hiTier,
          division: normalizeDivision(hi.division, hiTier),
          lp: typeof hi.lp === "number" ? hi.lp : 0,
          timestamp: hiTs > 0 ? hiTs : undefined,
        };
      }
    }
    return {
      seasonId,
      label: opggSeasonLabel(seasonId),
      tier,
      division: normalizeDivision(ri.division, tier),
      lp: typeof ri.lp === "number" ? ri.lp : 0,
      timestamp: ts > 0 ? ts : undefined,
      ...(peak ? { peak } : {}),
    };
  };
  if (Array.isArray(summoner.previous_season_tiers)) {
    for (const pst of summoner.previous_season_tiers) {
      if (!isOpggNode(pst) || typeof pst.season_id !== "number") continue;
      const entries = Array.isArray(pst.rank_entries) ? pst.rank_entries : [];
      const solo = entries.find((e) => isOpggNode(e) && String(e.game_type ?? "").toUpperCase() === "SOLORANKED");
      const untyped = entries.find((e) => isOpggNode(e) && !e.game_type && isOpggNode(e.rank_info));
      const soloEntry = solo ?? untyped;
      if (isOpggNode(soloEntry)) {
        const b = extractSeasonBadge(pst.season_id, soloEntry);
        if (b) seasonList.push(b);
      }
      const flexEntry = entries.find((e) => isOpggNode(e) && String(e.game_type ?? "").toUpperCase() === "FLEXRANKED");
      if (isOpggNode(flexEntry)) {
        const b = extractSeasonBadge(pst.season_id, flexEntry);
        if (b) flexSeasonList.push(b);
      }
    }
  }
  if (Array.isArray(summoner.previous_seasons)) {
    const seenIds = new Set(seasonList.map((s) => s.seasonId));
    for (const ps of summoner.previous_seasons) {
      if (!isOpggNode(ps) || typeof ps.season_id !== "number") continue;
      const ti = isOpggNode(ps.tier_info) ? ps.tier_info : null;
      const tier = normalizeTierName(ti?.tier);
      if (!tier || seenIds.has(ps.season_id)) continue;
      seenIds.add(ps.season_id);
      seasonList.push({
        seasonId: ps.season_id,
        label: opggSeasonLabel(ps.season_id),
        tier,
        division: normalizeDivision(ti?.division, tier),
        lp: typeof ti?.lp === "number" ? ti.lp : 0,
      });
    }
  }

  let currentSeasonHigh: LpHistoryPoint | undefined;
  let flexSeasonHigh: LpHistoryPoint | undefined;
  if (isOpggNode(summoner.current_season_high_tiers) && Array.isArray(summoner.current_season_high_tiers.rank_entries)) {
    for (const entry of summoner.current_season_high_tiers.rank_entries) {
      if (!isOpggNode(entry) || !isOpggNode(entry.high_rank_info)) continue;
      const gt = String(entry.game_type ?? "").toUpperCase();
      const hi = entry.high_rank_info;
      const tier = normalizeTierName(hi.tier);
      if (!tier) continue;
      const pt: LpHistoryPoint = {
        timestamp: parseTimestampMs(hi.created_at),
        tier,
        division: normalizeDivision(hi.division, tier),
        lp: typeof hi.lp === "number" ? hi.lp : 0,
        seasonLabel: "Current",
        isPeak: true,
        estimated: false,
        queueVerified: true,
      };
      if (gt === "SOLORANKED" && !currentSeasonHigh) currentSeasonHigh = pt;
      else if (gt === "FLEXRANKED" && !flexSeasonHigh) flexSeasonHigh = pt;
    }
  }

  const previousNames: string[] = [];
  if (typeof summoner.name === "string" && summoner.name.trim() && hadAccountBeforeRiotIds(seasonList)) {
    const legacy = summoner.name.trim();
    if (legacy.toLowerCase() !== gameName.trim().toLowerCase()) {
      previousNames.push(legacy);
    }
  }

  const previousSeasons = deduplicatePreviousSeasons(seasonList);
  const flexPreviousSeasons = deduplicatePreviousSeasons(flexSeasonList);
  const lpHistory = parseOpggLpHistories(summoner.lp_histories, "solo");
  const flexLpHistory = parseOpggLpHistories(summoner.lp_histories, "flex");
  const platformId = canonicalPlatform(fallback.platformId);

  return {
    source: "opgg",
    gameName,
    tagLine,
    platformId,
    region: platformToOpggRegion(platformId),
    puuid,
    profileIconId,
    summonerLevel,
    soloQueue,
    flexQueue,
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
    ...(lpHistory ? { lpHistory } : {}),
    ...(flexLpHistory ? { flexLpHistory } : {}),
    ...(currentSeasonHigh ? { currentSeasonHigh } : {}),
    ...(flexSeasonHigh ? { flexSeasonHigh } : {}),
    ...(previousNames.length ? { previousNames } : {}),
  };
}

const TIER_SCORE: Record<string, number> = {
  IRON: 0,
  BRONZE: 4,
  SILVER: 8,
  GOLD: 12,
  PLATINUM: 16,
  EMERALD: 20,
  DIAMOND: 24,
  MASTER: 28,
  GRANDMASTER: 31,
  CHALLENGER: 34,
};
const SCORE_TO_TIER: { min: number; tier: string }[] = [
  { min: 34, tier: "CHALLENGER" },
  { min: 31, tier: "GRANDMASTER" },
  { min: 28, tier: "MASTER" },
  { min: 24, tier: "DIAMOND" },
  { min: 20, tier: "EMERALD" },
  { min: 16, tier: "PLATINUM" },
  { min: 12, tier: "GOLD" },
  { min: 8, tier: "SILVER" },
  { min: 4, tier: "BRONZE" },
  { min: 0, tier: "IRON" },
];

export function computeAverageTier(entries: { tier: string; division: string }[]): AverageTierInfo | undefined {
  const scores: number[] = [];
  for (const e of entries) {
    const tier = normalizeTierName(e.tier);
    const base = TIER_SCORE[tier];
    if (base === undefined) continue;
    const divNum = ROMAN_NUM[e.division] ?? (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier) ? 1 : 2);
    const step = ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier) ? 0 : 4 - divNum;
    scores.push(base + step);
  }
  if (!scores.length) return undefined;
  const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  const hit = SCORE_TO_TIER.find((s) => avg >= s.min) ?? { min: 0, tier: "IRON" };
  if (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(hit.tier)) {
    return { tier: hit.tier, division: "", matchCount: scores.length };
  }
  const offset = Math.max(0, Math.min(3, avg - hit.min));
  return {
    tier: hit.tier,
    division: DIV_ROMAN[4 - offset] ?? "IV",
    matchCount: scores.length,
  };
}

function mapOpggQueue(gameMap: string, gameType: string): { queueId: number; gameMode: string; mapId: number } {
  const gm = gameMap.toUpperCase();
  const gt = gameType.toUpperCase();
  if (gm.includes("CHERRY") || gt.includes("ARENA")) return { queueId: 1700, gameMode: "CHERRY", mapId: 30 };
  if (gt.includes("MAYHEM") || gt.includes("KIWI")) return { queueId: 2400, gameMode: "KIWI", mapId: 12 };
  if (gm.includes("ARAM") || gm.includes("HOWLING") || gt === "ARAM") return { queueId: 450, gameMode: "ARAM", mapId: 12 };
  if (gt.includes("URF")) return { queueId: 900, gameMode: "URF", mapId: 11 };
  if (gt === "SOLORANKED" || gt.includes("SOLO")) return { queueId: 420, gameMode: "CLASSIC", mapId: 11 };
  if (gt === "FLEXRANKED" || gt.includes("FLEX")) return { queueId: 440, gameMode: "CLASSIC", mapId: 11 };
  if (gt.includes("SWIFT") || gt.includes("QUICK")) return { queueId: 480, gameMode: "SWIFTPLAY", mapId: 11 };
  if (gt.includes("BLIND")) return { queueId: 430, gameMode: "CLASSIC", mapId: 11 };
  return { queueId: 400, gameMode: "CLASSIC", mapId: 11 };
}

function mapOpggPosition(pos: unknown): string {
  const p = typeof pos === "string" ? pos.trim().toUpperCase() : "";
  if (p === "MID") return "MIDDLE";
  if (p === "ADC" || p === "BOT") return "BOTTOM";
  if (p === "SUPPORT" || p === "SUP") return "UTILITY";
  if (["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].includes(p)) return p;
  return "";
}

export function parseOpggMatches(
  rawText: string,
  focus: { puuid?: string; gameName: string; tagLine: string; platformId: string },
): { items: { game: MatchGame; detail: MatchDetail }[]; averageEnemyTier?: AverageTierInfo } {
  const tree = parseOpggTree(rawText);
  if (!isOpggNode(tree)) return { items: [] };
  const data = isOpggNode(tree.data) ? tree.data : null;
  const list = data && Array.isArray(data.game_history) ? data.game_history : [];
  const items: { game: MatchGame; detail: MatchDetail }[] = [];
  const avgTiers: { tier: string; division: string }[] = [];
  const platformId = canonicalPlatform(focus.platformId);
  const focusName = focus.gameName.trim().toLowerCase();
  const focusTag = focus.tagLine.trim().toLowerCase();

  for (const gh of list) {
    if (!isOpggNode(gh)) continue;
    const rawId = typeof gh.id === "string" || typeof gh.id === "number" ? gh.id : "";
    if (!rawId) continue;
    const createdMs = typeof gh.created_at === "string" ? Date.parse(gh.created_at) : 0;
    if (!Number.isFinite(createdMs) || createdMs <= 0) continue;
    const gameId = stableGameId(rawId);
    const { queueId, gameMode, mapId } = mapOpggQueue(String(gh.game_map ?? ""), String(gh.game_type ?? ""));
    const durationSec = typeof gh.game_length_second === "number" ? gh.game_length_second : 0;

    if (isOpggNode(gh.average_tier_info)) {
      const t = normalizeTierName(gh.average_tier_info.tier);
      if (t) avgTiers.push({ tier: t, division: normalizeDivision(gh.average_tier_info.division, t) });
    }

    const rawParts = Array.isArray(gh.participants) ? gh.participants : [];
    if (!rawParts.length) continue;

    const teamWins = new Map<number, boolean>();
    if (Array.isArray(gh.teams)) {
      for (const tm of gh.teams) {
        if (!isOpggNode(tm) || !isOpggNode(tm.game_stat)) continue;
        const tid = String(tm.key ?? "").toUpperCase() === "RED" ? 200 : 100;
        teamWins.set(tid, !!tm.game_stat.is_win);
      }
    }

    const participants: MatchDetail["participants"] = [];
    const participantIdentities: MatchDetail["participantIdentities"] = [];
    let focusIndex = -1;

    rawParts.forEach((rp, idx) => {
      if (!isOpggNode(rp)) return;
      const pid = idx + 1;
      const sum = isOpggNode(rp.summoner) ? rp.summoner : null;
      const pName = typeof sum?.game_name === "string" ? sum.game_name : "";
      const pTag = typeof sum?.tagline === "string" ? sum.tagline : "";
      const pPuuid = typeof sum?.puuid === "string" && sum.puuid ? sum.puuid : externalPuuid(pName, pTag);
      const teamId = String(rp.team_key ?? "").toUpperCase() === "RED" ? 200 : 100;
      const st = isOpggNode(rp.stats) ? rp.stats : null;
      const rawItems = Array.isArray(rp.items) ? rp.items.map((x) => Number(x) || 0) : [];
      const rune = isOpggNode(rp.rune) ? rp.rune : null;
      const spells = Array.isArray(rp.spells) ? rp.spells.map((x) => Number(x) || 0) : [];
      const win =
        String(st?.result ?? "").toUpperCase() === "WIN"
          ? true
          : String(st?.result ?? "").toUpperCase() === "LOSE"
            ? false
            : (teamWins.get(teamId) ?? false);
      const multi = typeof st?.largest_multi_kill === "number" ? st.largest_multi_kill : 0;

      if (
        focusIndex < 0 &&
        ((focus.puuid && pPuuid === focus.puuid) ||
          (pName.toLowerCase() === focusName && (!focusTag || pTag.toLowerCase() === focusTag)))
      ) {
        focusIndex = participants.length;
      }

      participants.push({
        participantId: pid,
        teamId,
        championId: typeof rp.champion_id === "number" ? rp.champion_id : 0,
        spell1Id: spells[0] ?? 0,
        spell2Id: spells[1] ?? 0,
        stats: {
          win,
          kills: Number(st?.kill) || 0,
          deaths: Number(st?.death) || 0,
          assists: Number(st?.assist) || 0,
          totalMinionsKilled: Number(st?.minion_kill) || 0,
          neutralMinionsKilled: Number(st?.neutral_minion_kill) || 0,
          goldEarned: Number(st?.gold_earned) || 0,
          totalDamageDealtToChampions: Number(st?.total_damage_dealt_to_champions) || 0,
          visionScore: (Number(st?.ward_place) || 0) + (Number(st?.vision_wards_bought_in_game) || 0),
          champLevel: Number(st?.champion_level) || 1,
          item0: rawItems[0] ?? 0,
          item1: rawItems[1] ?? 0,
          item2: rawItems[2] ?? 0,
          item3: rawItems[3] ?? 0,
          item4: rawItems[4] ?? 0,
          item5: rawItems[5] ?? 0,
          item6: rawItems[6] ?? 0,
          perk0: Number(rune?.primary_rune_id) || 0,
          perkPrimaryStyle: Number(rune?.primary_page_id) || 0,
          perkSubStyle: Number(rune?.secondary_page_id) || 0,
          teamId,
          teamPosition: mapOpggPosition(rp.position),
          tripleKills: multi === 3 ? 1 : 0,
          quadraKills: multi === 4 ? 1 : 0,
          pentaKills: multi >= 5 ? 1 : 0,
        },
      });
      participantIdentities.push({
        participantId: pid,
        player: {
          puuid: pPuuid,
          gameName: pName,
          tagLine: pTag,
          profileIcon: extractIconFromUrl(sum?.profile_image_url),
          platformId,
        },
      });
    });

    // Without the player in it, the first row would be somebody else's numbers.
    if (!participants.length || (focusIndex < 0 && participants.length > 1)) continue;
    const mine = participants[focusIndex >= 0 ? focusIndex : 0]!;
    const detail: MatchDetail = {
      gameId,
      gameCreation: createdMs,
      gameDuration: durationSec,
      queueId,
      gameMode,
      platformId,
      participants,
      participantIdentities,
    };
    const game: MatchGame = {
      gameId,
      gameCreation: createdMs,
      gameDuration: durationSec,
      gameMode,
      queueId,
      mapId,
      platformId,
      participants: [
        {
          championId: mine.championId,
          spell1Id: mine.spell1Id ?? 0,
          spell2Id: mine.spell2Id ?? 0,
          stats: mine.stats,
        },
      ],
    };
    items.push({ game, detail });
  }

  return { items, averageEnemyTier: computeAverageTier(avgTiers) };
}

interface UggRankScore {
  queueType?: string;
  tier?: string;
  rank?: string;
  lp?: number;
  wins?: number;
  losses?: number;
}

interface UggProfilePayload {
  profileInit?: {
    playerInfo?: {
      iconId?: number;
      summonerLevel?: number;
      riotUserName?: string;
      riotTagLine?: string;
      regionId?: string;
    };
  };
  getHistoricRanks?: {
    season?: number;
    queueId?: number;
    tier?: string;
    rank?: string;
    lp?: number;
  }[];
  ranksCurrent?: { rankScores?: UggRankScore[] };
}

function mapUggRank(rs: UggRankScore | undefined): RankedQueue | undefined {
  if (!rs) return undefined;
  const tier = normalizeTierName(rs.tier);
  if (!tier) return undefined;
  const qt = String(rs.queueType ?? "").toLowerCase();
  const queueType = qt.includes("flex") ? "RANKED_FLEX_SR" : "RANKED_SOLO_5x5";
  return {
    queueType,
    tier,
    division: normalizeDivision(rs.rank, tier),
    leaguePoints: rs.lp ?? 0,
    wins: rs.wins ?? 0,
    losses: rs.losses ?? 0,
    isProvisional: false,
  };
}

export function normalizeUggProfile(
  raw: unknown,
  fallback: { gameName: string; tagLine: string; platformId: string },
): ExternalProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as UggProfilePayload;
  const info = data.profileInit?.playerInfo;

  const gameName = info?.riotUserName || fallback.gameName;
  const tagLine = info?.riotTagLine || fallback.tagLine;
  const platformId = canonicalPlatform(info?.regionId || fallback.platformId);
  // Only this season's: last season's rank is a badge of its own, never today's rank.
  const scores = data.ranksCurrent?.rankScores ?? [];
  let soloQueue: RankedQueue | undefined;
  let flexQueue: RankedQueue | undefined;
  for (const rs of scores) {
    const mapped = mapUggRank(rs);
    if (!mapped) continue;
    if (mapped.queueType === "RANKED_SOLO_5x5" && !soloQueue) soloQueue = mapped;
    if (mapped.queueType === "RANKED_FLEX_SR" && !flexQueue) flexQueue = mapped;
  }

  const rawSeasons: PreviousSeasonBadge[] = [];
  const rawFlexSeasons: PreviousSeasonBadge[] = [];
  for (const hr of data.getHistoricRanks ?? []) {
    if (!hr?.season) continue;
    const isSolo = !hr.queueId || hr.queueId === 420;
    const isFlex = hr.queueId === 440;
    if (!isSolo && !isFlex) continue;
    const tier = normalizeTierName(hr.tier);
    if (!tier) continue;
    const label = uggSeasonLabel(hr.season);
    const canonical = CANONICAL_SEASON_BY_LABEL[normalizeSeasonLabel(label)];
    const badge: PreviousSeasonBadge = {
      // OP.GG's ids, so a season both know is one: later ones by the same rule as in opggSeasonLabel.
      seasonId: canonical ? canonical.seasonId : hr.season > 26 ? 33 + (hr.season - 26) * 2 : hr.season,
      label,
      tier,
      division: normalizeDivision(hr.rank, tier),
      lp: hr.lp ?? 0,
    };
    if (isFlex) rawFlexSeasons.push(badge);
    else rawSeasons.push(badge);
  }
  const previousSeasons = deduplicatePreviousSeasons(rawSeasons);
  const flexPreviousSeasons = deduplicatePreviousSeasons(rawFlexSeasons);

  // U.GG returns empty placeholder rankScores objects ({ tier: "", ... }) even when a player doesn't exist.
  if (!info && !soloQueue && !flexQueue && previousSeasons.length === 0 && flexPreviousSeasons.length === 0) return null;

  return {
    source: "ugg",
    gameName,
    tagLine,
    platformId,
    region: platformToOpggRegion(platformId),
    puuid: externalPuuid(gameName, tagLine),
    profileIconId: info?.iconId ?? 29,
    summonerLevel: info?.summonerLevel ?? 0,
    soloQueue,
    flexQueue,
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
  };
}

export interface UggMatchSummary {
  matchId: number;
  version?: string;
  matchCreationTime: number;
  matchDuration: number;
  queueType?: string;
  championId: number;
  level?: number;
  role?: number;
  win?: boolean;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  jungleCs?: number;
  gold?: number;
  damage?: number;
  visionScore?: number;
  killParticipation?: number;
  items?: number[];
  summonerSpells?: number[];
  primaryStyle?: number;
  subStyle?: number;
  runes?: number[];
  teamA?: { championId?: number; riotUserName?: string; riotTagLine?: string }[];
  teamB?: { championId?: number; riotUserName?: string; riotTagLine?: string }[];
  /** LP change of this match and the division it promoted the player to (U.GG only). */
  lpInfo?: { lp?: number | null; promotedTo?: { tier?: string; rank?: string } | null } | null;
}

function mapUggQueue(qt: string | undefined): { queueId: number; gameMode: string; mapId: number } {
  const q = (qt ?? "").toLowerCase();
  if (q.includes("mayhem") || q.includes("kiwi")) return { queueId: 2400, gameMode: "KIWI", mapId: 12 };
  if (q.includes("arena") || q.includes("cherry")) return { queueId: 1700, gameMode: "CHERRY", mapId: 30 };
  if (q.includes("aram")) return { queueId: 450, gameMode: "ARAM", mapId: 12 };
  if (q.includes("urf")) return { queueId: 900, gameMode: "URF", mapId: 11 };
  if (q.includes("solo")) return { queueId: 420, gameMode: "CLASSIC", mapId: 11 };
  if (q.includes("flex")) return { queueId: 440, gameMode: "CLASSIC", mapId: 11 };
  if (q.includes("swift") || q.includes("quick")) return { queueId: 480, gameMode: "SWIFTPLAY", mapId: 11 };
  if (q.includes("blind")) return { queueId: 430, gameMode: "CLASSIC", mapId: 11 };
  return { queueId: 400, gameMode: "CLASSIC", mapId: 11 };
}

const UGG_ROLE_MAP: Record<number, string> = {
  1: "JUNGLE",
  2: "UTILITY",
  3: "BOTTOM",
  4: "TOP",
  5: "MIDDLE",
};

interface UggMatchMeta {
  gameId: number;
  uggMatchId?: number;
  regionId: string;
  version: string;
  queueId: number;
  gameMode: string;
  gameCreation: number;
  gameDuration: number;
  platformId: string;
  focusGameName: string;
  focusTagLine: string;
  focusPuuid: string;
  focusWin: boolean;
}

export interface PlayerBuildDeepDive {
  riotId: string;
  championId: number;
  primaryStyle: number;
  subStyle: number;
  runes: number[];
  statShards: number[];
  skillPath: number[];
  itemPath: { itemId: number; timestamp: number; type: string }[];
  augments?: number[];
}

const uggMatchMeta = new Map<number, UggMatchMeta>();
const uggDetailInFlight = new Map<number, Promise<MatchDetail | null>>();
const playerBuildCache = new Map<string, PlayerBuildDeepDive>();
const playerBuildInFlight = new Map<string, Promise<PlayerBuildDeepDive | null>>();
const uggSeedCooldown = new Map<string, number>();
const uggSeedInFlight = new Map<string, Promise<void>>();
const UGG_SEED_COOLDOWN_MS = 300_000;

function toUggVersion(gameVersion?: string): string {
  if (!gameVersion) return "";
  const m = /^(\d+)[._](\d+)/.exec(gameVersion.trim());
  return m ? `${m[1]}_${m[2]}` : "";
}

/**
 * Register region + patch version metadata for an SGP/LCU match so `ugg_match_detail`
 * can be queried without first loading U.GG match pages. Never overwrites existing U.GG
 * metadata that already has an exact `uggMatchId`.
 */
export function registerExternalMatchMeta(
  gameId: number,
  platformId: string,
  gameVersion?: string,
  focusGameName?: string,
  focusTagLine?: string,
): void {
  if (!gameId || !platformId) return;
  const existing = uggMatchMeta.get(gameId);
  if (existing?.uggMatchId) return;
  const version = toUggVersion(gameVersion) || existing?.version || "";
  if (!version) return;
  const canonical = canonicalPlatform(platformId);
  uggMatchMeta.set(gameId, {
    gameId,
    regionId: platformToUggRegion(canonical),
    version,
    queueId: existing?.queueId ?? 0,
    gameMode: existing?.gameMode ?? "",
    gameCreation: existing?.gameCreation ?? 0,
    gameDuration: existing?.gameDuration ?? 0,
    platformId: canonical,
    focusGameName: focusGameName || existing?.focusGameName || "",
    focusTagLine: focusTagLine || existing?.focusTagLine || "",
    focusPuuid: existing?.focusPuuid ?? "",
    focusWin: existing?.focusWin ?? false,
  });
}

function upsertUggMetaFromSummary(
  summary: UggMatchSummary,
  focus: { puuid: string; gameName: string; tagLine: string; platformId: string },
): void {
  if (!summary?.matchId || !summary.version) return;
  const { queueId, gameMode } = mapUggQueue(summary.queueType);
  const platformId = canonicalPlatform(focus.platformId);
  uggMatchMeta.set(summary.matchId, {
    gameId: summary.matchId,
    uggMatchId: summary.matchId,
    regionId: platformToUggRegion(platformId),
    version: summary.version,
    queueId,
    gameMode,
    gameCreation: summary.matchCreationTime,
    gameDuration: summary.matchDuration,
    platformId,
    focusGameName: focus.gameName,
    focusTagLine: focus.tagLine,
    focusPuuid: focus.puuid,
    focusWin: !!summary.win,
  });
}

/**
 * Fetch U.GG match summaries page 1 on demand (5-minute cooldown per player) to populate
 * exact U.GG `version` + `uggMatchId` metadata for client-sourced matches.
 */
export async function seedUggMatchMetaForPlayer(
  gameName: string,
  tagLine: string,
  platformId: string,
): Promise<void> {
  const gName = gameName.trim();
  const tLine = tagLine.trim();
  if (!gName || !tLine || !platformId) return;
  const canonical = canonicalPlatform(platformId);
  const key = `${canonical}:${gName.toLowerCase()}#${tLine.toLowerCase()}`;
  const last = uggSeedCooldown.get(key);
  if (last !== undefined && Date.now() - last < UGG_SEED_COOLDOWN_MS) return;

  const inflight = uggSeedInFlight.get(key);
  if (inflight) return inflight;

  const task = invoke<UggMatchesResponse>("ugg_matches", {
    regionId: platformToUggRegion(canonical),
    gameName: gName,
    tagLine: tLine,
    page: 1,
  })
    .then((res) => {
      uggSeedCooldown.set(key, Date.now());
      const focus = { puuid: externalPuuid(gName, tLine), gameName: gName, tagLine: tLine, platformId: canonical };
      for (const m of res?.matchSummaries ?? []) {
        upsertUggMetaFromSummary(m, focus);
      }
    })
    .catch(() => {
      /* best-effort U.GG seeding */
    })
    .finally(() => {
      uggSeedInFlight.delete(key);
    });
  uggSeedInFlight.set(key, task);
  return task;
}

export function hasUggMatchMeta(gameId: number): boolean {
  const m = uggMatchMeta.get(gameId);
  return !!(m && m.version);
}

/** True when a MatchDetail holds per-player stats for >=2 players (not a summary stub). */
export function hasFullDetailStats(detail: MatchDetail | null): boolean {
  if (!detail) return false;
  let populated = 0;
  for (const p of detail.participants) {
    const s = p.stats;
    if (s.kills + s.deaths + s.assists + s.goldEarned + s.totalDamageDealtToChampions > 0 || s.champLevel > 0) {
      populated++;
      if (populated >= 2) return true;
    }
  }
  return false;
}

interface UggPostGameRow {
  riotUserName?: string;
  riotTagLine?: string;
  championId?: number;
  teamId?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  jungleCs?: number;
  gold?: number;
  damage?: number;
  visionScore?: number;
  level?: number;
  items?: number[];
  summonerSpells?: number[];
  keystone?: number;
  subStyle?: number;
  role?: number;
}

interface UggItemPathRow {
  itemId?: number;
  timestamp?: number;
  type?: string;
}

interface UggFullMatchPayload {
  winningTeam?: number;
  historicalData?: {
    primaryStyle?: number;
    subStyle?: number;
    runes?: number[];
    statShards?: number[];
    skillPath?: number[];
    itemPath?: UggItemPathRow[];
    postGameData?: UggPostGameRow[];
  };
}

export function normalizeUggMatchDetail(
  raw: unknown,
  meta: Omit<UggMatchMeta, "regionId" | "version" | "focusWin"> & { focusWin?: boolean },
): MatchDetail | null {
  if (!raw || typeof raw !== "object") return null;
  const payload = raw as UggFullMatchPayload;
  const rows = payload.historicalData?.postGameData;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const fName = meta.focusGameName.trim().toLowerCase();
  const fTag = meta.focusTagLine.trim().toLowerCase();
  const matchesFocus = (r: UggPostGameRow) =>
    (r.riotUserName ?? "").trim().toLowerCase() === fName &&
    (!fTag || (r.riotTagLine ?? "").trim().toLowerCase() === fTag);

  let winningTeam = payload.winningTeam === 100 || payload.winningTeam === 200 ? payload.winningTeam : 0;
  if (!winningTeam && meta.focusWin !== undefined) {
    const focusRow = rows.find(matchesFocus);
    const focusTid = focusRow?.teamId === 200 ? 200 : focusRow?.teamId === 100 ? 100 : 0;
    if (focusTid) winningTeam = meta.focusWin ? focusTid : focusTid === 100 ? 200 : 100;
  }

  const participants: MatchDetail["participants"] = [];
  const participantIdentities: MatchDetail["participantIdentities"] = [];

  rows.forEach((r, idx) => {
    const pid = idx + 1;
    const teamId = r.teamId === 200 ? 200 : 100;
    const items = r.items ?? [];
    const spells = r.summonerSpells ?? [];
    const isFocus = matchesFocus(r);
    const pName = r.riotUserName || "";
    const pTag = r.riotTagLine || "";

    participants.push({
      participantId: pid,
      teamId,
      championId: r.championId ?? 0,
      spell1Id: spells[0] ?? 0,
      spell2Id: spells[1] ?? 0,
      stats: {
        win: winningTeam ? teamId === winningTeam : false,
        kills: r.kills ?? 0,
        deaths: r.deaths ?? 0,
        assists: r.assists ?? 0,
        totalMinionsKilled: r.cs ?? 0,
        neutralMinionsKilled: r.jungleCs ?? 0,
        goldEarned: r.gold ?? 0,
        totalDamageDealtToChampions: r.damage ?? 0,
        visionScore: r.visionScore ?? 0,
        champLevel: r.level ?? 1,
        item0: items[0] ?? 0,
        item1: items[1] ?? 0,
        item2: items[2] ?? 0,
        item3: items[3] ?? 0,
        item4: items[4] ?? 0,
        item5: items[5] ?? 0,
        item6: items[6] ?? 0,
        perk0: r.keystone ?? 0,
        perkSubStyle: r.subStyle ?? 0,
        teamId,
        teamPosition: UGG_ROLE_MAP[r.role ?? 0] ?? "",
      },
    });
    participantIdentities.push({
      participantId: pid,
      player: {
        puuid: isFocus ? meta.focusPuuid : externalPuuid(pName, pTag),
        gameName: pName,
        tagLine: pTag,
        profileIcon: 0,
        platformId: meta.platformId,
      },
    });
  });

  return {
    gameId: meta.gameId,
    gameCreation: meta.gameCreation,
    gameDuration: meta.gameDuration,
    queueId: meta.queueId,
    gameMode: meta.gameMode,
    platformId: meta.platformId,
    participants,
    participantIdentities,
  };
}

export function normalizeUggBuildDeepDive(
  raw: unknown,
  who: { gameName: string; tagLine: string; championId?: number },
): PlayerBuildDeepDive | null {
  if (!raw || typeof raw !== "object") return null;
  const hd = (raw as UggFullMatchPayload).historicalData;
  if (!hd || typeof hd !== "object") return null;
  const primaryStyle = typeof hd.primaryStyle === "number" ? hd.primaryStyle : 0;
  const subStyle = typeof hd.subStyle === "number" ? hd.subStyle : 0;
  const runes = Array.isArray(hd.runes) ? hd.runes.filter((n): n is number => typeof n === "number" && n > 0) : [];
  const statShards = Array.isArray(hd.statShards)
    ? hd.statShards.filter((n): n is number => typeof n === "number" && n > 0)
    : [];
  const skillPath = Array.isArray(hd.skillPath)
    ? hd.skillPath.filter((n): n is number => typeof n === "number" && n >= 1 && n <= 4)
    : [];
  const itemPath = Array.isArray(hd.itemPath)
    ? hd.itemPath
        .filter((x): x is { itemId: number; timestamp: number; type: string } =>
          !!x && typeof x.itemId === "number" && x.itemId > 0 && typeof x.timestamp === "number",
        )
        .map((x) => ({ itemId: x.itemId, timestamp: x.timestamp, type: String(x.type ?? "") }))
    : [];

  if (!primaryStyle && !runes.length && !skillPath.length && !itemPath.length) return null;

  const pName = who.gameName.trim().toLowerCase();
  const pTag = who.tagLine.trim().toLowerCase();
  const matchedRow = (hd.postGameData ?? []).find(
    (r) =>
      (r.riotUserName ?? "").trim().toLowerCase() === pName &&
      (!pTag || (r.riotTagLine ?? "").trim().toLowerCase() === pTag),
  );
  return {
    riotId: `${who.gameName}#${who.tagLine}`,
    championId: matchedRow?.championId ?? who.championId ?? 0,
    primaryStyle,
    subStyle,
    runes,
    statShards,
    skillPath,
    itemPath,
  };
}

export async function fetchPlayerMatchBuild(
  gameId: number,
  playerGameName: string,
  playerTagLine: string,
  championId?: number,
  opts?: { platformId?: string; participantId?: number; puuid?: string },
): Promise<PlayerBuildDeepDive | null> {
  const gName = playerGameName.trim();
  const tLine = playerTagLine.trim();
  const hasRiotId = !!(gName && tLine);
  if (!hasRiotId && opts?.participantId === undefined && !opts?.puuid) return null;

  const key = hasRiotId
    ? `${gameId}:${gName.toLowerCase()}#${tLine.toLowerCase()}`
    : `${gameId}:pid:${opts?.participantId ?? opts?.puuid}`;
  const cached = playerBuildCache.get(key);
  if (cached) return cached;
  const inflight = playerBuildInFlight.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<PlayerBuildDeepDive | null> => {
    let meta = uggMatchMeta.get(gameId);
    if ((!meta || !meta.version) && opts?.platformId && hasRiotId) {
      await seedUggMatchMetaForPlayer(gName, tLine, opts.platformId);
      meta = uggMatchMeta.get(gameId);
      if (!meta && opts.platformId) {
        registerExternalMatchMeta(gameId, opts.platformId, undefined, gName, tLine);
        meta = uggMatchMeta.get(gameId);
      }
    }

    let dive: PlayerBuildDeepDive | null = null;
    if (meta && meta.version && hasRiotId) {
      try {
        const raw = await invoke<unknown>("ugg_match_detail", {
          regionId: meta.regionId,
          matchId: String(meta.uggMatchId ?? gameId),
          gameName: gName,
          tagLine: tLine,
          version: meta.version,
        });
        if (raw && !hasFullDetailStats(getCachedMatchDetail(gameId) ?? null)) {
          const detail = normalizeUggMatchDetail(raw, meta);
          if (detail) primeMatchDetailCache(detail);
        }
        dive = normalizeUggBuildDeepDive(raw, { gameName: gName, tagLine: tLine, championId });
      } catch {
        dive = null;
      }
    }

    const sgpRunes = getSgpPlayerRunes(gameId, opts?.participantId, opts?.puuid);
    const cachedDetail = getCachedMatchDetail(gameId);
    const cachedPart = cachedDetail
      ? (opts?.participantId !== undefined
          ? cachedDetail.participants.find((p) => p.participantId === opts.participantId)
          : undefined) ??
        (championId ? cachedDetail.participants.find((p) => p.championId === championId) : undefined)
      : undefined;
    const augments =
      sgpRunes?.augments?.length
        ? sgpRunes.augments
        : cachedPart?.stats.augments?.length
          ? cachedPart.stats.augments
          : undefined;

    if (dive) {
      if (sgpRunes || augments) {
        dive = {
          ...dive,
          primaryStyle: dive.primaryStyle || sgpRunes?.primaryStyle || 0,
          subStyle: dive.subStyle || sgpRunes?.subStyle || 0,
          runes: dive.runes.length ? dive.runes : (sgpRunes?.runes ?? []),
          statShards: dive.statShards.length ? dive.statShards : (sgpRunes?.statShards ?? []),
          ...(augments ? { augments } : {}),
        };
      }
      playerBuildCache.set(key, dive);
      return dive;
    }

    if (sgpRunes || augments) {
      const fallbackDive: PlayerBuildDeepDive = {
        riotId: hasRiotId ? `${gName}#${tLine}` : String(opts?.participantId ?? opts?.puuid ?? ""),
        championId: sgpRunes?.championId || cachedPart?.championId || championId || 0,
        primaryStyle: sgpRunes?.primaryStyle ?? 0,
        subStyle: sgpRunes?.subStyle ?? 0,
        runes: sgpRunes?.runes ?? [],
        statShards: sgpRunes?.statShards ?? [],
        skillPath: [],
        itemPath: [],
        ...(augments ? { augments } : {}),
      };
      playerBuildCache.set(key, fallbackDive);
      return fallbackDive;
    }

    return null;
  })().finally(() => {
    playerBuildInFlight.delete(key);
  });

  playerBuildInFlight.set(key, task);
  return task;
}

export async function fetchUggMatchDetail(gameId: number): Promise<MatchDetail | null> {
  const existing = uggDetailInFlight.get(gameId);
  if (existing) return existing;
  const meta = uggMatchMeta.get(gameId);
  if (!meta || !meta.version) return null;

  const task = invoke<unknown>("ugg_match_detail", {
    regionId: meta.regionId,
    matchId: String(meta.uggMatchId ?? gameId),
    gameName: meta.focusGameName,
    tagLine: meta.focusTagLine,
    version: meta.version,
  })
    .then((raw) => {
      const detail = normalizeUggMatchDetail(raw, meta);
      if (detail) primeMatchDetailCache(detail);
      return detail;
    })
    .catch(() => null)
    .finally(() => {
      uggDetailInFlight.delete(gameId);
    });
  uggDetailInFlight.set(gameId, task);
  return task;
}

export function normalizeUggMatch(
  summary: UggMatchSummary,
  focus: { puuid: string; gameName: string; tagLine: string; platformId: string },
): { game: MatchGame; detail: MatchDetail } | null {
  if (!summary?.matchId || !summary.championId) return null;
  const { queueId, gameMode, mapId } = mapUggQueue(summary.queueType);
  const platformId = canonicalPlatform(focus.platformId);
  upsertUggMetaFromSummary(summary, focus);
  const teamA = summary.teamA ?? [];
  const teamB = summary.teamB ?? [];
  const fName = focus.gameName.trim().toLowerCase();
  const fTag = focus.tagLine.trim().toLowerCase();
  const matchesFocus = (p: { championId?: number; riotUserName?: string; riotTagLine?: string }) =>
    (p.riotUserName ?? "").trim().toLowerCase() === fName &&
    (!fTag || (p.riotTagLine ?? "").trim().toLowerCase() === fTag);

  const inA = teamA.some(matchesFocus);
  const inB = teamB.some(matchesFocus);
  const focusTeamId = inB ? 200 : inA ? 100 : teamA.some((p) => p.championId === summary.championId) ? 100 : 200;
  // The focus row: the one with the player's name, else the one on their champion. Modes where
  // several players share a champion (One for All, URF) make the champion ambiguous: that row
  // still carries the stats, but not the player's PUUID, so a teammate's name is never taken
  // for one of the player's own names.
  const focusRoster = focusTeamId === 200 ? teamB : teamA;
  const champRows = focusRoster.filter((p) => p.championId === summary.championId);
  const focusRow = focusRoster.find(matchesFocus) ?? champRows[0];
  const focusIdentified = !!focusRow && (matchesFocus(focusRow) || champRows.length === 1);
  const teamPosition = UGG_ROLE_MAP[summary.role ?? 0] ?? "";
  const items = summary.items ?? [];
  const spells = summary.summonerSpells ?? [];
  const focusStats: MatchGame["participants"][number]["stats"] = {
    win: !!summary.win,
    kills: summary.kills ?? 0,
    deaths: summary.deaths ?? 0,
    assists: summary.assists ?? 0,
    totalMinionsKilled: summary.cs ?? 0,
    neutralMinionsKilled: summary.jungleCs ?? 0,
    goldEarned: summary.gold ?? 0,
    totalDamageDealtToChampions: summary.damage ?? 0,
    visionScore: summary.visionScore ?? 0,
    champLevel: summary.level ?? 1,
    item0: items[0] ?? 0,
    item1: items[1] ?? 0,
    item2: items[2] ?? 0,
    item3: items[3] ?? 0,
    item4: items[4] ?? 0,
    item5: items[5] ?? 0,
    item6: items[6] ?? 0,
    perk0: summary.runes?.[0] ?? 0,
    perkPrimaryStyle: summary.primaryStyle ?? 0,
    perkSubStyle: summary.subStyle ?? 0,
    teamId: focusTeamId,
    teamPosition,
    killParticipation: typeof summary.killParticipation === "number" ? summary.killParticipation : undefined,
  };

  const participants: MatchDetail["participants"] = [];
  const participantIdentities: MatchDetail["participantIdentities"] = [];
  let pid = 1;
  for (const [teamId, roster] of [
    [100, teamA],
    [200, teamB],
  ] as const) {
    for (const rp of roster) {
      const isFocus = rp === focusRow;
      const teamWin = teamId === focusTeamId ? !!summary.win : !summary.win;
      const pName = rp.riotUserName || "";
      const pTag = rp.riotTagLine || "";
      participants.push({
        participantId: pid,
        teamId,
        championId: rp.championId ?? 0,
        spell1Id: isFocus ? (spells[0] ?? 0) : 0,
        spell2Id: isFocus ? (spells[1] ?? 0) : 0,
        stats: isFocus
          ? focusStats
          : {
              win: teamWin,
              kills: 0,
              deaths: 0,
              assists: 0,
              totalMinionsKilled: 0,
              neutralMinionsKilled: 0,
              goldEarned: 0,
              totalDamageDealtToChampions: 0,
              visionScore: 0,
              champLevel: 0,
              teamId,
            },
      });
      participantIdentities.push({
        participantId: pid,
        player: {
          puuid: isFocus && focusIdentified ? focus.puuid : externalPuuid(pName, pTag),
          gameName: pName,
          tagLine: pTag,
          profileIcon: 0,
          platformId,
        },
      });
      pid++;
    }
  }

  const detail: MatchDetail = {
    gameId: summary.matchId,
    gameCreation: summary.matchCreationTime,
    gameDuration: summary.matchDuration,
    queueId,
    gameMode,
    platformId,
    participants,
    participantIdentities,
  };
  const game: MatchGame = {
    gameId: summary.matchId,
    gameCreation: summary.matchCreationTime,
    gameDuration: summary.matchDuration,
    gameMode,
    queueId,
    mapId,
    platformId,
    ...(summary.version ? { gameVersion: summary.version } : {}),
    participants: [
      {
        championId: summary.championId,
        spell1Id: spells[0] ?? 0,
        spell2Id: spells[1] ?? 0,
        stats: focusStats,
      },
    ],
  };
  return { game, detail };
}

/**
 * Merge OP.GG full-scoreboard matches with U.GG paginated matches, keeping OP.GG's
 * richer 10-player stats when both providers report the same game (OP.GG uses opaque
 * hashed game IDs, so matching pairs by champion + timestamp + duration).
 */
/** True when an OP.GG item (whose created_at is match end time) and a U.GG item refer to the same match. */
export function sameExternalMatch(
  a: { gameId: number; championId?: number; gameCreation: number; gameDuration: number; queueId?: number },
  b: { gameId: number; championId?: number; gameCreation: number; gameDuration: number; queueId?: number },
): boolean {
  if (a.gameId === b.gameId) return true;
  if (a.queueId && b.queueId && a.queueId !== b.queueId) return false;
  if (a.championId !== undefined && b.championId !== undefined && a.championId !== b.championId) return false;
  if (Math.abs(a.gameDuration - b.gameDuration) > 15) return false;
  const durMs = Math.max(a.gameDuration, b.gameDuration) * 1000;
  return (
    Math.abs(a.gameCreation - b.gameCreation) <= 180_000 ||
    Math.abs(a.gameCreation - durMs - b.gameCreation) <= 180_000 ||
    Math.abs(a.gameCreation + durMs - b.gameCreation) <= 180_000
  );
}

/**
 * Merge OP.GG full-scoreboard matches with U.GG paginated matches, keeping OP.GG's
 * richer 10-player stats when both providers report the same game (OP.GG uses opaque
 * hashed game IDs and end-of-game timestamps, so match by champion + duration + start/end window).
 */
export function mergeExternalGames(
  opggItems: { game: MatchGame; detail: MatchDetail }[],
  uggItems: { game: MatchGame; detail: MatchDetail }[],
): MatchGame[] {
  const merged = [...opggItems];
  for (const ug of uggItems) {
    const matchIdx = merged.findIndex((og) =>
      sameExternalMatch(
        {
          gameId: og.game.gameId,
          championId: og.game.participants[0]?.championId,
          gameCreation: og.game.gameCreation,
          gameDuration: og.game.gameDuration,
        },
        {
          gameId: ug.game.gameId,
          championId: ug.game.participants[0]?.championId,
          gameCreation: ug.game.gameCreation,
          gameDuration: ug.game.gameDuration,
        },
      ),
    );
    if (matchIdx >= 0) {
      const matchedOp = merged[matchIdx]!;
      // Prefer U.GG's 10-player roster & real Riot gameId when OP.GG returned only a 1-player stub.
      if (matchedOp.detail.participants.length < 2 && ug.detail.participants.length >= 2) {
        merged[matchIdx] = ug;
      } else {
        // Carry over U.GG's matchId & version so OP.GG-sourced games can still open Build & Runes deep dives.
        const ugMeta = uggMatchMeta.get(ug.game.gameId);
        if (ugMeta && !uggMatchMeta.has(matchedOp.game.gameId)) {
          uggMatchMeta.set(matchedOp.game.gameId, {
            ...ugMeta,
            gameId: matchedOp.game.gameId,
            uggMatchId: ugMeta.uggMatchId ?? ug.game.gameId,
          });
        }
      }
    } else {
      merged.push(ug);
    }
  }
  merged.sort((a, b) => b.game.gameCreation - a.game.gameCreation);
  for (const item of merged) {
    primeMatchDetailCache(item.detail);
  }
  return merged.map((x) => x.game);
}

interface OpggV3ProfileJson {
  puuid?: string;
  game_name?: string;
  tagline?: string;
  name?: string | null;
  profile_image_url?: string;
  level?: number;
  updated_at?: string;
  renewable_at?: string;
  previous_seasons?: {
    season_id?: number;
    tier_info?: { tier?: string; division?: number | string; lp?: number } | null;
  }[];
  league_stats?: {
    game_type?: string;
    tier_info?: { tier?: string; division?: number | string; lp?: number } | null;
    win?: number | null;
    lose?: number | null;
    match_record?: { play?: number | null; win?: number | null; lose?: number | null } | null;
  }[];
}

/** Riot IDs alike but for their case and spaces ("I" and "ı" count as one letter). */
const sameName = (a: string, b: string) => {
  const plain = (x: string) => x.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
  return plain(a) === plain(b);
};

/** OP.GG's profile of a Riot ID; null when its search only knows others with a similar name. */
export async function opggPlayer(region: string, gameName: string, tagLine: string): Promise<OpggV3ProfileJson | null> {
  const raw = await invoke<OpggV3ProfileJson | null>("opgg_v3_profile", { region, gameName, tagLine });
  if (raw?.game_name && !(sameName(raw.game_name, gameName) && sameName(raw.tagline ?? "", tagLine))) return null;
  return raw;
}

export function normalizeOpggV3Profile(
  raw: unknown,
  fallback: { gameName: string; tagLine: string; platformId: string },
): ExternalProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as OpggV3ProfileJson;
  const gameName = s.game_name || fallback.gameName;
  const tagLine = s.tagline || fallback.tagLine;
  const platformId = canonicalPlatform(fallback.platformId);
  const puuid = s.puuid || externalPuuid(gameName, tagLine);

  let soloQueue: RankedQueue | undefined;
  let flexQueue: RankedQueue | undefined;
  for (const ls of s.league_stats ?? []) {
    const gt = String(ls?.game_type ?? "").toUpperCase();
    const ti = ls?.tier_info;
    const tier = normalizeTierName(ti?.tier);
    const rawWin = typeof ls?.win === "number" ? ls.win : 0;
    const rawLose = typeof ls?.lose === "number" ? ls.lose : 0;
    const mrWin = typeof ls?.match_record?.win === "number" ? ls.match_record.win : 0;
    const mrLose = typeof ls?.match_record?.lose === "number" ? ls.match_record.lose : 0;
    const q: RankedQueue = {
      queueType: gt === "FLEXRANKED" ? "RANKED_FLEX_SR" : gt === "SOLORANKED" ? "RANKED_SOLO_5x5" : gt,
      tier,
      division: tier ? normalizeDivision(ti?.division, tier) : "",
      leaguePoints: typeof ti?.lp === "number" ? ti.lp : 0,
      wins: rawWin > 0 ? rawWin : mrWin,
      losses: rawLose > 0 ? rawLose : mrLose,
      isProvisional: false,
    };
    if (gt === "SOLORANKED") soloQueue = q;
    else if (gt === "FLEXRANKED") flexQueue = q;
  }

  const rawSeasons: PreviousSeasonBadge[] = [];
  for (const ps of s.previous_seasons ?? []) {
    if (!ps?.season_id) continue;
    const tier = normalizeTierName(ps.tier_info?.tier);
    if (!tier) continue;
    rawSeasons.push({
      seasonId: ps.season_id,
      label: opggSeasonLabel(ps.season_id),
      tier,
      division: normalizeDivision(ps.tier_info?.division, tier),
      lp: typeof ps.tier_info?.lp === "number" ? ps.tier_info.lp : 0,
    });
  }

  const previousNames: string[] = [];
  if (typeof s.name === "string" && s.name.trim() && hadAccountBeforeRiotIds(rawSeasons)) {
    const legacy = s.name.trim();
    if (legacy.toLowerCase() !== gameName.trim().toLowerCase()) {
      previousNames.push(legacy);
    }
  }

  return {
    source: "opgg",
    gameName,
    tagLine,
    platformId,
    region: platformToOpggRegion(platformId),
    puuid,
    profileIconId: extractIconFromUrl(s.profile_image_url),
    summonerLevel: typeof s.level === "number" ? s.level : 0,
    soloQueue,
    flexQueue,
    previousSeasons: deduplicatePreviousSeasons(rawSeasons),
    ...(previousNames.length ? { previousNames } : {}),
    updatedAt: typeof s.updated_at === "string" ? s.updated_at : undefined,
    renewableAt: typeof s.renewable_at === "string" ? s.renewable_at : undefined,
  };
}

interface OpggV3GameJson {
  id?: string | number;
  created_at?: string;
  game_map?: string;
  game_type?: string;
  queue_id?: number;
  game_length_second?: number;
  average_tier_info?: { tier?: string; division?: number | string } | null;
  teams?: { key?: string; game_stat?: { is_win?: boolean } }[];
  participants?: {
    participant_id?: number;
    champion_id?: number;
    team_key?: string;
    position?: string;
    items?: number[];
    trinket_item?: number;
    role_bound_item?: number;
    spells?: number[];
    rune?: { primary_page_id?: number; primary_rune_id?: number; secondary_page_id?: number } | null;
    summoner?: {
      puuid?: string;
      game_name?: string;
      tagline?: string;
      name?: string;
      profile_image_url?: string;
    } | null;
    stats?: {
      champion_level?: number;
      kill?: number;
      death?: number;
      assist?: number;
      minion_kill?: number;
      neutral_minion_kill?: number;
      gold_earned?: number;
      total_damage_dealt_to_champions?: number;
      damage_dealt_to_turrets?: number;
      turret_kill?: number;
      vision_score?: number;
      ward_place?: number;
      vision_wards_bought_in_game?: number;
      largest_multi_kill?: number;
      result?: string;
    } | null;
  }[];
}

export function normalizeOpggV3Games(
  raw: unknown,
  focus: { puuid?: string; gameName: string; tagLine: string; platformId: string },
): { items: { game: MatchGame; detail: MatchDetail }[]; averageEnemyTier?: AverageTierInfo; lastCreatedAt?: string } {
  if (!Array.isArray(raw)) return { items: [] };
  const items: { game: MatchGame; detail: MatchDetail }[] = [];
  const avgTiers: { tier: string; division: string }[] = [];
  const platformId = canonicalPlatform(focus.platformId);
  const focusName = focus.gameName.trim().toLowerCase();
  const focusTag = focus.tagLine.trim().toLowerCase();
  let lastCreatedAt: string | undefined;

  for (const gh of raw as OpggV3GameJson[]) {
    if (!gh?.id || !gh.created_at) continue;
    const createdMs = Date.parse(gh.created_at);
    if (!Number.isFinite(createdMs) || createdMs <= 0) continue;
    lastCreatedAt = gh.created_at;

    const gameId = stableGameId(gh.id);
    const mappedQ = mapOpggQueue(String(gh.game_map ?? ""), String(gh.game_type ?? ""));
    const queueId = typeof gh.queue_id === "number" && gh.queue_id > 0 ? gh.queue_id : mappedQ.queueId;
    const durationSec = typeof gh.game_length_second === "number" ? gh.game_length_second : 0;

    if (gh.average_tier_info?.tier) {
      const t = normalizeTierName(gh.average_tier_info.tier);
      if (t) avgTiers.push({ tier: t, division: normalizeDivision(gh.average_tier_info.division, t) });
    }

    const rawParts = gh.participants ?? [];
    if (!rawParts.length) continue;

    const teamWins = new Map<number, boolean>();
    for (const tm of gh.teams ?? []) {
      if (!tm?.game_stat) continue;
      teamWins.set(String(tm.key ?? "").toUpperCase() === "RED" ? 200 : 100, !!tm.game_stat.is_win);
    }

    const participants: MatchDetail["participants"] = [];
    const participantIdentities: MatchDetail["participantIdentities"] = [];
    let focusIndex = -1;

    rawParts.forEach((rp, idx) => {
      const pid = rp.participant_id ?? idx + 1;
      const sum = rp.summoner;
      const pName = sum?.game_name || "";
      const pTag = sum?.tagline || "";
      const pPuuid = sum?.puuid || externalPuuid(pName, pTag);
      const teamId = String(rp.team_key ?? "").toUpperCase() === "RED" ? 200 : 100;
      const st = rp.stats;
      const rawItems = (rp.items ?? []).map((x) => Number(x) || 0);
      const spells = (rp.spells ?? []).map((x) => Number(x) || 0);
      const resultStr = String(st?.result ?? "").toUpperCase();
      const win = resultStr === "WIN" ? true : resultStr === "LOSE" ? false : (teamWins.get(teamId) ?? false);
      const multi = st?.largest_multi_kill ?? 0;

      if (
        focusIndex < 0 &&
        ((focus.puuid && pPuuid === focus.puuid) ||
          (pName.toLowerCase() === focusName && (!focusTag || pTag.toLowerCase() === focusTag)))
      ) {
        focusIndex = participants.length;
      }

      const trinket = rp.trinket_item || rawItems[6] || rp.role_bound_item || 0;
      const vision = st?.vision_score ?? ((st?.ward_place ?? 0) + (st?.vision_wards_bought_in_game ?? 0));

      participants.push({
        participantId: pid,
        teamId,
        championId: rp.champion_id ?? 0,
        spell1Id: spells[0] ?? 0,
        spell2Id: spells[1] ?? 0,
        stats: {
          win,
          kills: st?.kill ?? 0,
          deaths: st?.death ?? 0,
          assists: st?.assist ?? 0,
          totalMinionsKilled: st?.minion_kill ?? 0,
          neutralMinionsKilled: st?.neutral_minion_kill ?? 0,
          goldEarned: st?.gold_earned ?? 0,
          totalDamageDealtToChampions: st?.total_damage_dealt_to_champions ?? 0,
          visionScore: vision,
          champLevel: st?.champion_level ?? 1,
          item0: rawItems[0] ?? 0,
          item1: rawItems[1] ?? 0,
          item2: rawItems[2] ?? 0,
          item3: rawItems[3] ?? 0,
          item4: rawItems[4] ?? 0,
          item5: rawItems[5] ?? 0,
          item6: trinket,
          perk0: rp.rune?.primary_rune_id ?? 0,
          perkPrimaryStyle: rp.rune?.primary_page_id ?? 0,
          perkSubStyle: rp.rune?.secondary_page_id ?? 0,
          teamId,
          teamPosition: mapOpggPosition(rp.position),
          damageDealtToTurrets: st?.damage_dealt_to_turrets ?? 0,
          turretTakedowns: st?.turret_kill ?? 0,
          tripleKills: multi === 3 ? 1 : 0,
          quadraKills: multi === 4 ? 1 : 0,
          pentaKills: multi >= 5 ? 1 : 0,
        },
      });
      participantIdentities.push({
        participantId: pid,
        player: {
          puuid: pPuuid,
          gameName: pName,
          tagLine: pTag,
          profileIcon: extractIconFromUrl(sum?.profile_image_url),
          platformId,
        },
      });
    });

    // Without the player in it, the first row would be somebody else's numbers.
    if (!participants.length || (focusIndex < 0 && participants.length > 1)) continue;
    const mine = participants[focusIndex >= 0 ? focusIndex : 0]!;
    const detail: MatchDetail = {
      gameId,
      gameCreation: createdMs,
      gameDuration: durationSec,
      queueId,
      gameMode: mappedQ.gameMode,
      platformId,
      participants,
      participantIdentities,
    };
    const game: MatchGame = {
      gameId,
      gameCreation: createdMs,
      gameDuration: durationSec,
      gameMode: mappedQ.gameMode,
      queueId,
      mapId: mappedQ.mapId,
      platformId,
      participants: [
        {
          championId: mine.championId,
          spell1Id: mine.spell1Id ?? 0,
          spell2Id: mine.spell2Id ?? 0,
          stats: mine.stats,
        },
      ],
    };
    items.push({ game, detail });
  }

  return { items, averageEnemyTier: computeAverageTier(avgTiers), lastCreatedAt };
}

function isNetworkOrServerError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /failed to fetch|network|timeout|timed out|econnrefused|enotfound|dns|socket|status 5\d\d|502|503|504/i.test(
    msg,
  );
}

export async function fetchExternalProfile(
  gameName: string,
  tagLine: string,
  platformOrRegion: string,
  puuidHint?: string,
): Promise<ExternalProfile> {
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const uggRegion = platformToUggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);

  let targetName = gameName;
  let targetTag = tagLine;
  let puuidFallbackProfile: ExternalProfile | null = null;
  if (puuidHint && !puuidHint.startsWith("ext:")) {
    try {
      const byP = await invoke<OpggV3ProfileJson | null>("opgg_v3_by_puuid", {
        region: opggRegion,
        puuid: puuidHint,
      });
      if (byP?.game_name && byP?.tagline) {
        targetName = byP.game_name;
        targetTag = byP.tagline;
        puuidFallbackProfile = normalizeOpggV3Profile(byP, {
          gameName: targetName,
          tagLine: targetTag,
          platformId,
        });
      }
    } catch {
      /* continue with Riot ID lookup */
    }
  }

  const [opV3Res, opMcpRes, ugRes] = await Promise.allSettled([
    opggPlayer(opggRegion, targetName, targetTag).then((raw) => normalizeOpggV3Profile(raw, { gameName: targetName, tagLine: targetTag, platformId })),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_get_summoner_profile",
      region: opggRegion,
      gameName: targetName,
      tagLine: targetTag,
    }).then((txt) => parseOpggProfile(txt, { gameName: targetName, tagLine: targetTag, platformId })),
    invoke<unknown>("ugg_profile", {
      regionId: uggRegion,
      gameName: targetName,
      tagLine: targetTag,      seasonYear: currentSeasonYear(),
    }).then((raw) => normalizeUggProfile(raw, { gameName: targetName, tagLine: targetTag, platformId })),
  ]);

  const opV3 = (opV3Res.status === "fulfilled" ? opV3Res.value : null) ?? puuidFallbackProfile;
  const opMcp = opMcpRes.status === "fulfilled" ? opMcpRes.value : null;
  const ug = ugRes.status === "fulfilled" ? ugRes.value : null;

  if (!opV3 && !opMcp && !ug) {
    if (
      opV3Res.status === "rejected" &&
      opMcpRes.status === "rejected" &&
      ugRes.status === "rejected" &&
      (isNetworkOrServerError(opV3Res.reason) ||
        isNetworkOrServerError(opMcpRes.reason) ||
        isNetworkOrServerError(ugRes.reason))
    ) {
      throw new Error("NETWORK_ERROR");
    }
    throw new Error("PLAYER_NOT_FOUND");
  }

  const collectPreviousNames = (...lists: (string[] | undefined)[]): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    const activeLow = (opV3?.gameName || opMcp?.gameName || ug?.gameName || targetName).trim().toLowerCase();
    for (const list of lists) {
      for (const n of list ?? []) {
        const clean = n.trim();
        const low = clean.toLowerCase();
        if (!clean || low === activeLow || seen.has(low)) continue;
        seen.add(low);
        out.push(clean);
      }
    }
    return out;
  };

  const soloQueue = mergeRankedQueue(mergeRankedQueue(opV3?.soloQueue, opMcp?.soloQueue), ug?.soloQueue);
  const flexQueue = mergeRankedQueue(mergeRankedQueue(opV3?.flexQueue, opMcp?.flexQueue), ug?.flexQueue);
  const previousSeasons = deduplicatePreviousSeasons(
    ug?.previousSeasons ?? [],
    opV3?.previousSeasons ?? [],
    opMcp?.previousSeasons ?? [],
  );
  const flexPreviousSeasons = deduplicatePreviousSeasons(
    ug?.flexPreviousSeasons ?? [],
    opV3?.flexPreviousSeasons ?? [],
    opMcp?.flexPreviousSeasons ?? [],
  );
  const lpHistory = opMcp?.lpHistory?.length ? opMcp.lpHistory : opV3?.lpHistory?.length ? opV3.lpHistory : ug?.lpHistory;
  const flexLpHistory = opMcp?.flexLpHistory?.length
    ? opMcp.flexLpHistory
    : opV3?.flexLpHistory?.length
      ? opV3.flexLpHistory
      : ug?.flexLpHistory;
  const currentSeasonHigh = opMcp?.currentSeasonHigh;
  const flexSeasonHigh = opMcp?.flexSeasonHigh;
  const previousNames = collectPreviousNames(opV3?.previousNames, opMcp?.previousNames);

  if (opV3?.puuid && !opV3.puuid.startsWith("ext:") && !LCU_UUID_RE.test(opV3.puuid)) {
    recordKnownOpggPuuid(opggRegion, opV3.gameName || targetName, opV3.tagLine || targetTag, opV3.puuid);
  }
  if (opMcp?.puuid && !opMcp.puuid.startsWith("ext:") && !LCU_UUID_RE.test(opMcp.puuid)) {
    recordKnownOpggPuuid(opggRegion, opMcp.gameName || targetName, opMcp.tagLine || targetTag, opMcp.puuid);
  }

  if (!opV3 && !opMcp) return ug!;

  return {
    source: ug && (opV3 || opMcp) ? "combined" : "opgg",
    gameName: opV3?.gameName || opMcp?.gameName || ug?.gameName || targetName,
    tagLine: opV3?.tagLine || opMcp?.tagLine || ug?.tagLine || targetTag,
    platformId,
    region: opggRegion,
    puuid: opV3?.puuid || opMcp?.puuid || ug?.puuid || externalPuuid(targetName, targetTag),
    profileIconId: opV3?.profileIconId || opMcp?.profileIconId || ug?.profileIconId || 29,
    summonerLevel: opV3?.summonerLevel || opMcp?.summonerLevel || ug?.summonerLevel || 0,
    soloQueue,
    flexQueue,
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
    ...(lpHistory ? { lpHistory } : {}),
    ...(flexLpHistory ? { flexLpHistory } : {}),
    ...(currentSeasonHigh ? { currentSeasonHigh } : {}),
    ...(flexSeasonHigh ? { flexSeasonHigh } : {}),
    ...(previousNames.length ? { previousNames } : {}),
    updatedAt: opV3?.updatedAt ?? opMcp?.updatedAt,
    renewableAt: opV3?.renewableAt ?? opMcp?.renewableAt,
  };
}

interface UggMatchesResponse {
  totalNumMatches?: number;
  finishedMatchSummaries?: boolean;
  matchSummaries?: UggMatchSummary[];
}

const UGG_PAGE_TTL_MS = 5 * 60_000;
const UGG_RETRY_MS = 1500;
const uggPageCache = new Map<string, { at: number; task: Promise<UggMatchesResponse> }>();

/**
 * One page of U.GG match summaries, cached for 5 minutes (and de-duplicated while in flight)
 * so the season loader, past-name scan and LP timeline share the same requests. A page that fails
 * is asked for once more: one hiccup among dozens would leave the whole read incomplete.
 */
function fetchUggMatchesPage(regionId: string, gameName: string, tagLine: string, page: number): Promise<UggMatchesResponse> {
  const key = `${regionId}:${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}:${page}`;
  const hit = uggPageCache.get(key);
  if (hit && Date.now() - hit.at < UGG_PAGE_TTL_MS) return hit.task;
  const ask = () => invoke<UggMatchesResponse>("ugg_matches", { regionId, gameName, tagLine, page });
  const task = ask().catch(async () => {
    await new Promise((r) => setTimeout(r, UGG_RETRY_MS));
    return ask();
  });
  uggPageCache.set(key, { at: Date.now(), task });
  task.catch(() => uggPageCache.delete(key));
  return task;
}

/** One ranked match in a player's LP timeline (U.GG). */
export interface LpTimelineEntry {
  timestamp: number;
  queueId: number;
  durationSec: number;
  win: boolean;
  /** Real LP change, when U.GG knows it. */
  lpDelta?: number;
  /** Division reached by this match (promotion), when U.GG recorded one. */
  promotedTo?: { tier: string; division: string };
}

const UGG_TIER_CODES: Record<string, string> = {
  I: "IRON",
  B: "BRONZE",
  S: "SILVER",
  G: "GOLD",
  P: "PLATINUM",
  E: "EMERALD",
  D: "DIAMOND",
  M: "MASTER",
  GM: "GRANDMASTER",
  C: "CHALLENGER",
};

/** Convert U.GG match summaries into ranked LP timeline entries (Solo/Duo and Flex only). */
export function uggSummariesToLpTimeline(summaries: UggMatchSummary[]): LpTimelineEntry[] {
  const out: LpTimelineEntry[] = [];
  const seen = new Set<number>();
  for (const m of summaries) {
    if (!m?.matchId || seen.has(m.matchId) || !m.matchCreationTime) continue;
    const { queueId } = mapUggQueue(m.queueType);
    if (queueId !== 420 && queueId !== 440) continue;
    seen.add(m.matchId);
    const raw = m.lpInfo?.lp;
    // U.GG uses 0 for "unknown" and large negative sentinels (e.g. -9992) for placement games.
    const lpDelta = typeof raw === "number" && raw !== 0 && Math.abs(raw) <= 200 ? raw : undefined;
    const promoTier = UGG_TIER_CODES[(m.lpInfo?.promotedTo?.tier ?? "").trim().toUpperCase()];
    const promoDiv = (m.lpInfo?.promotedTo?.rank ?? "").trim().toUpperCase();
    out.push({
      timestamp: m.matchCreationTime,
      queueId,
      durationSec: m.matchDuration ?? 0,
      win: !!m.win,
      ...(lpDelta !== undefined ? { lpDelta } : {}),
      ...(promoTier ? { promotedTo: { tier: promoTier, division: normalizeDivision(promoDiv, promoTier) } } : {}),
    });
  }
  return out.sort((a, b) => a.timestamp - b.timestamp);
}

/** Each ranked match of a list with what it did to the rank, by game id; only what U.GG really knows. */
export function lpByGame(games: MatchGame[], timeline: LpTimelineEntry[] | undefined): Map<number, LpTimelineEntry> {
  const out = new Map<number, LpTimelineEntry>();
  const known = (timeline ?? []).filter((e) => e.lpDelta !== undefined || e.promotedTo);
  if (!known.length) return out;
  for (const g of games) {
    if (g.queueId !== 420 && g.queueId !== 440) continue;
    const won = g.participants[0]?.stats.win;
    let best: LpTimelineEntry | undefined;
    for (const e of known) {
      if (e.win !== won || !sameExternalMatch(g, { gameId: 0, gameCreation: e.timestamp, gameDuration: e.durationSec, queueId: e.queueId })) continue;
      if (!best || Math.abs(e.timestamp - g.gameCreation) < Math.abs(best.timestamp - g.gameCreation)) best = e;
    }
    if (best) out.set(g.gameId, best);
  }
  return out;
}

/** A ranked LP timeline; `complete` when no page of it is missing. */
export interface LpTimeline {
  timeline: LpTimelineEntry[];
  complete: boolean;
}

/**
 * All U.GG pages of a player's match summaries, converted into a ranked LP timeline. With a complete
 * `known` one only the pages newer than it are read; the matches on them replace its own, since U.GG
 * can add a match's LP later.
 */
export async function fetchLpTimeline(
  gameName: string,
  tagLine: string,
  platformId: string,
  opts: { maxPages?: number; signal?: AbortSignal; known?: LpTimeline } = {},
): Promise<LpTimeline> {
  const name = gameName.trim();
  const tag = tagLine.trim();
  if (!name || !tag || !platformId) return { timeline: [], complete: false };
  const known = opts.known?.complete ? opts.known : undefined;
  const knownNewest = known?.timeline[known.timeline.length - 1]?.timestamp ?? 0;
  let oldest = Number.POSITIVE_INFINITY;
  const regionId = platformToUggRegion(platformId);
  const all: UggMatchSummary[] = [];
  for (let page = 1; page <= (opts.maxPages ?? 40); page++) {
    let res: UggMatchesResponse;
    try {
      if (opts.signal?.aborted) throw new Error("aborted");
      res = await fetchUggMatchesPage(regionId, name, tag, page);
    } catch {
      // Half of the new part would leave a gap before the known one: that one stays as it was.
      return known ?? { timeline: uggSummariesToLpTimeline(all), complete: false };
    }
    const list = res?.matchSummaries ?? [];
    all.push(...list);
    for (const m of list) if (m.matchCreationTime > 0) oldest = Math.min(oldest, m.matchCreationTime);
    if (!list.length || res.finishedMatchSummaries === true || oldest <= knownNewest) break;
  }
  const fresh = uggSummariesToLpTimeline(all);
  return { timeline: known ? [...known.timeline.filter((e) => e.timestamp < oldest), ...fresh] : fresh, complete: true };
}

const LCU_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const opggPuuidCache = new Map<string, string>();
const knownOpggPuuids = new Set<string>();

function recordKnownOpggPuuid(opggRegion: string, gameName: string, tagLine: string, puuid?: string): void {
  if (!puuid || puuid.startsWith("ext:") || LCU_UUID_RE.test(puuid)) return;
  knownOpggPuuids.add(puuid);
  const g = gameName.trim().toLowerCase();
  const t = tagLine.trim().toLowerCase();
  if (g && t) opggPuuidCache.set(`${opggRegion}:${g}#${t}`, puuid);
}

export async function resolveOpggPuuid(
  gameName: string,
  tagLine: string,
  platformOrRegion: string,
  puuidHint?: string,
): Promise<string | undefined> {
  if (puuidHint && knownOpggPuuids.has(puuidHint)) {
    return puuidHint;
  }
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const gName = gameName.trim();
  const tLine = tagLine.trim();
  if (!gName || !tLine) return undefined;
  const key = `${opggRegion}:${gName.toLowerCase()}#${tLine.toLowerCase()}`;
  const cached = opggPuuidCache.get(key);
  if (cached) return cached;
  try {
    const raw = await opggPlayer(opggRegion, gName, tLine);
    if (raw?.puuid && !raw.puuid.startsWith("ext:") && !LCU_UUID_RE.test(raw.puuid)) {
      recordKnownOpggPuuid(opggRegion, gName, tLine, raw.puuid);
      return raw.puuid;
    }
  } catch {
    /* ignore lookup failure and allow MCP fallback */
  }
  return undefined;
}

export async function fetchExternalMatchesFirstPage(profile: {
  gameName: string;
  tagLine: string;
  platformId: string;
  puuid: string;
}): Promise<ExternalMatchesPage> {
  const opggRegion = platformToOpggRegion(profile.platformId);
  const uggRegion = platformToUggRegion(profile.platformId);
  const opggPuuid = await resolveOpggPuuid(profile.gameName, profile.tagLine, profile.platformId, profile.puuid);
  const v3Profile = opggPuuid ? { ...profile, puuid: opggPuuid } : profile;

  const fetchOpggViaMcp = async () => {
    const txt = await invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName: profile.gameName,
      tagLine: profile.tagLine,
      limit: 20,
    });
    return parseOpggMatches(txt, profile);
  };

  const opPromise = opggPuuid
    ? invoke<unknown>("opgg_v3_games", {
        region: opggRegion,
        puuid: opggPuuid,
        limit: 20,
      })
        .then(async (raw) => {
          const parsed = normalizeOpggV3Games(raw, v3Profile);
          if (parsed.items.length > 0) return parsed;
          return fetchOpggViaMcp().catch(() => parsed);
        })
        .catch(() => fetchOpggViaMcp())
    : fetchOpggViaMcp();

  const [opRes, ugRes] = await Promise.allSettled([
    opPromise,
    invoke<UggMatchesResponse>("ugg_matches", {
      regionId: uggRegion,
      gameName: profile.gameName,
      tagLine: profile.tagLine,
      page: 1,
    }),
  ]);

  const opParsed =
    opRes.status === "fulfilled"
      ? opRes.value
      : { items: [] as { game: MatchGame; detail: MatchDetail }[], averageEnemyTier: undefined, lastCreatedAt: undefined };
  const ugRaw = ugRes.status === "fulfilled" ? ugRes.value : null;
  const ugItems = (ugRaw?.matchSummaries ?? [])
    .map((m) => normalizeUggMatch(m, profile))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const games = mergeExternalGames(opParsed.items, ugItems);
  const totalMatches = Math.max(games.length, ugRaw?.totalNumMatches ?? 0);
  const opggCursor = "lastCreatedAt" in opParsed ? opParsed.lastCreatedAt : undefined;
  const hasMore = ugItems.length >= 20 || !!opggCursor;
  const sources: ("opgg" | "ugg")[] = [];
  if (opParsed.items.length > 0) sources.push("opgg");
  if (ugItems.length > 0) sources.push("ugg");

  return {
    games,
    hasMore,
    nextPage: 2,
    totalMatches,
    averageEnemyTier: opParsed.averageEnemyTier,
    opggNextCursor: opggCursor,
    sources,
  };
}

export async function fetchExternalMatchesNextPage(
  profile: { gameName: string; tagLine: string; platformId: string; puuid: string },
  page: number,
  opggCursor?: string,
): Promise<ExternalMatchesPage> {
  const uggRegion = platformToUggRegion(profile.platformId);
  const opggRegion = platformToOpggRegion(profile.platformId);
  const opggPuuid = await resolveOpggPuuid(profile.gameName, profile.tagLine, profile.platformId, profile.puuid);
  const v3Profile = opggPuuid ? { ...profile, puuid: opggPuuid } : profile;

  const [opRes, ugRes] = await Promise.allSettled([
    opggPuuid && opggCursor
      ? invoke<unknown>("opgg_v3_games", {
          region: opggRegion,
          puuid: opggPuuid,
          limit: 20,
          endedAt: opggCursor,
        }).then((raw) => normalizeOpggV3Games(raw, v3Profile))
      : Promise.resolve({ items: [] as { game: MatchGame; detail: MatchDetail }[], lastCreatedAt: undefined }),
    page <= 250
      ? fetchUggMatchesPage(uggRegion, profile.gameName, profile.tagLine, page)
      : Promise.resolve({ matchSummaries: [], totalNumMatches: 0 } as UggMatchesResponse),
  ]);

  const opParsed = opRes.status === "fulfilled" ? opRes.value : { items: [], lastCreatedAt: undefined };
  const ugRaw = ugRes.status === "fulfilled" ? ugRes.value : null;
  const ugItems = (ugRaw?.matchSummaries ?? [])
    .map((m) => normalizeUggMatch(m, profile))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const games = mergeExternalGames(opParsed.items, ugItems);
  const nextCursor = opParsed.items.length > 0 ? opParsed.lastCreatedAt : undefined;
  const uggHasMore = ugItems.length > 0 && ugRaw?.finishedMatchSummaries !== true && page < 250;
  return {
    games,
    hasMore: uggHasMore || !!nextCursor,
    nextPage: page + 1,
    totalMatches: ugRaw?.totalNumMatches ?? games.length,
    opggNextCursor: nextCursor,
  };
}

export async function refreshExternalProfile(gameName: string, tagLine: string, platformOrRegion: string): Promise<void> {
  try {
    await invoke<boolean>("ugg_refresh_profile", {
      regionId: platformToUggRegion(platformOrRegion),
      gameName,
      tagLine,
    });
  } catch {
    /* best-effort refresh */
  }
}

const AUTO_SYNC_COOLDOWN_MS = 180_000;
const lastAutoSync = new Map<string, number>();

function syncKey(profile: { platformId: string; gameName: string; tagLine: string }): string {
  return `${canonicalPlatform(profile.platformId)}:${profile.gameName.trim().toLowerCase()}#${profile.tagLine.trim().toLowerCase()}`;
}

/** Decide whether a freshly loaded external profile should trigger a silent Riot sync in background. */
export function needsAutoSync(profile: ExternalProfile, nowMs = Date.now()): boolean {
  const prevSync = lastAutoSync.get(syncKey(profile));
  if (prevSync !== undefined && nowMs - prevSync < AUTO_SYNC_COOLDOWN_MS) return false;
  if (profile.source === "ugg" || !profile.updatedAt) return true;
  const updMs = Date.parse(profile.updatedAt);
  if (Number.isFinite(updMs) && nowMs - updMs > AUTO_SYNC_COOLDOWN_MS) return true;
  if (profile.renewableAt) {
    const renMs = Date.parse(profile.renewableAt);
    if (Number.isFinite(renMs) && nowMs >= renMs) return true;
  }
  return false;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Trigger both OP.GG renewal and U.GG profile update silently in background (like
 * League of Graphs automatic refresh) and return the updated profile + match page.
 */
export async function autoSyncExternalProfile(
  profile: ExternalProfile,
): Promise<{ profile: ExternalProfile; matches: ExternalMatchesPage } | null> {
  lastAutoSync.set(syncKey(profile), Date.now());
  const opggRegion = platformToOpggRegion(profile.platformId);
  const hasRealPuuid = !!profile.puuid && !profile.puuid.startsWith("ext:");

  let waited = false;
  const opggRenewTask = async () => {
    if (!hasRealPuuid) return;
    try {
      const r1 = await invoke<{ finish?: boolean; delay?: number } | null>("opgg_v3_renew", {
        region: opggRegion,
        puuid: profile.puuid,
      });
      if (r1 && r1.finish === false) {
        const waitMs = Math.min(3000, Math.max(1000, r1.delay ?? 1500));
        waited = true;
        await sleep(waitMs);
        await invoke<unknown>("opgg_v3_renew", { region: opggRegion, puuid: profile.puuid }).catch(() => null);
      }
    } catch {
      /* ignore OP.GG renewal errors (rate limit / already fresh) */
    }
  };

  await Promise.allSettled([
    opggRenewTask(),
    refreshExternalProfile(profile.gameName, profile.tagLine, profile.platformId),
  ]);
  if (!waited) await sleep(1600);

  try {
    const freshProf = await fetchExternalProfile(profile.gameName, profile.tagLine, profile.platformId, profile.puuid);
    const freshMatches = await fetchExternalMatchesFirstPage(freshProf);
    return { profile: freshProf, matches: freshMatches };
  } catch {
    return null;
  }
}

export interface LiveIdentity {
  gameName: string;
  tagLine: string;
  profileIcon: number;
}

const liveIdentityCache = new Map<string, LiveIdentity>();
const STALE_TEAMMATE_MS = 86_400_000;

/**
 * Resolve current live Riot IDs and profile icons for offline teammates via OP.GG v3,
 * fixing stale nicknames after name changes and missing U.GG teammate icons.
 */
export async function resolveExternalIdentities(
  teammates: { puuid: string; gameName: string; tagLine: string }[],
  platformOrRegion: string,
): Promise<Map<string, LiveIdentity>> {
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const out = new Map<string, LiveIdentity>();
  const todo: { puuid: string; gameName: string; tagLine: string }[] = [];

  for (const tm of teammates.slice(0, 8)) {
    const cached = liveIdentityCache.get(tm.puuid);
    if (cached) out.set(tm.puuid, cached);
    else todo.push(tm);
  }
  if (!todo.length) return out;

  await Promise.allSettled(
    todo.map(async (tm) => {
      try {
        const resolvedPuuid =
          tm.puuid && !tm.puuid.startsWith("ext:")
            ? tm.puuid
            : findSeenPuuid(`${tm.gameName}#${tm.tagLine}`);
        const raw = resolvedPuuid
          ? await invoke<OpggV3ProfileJson | null>("opgg_v3_by_puuid", { region: opggRegion, puuid: resolvedPuuid })
          : await opggPlayer(opggRegion, tm.gameName, tm.tagLine);
        if (!raw) return;
        const icon = extractIconFromUrl(raw.profile_image_url);
        const identity: LiveIdentity = {
          gameName: raw.game_name || tm.gameName,
          tagLine: raw.tagline || tm.tagLine,
          profileIcon: icon !== 29 || raw.profile_image_url ? icon : 0,
        };
        liveIdentityCache.set(tm.puuid, identity);
        out.set(tm.puuid, identity);

        const renewPuuid = resolvedPuuid || (raw.puuid && !raw.puuid.startsWith("ext:") ? raw.puuid : undefined);
        if (renewPuuid && raw.updated_at && Date.now() - Date.parse(raw.updated_at) > STALE_TEAMMATE_MS) {
          void invoke("opgg_v3_renew", { region: opggRegion, puuid: renewPuuid }).catch(() => null);
        }
      } catch {
        /* ignore individual teammate resolution failures */
      }
    }),
  );

  return out;
}

export interface SeasonSummary {
  totalGames: number;
  wins: number;
  losses: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  champions: ChampRowStat[];
}

interface OpggV3ChampStat {
  id?: number;
  play?: number;
  win?: number;
  lose?: number;
  kill?: number;
  death?: number;
  assist?: number;
}

interface OpggV3MostChampions {
  play?: number;
  win?: number;
  lose?: number;
  champion_stats?: OpggV3ChampStat[];
}

/**
 * Parse OP.GG v3 `/summary` payload (`data.summoner.most_champions`) into
 * full-season game counts, KDA averages, and per-champion statistics.
 */
export function normalizeOpggV3SeasonSummary(raw: unknown): SeasonSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as {
    data?: { summoner?: { most_champions?: OpggV3MostChampions } };
    summoner?: { most_champions?: OpggV3MostChampions };
    most_champions?: OpggV3MostChampions;
  } & OpggV3MostChampions;

  const mc =
    obj.data?.summoner?.most_champions ??
    obj.summoner?.most_champions ??
    obj.most_champions ??
    (Array.isArray(obj.champion_stats) ? obj : null);
  if (!mc || typeof mc !== "object") return null;

  const rows = mc.champion_stats ?? [];
  const champions: ChampRowStat[] = [];
  let sumGames = 0;
  let sumKills = 0;
  let sumDeaths = 0;
  let sumAssists = 0;
  let sumWins = 0;

  for (const r of rows) {
    if (typeof r?.id !== "number" || r.id <= 0) continue;
    const games = typeof r.play === "number" ? r.play : 0;
    if (games <= 0) continue;
    const wins = typeof r.win === "number" ? r.win : 0;
    const losses = typeof r.lose === "number" ? r.lose : Math.max(0, games - wins);
    const k = typeof r.kill === "number" ? r.kill : 0;
    const d = typeof r.death === "number" ? r.death : 0;
    const a = typeof r.assist === "number" ? r.assist : 0;

    sumGames += games;
    sumWins += wins;
    sumKills += k;
    sumDeaths += d;
    sumAssists += a;

    champions.push({
      championId: r.id,
      games,
      wins,
      losses,
      avgKills: k / games,
      avgDeaths: d / games,
      avgAssists: a / games,
      winRate: (wins / games) * 100,
    });
  }

  champions.sort((a, b) => b.games - a.games || b.wins - a.wins);
  const totalGames = typeof mc.play === "number" && mc.play > 0 ? mc.play : sumGames;
  if (totalGames <= 0 || champions.length === 0) return null;

  const wins = typeof mc.win === "number" && mc.win >= 0 ? mc.win : sumWins;
  const losses = typeof mc.lose === "number" && mc.lose >= 0 ? mc.lose : Math.max(0, totalGames - wins);

  return {
    totalGames,
    wins,
    losses,
    avgKills: sumGames > 0 ? sumKills / sumGames : 0,
    avgDeaths: sumGames > 0 ? sumDeaths / sumGames : 0,
    avgAssists: sumGames > 0 ? sumAssists / sumGames : 0,
    champions,
  };
}

const SEASON_SUMMARY_TTL_MS = 5 * 60_000;
const seasonSummaryCache = new Map<string, { at: number; data: SeasonSummary }>();

export async function fetchExternalSeasonSummary(
  puuid: string,
  platformOrRegion: string,
  gameType?: string,
  forceRefresh = false,
): Promise<SeasonSummary | null> {
  if (!puuid || puuid.startsWith("ext:") || LCU_UUID_RE.test(puuid)) return null;
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const key = `${opggRegion}:${puuid}:${gameType || "ALL"}`;
  const kept = seasonSummaryCache.get(key);
  if (!forceRefresh && kept && Date.now() - kept.at < SEASON_SUMMARY_TTL_MS) return kept.data;
  try {
    const raw = await invoke<unknown>("opgg_v3_summary", {
      region: opggRegion,
      puuid,
      gameType,
    });
    const parsed = normalizeOpggV3SeasonSummary(raw);
    if (parsed) seasonSummaryCache.set(key, { at: Date.now(), data: parsed });
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Lightweight enrichment for online PlayerResult (adds OP.GG/U.GG previous-season
 * rank badges, resolved OP.GG PUUID, LP history, full-season summary & average
 * enemy tier without blocking Riot LCU/SGP rendering).
 */
export async function fetchProfileEnrichment(
  gameName: string,
  tagLine: string,
  platformOrRegion: string,
  puuid?: string,
  /** Asked for by the player: nothing kept from before. */
  fresh = false,
): Promise<{
  previousSeasons: PreviousSeasonBadge[];
  flexPreviousSeasons?: PreviousSeasonBadge[];
  averageEnemyTier?: AverageTierInfo;
  seasonSummary?: SeasonSummary | null;
  opggPuuid?: string;
  lpHistory?: LpHistoryPoint[];
  flexLpHistory?: LpHistoryPoint[];
  soloQueue?: RankedQueue;
  flexQueue?: RankedQueue;
  currentSeasonHigh?: LpHistoryPoint;
  flexSeasonHigh?: LpHistoryPoint;
  previousNames?: string[];
}> {
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const uggRegion = platformToUggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);

  const [opV3Res, opProfRes, ugProfRes, opMatchRes] = await Promise.allSettled([
    opggPlayer(opggRegion, gameName, tagLine),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_get_summoner_profile",
      region: opggRegion,
      gameName,
      tagLine,
    }).then((txt) => parseOpggProfile(txt, { gameName, tagLine, platformId })),
    invoke<unknown>("ugg_profile", {
      regionId: uggRegion,
      gameName,
      tagLine,      seasonYear: currentSeasonYear(),
    }).then((raw) => normalizeUggProfile(raw, { gameName, tagLine, platformId })),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName,
      tagLine,
      limit: 20,
    }).then((txt) => parseOpggMatches(txt, { puuid, gameName, tagLine, platformId })),
  ]);

  const opV3Prof =
    opV3Res.status === "fulfilled" && opV3Res.value
      ? normalizeOpggV3Profile(opV3Res.value, { gameName, tagLine, platformId })
      : null;
  const opMcpProf = opProfRes.status === "fulfilled" ? opProfRes.value : null;
  const ugProf = ugProfRes.status === "fulfilled" ? ugProfRes.value : null;

  const v3Puuid = opV3Res.status === "fulfilled" && opV3Res.value?.puuid ? opV3Res.value.puuid : undefined;
  const mcpPuuid =
    opMcpProf?.puuid && !opMcpProf.puuid.startsWith("ext:") && !LCU_UUID_RE.test(opMcpProf.puuid)
      ? opMcpProf.puuid
      : undefined;
  const hintPuuid = puuid && !puuid.startsWith("ext:") && !LCU_UUID_RE.test(puuid) ? puuid : undefined;
  const resolvedOpggPuuid = v3Puuid || mcpPuuid || hintPuuid;

  const seasonSummary = resolvedOpggPuuid
    ? await fetchExternalSeasonSummary(resolvedOpggPuuid, platformId, undefined, fresh).catch(() => null)
    : null;

  const previousSeasons = deduplicatePreviousSeasons(
    ugProf?.previousSeasons ?? [],
    opV3Prof?.previousSeasons ?? [],
    opMcpProf?.previousSeasons ?? [],
  );
  const flexPreviousSeasons = deduplicatePreviousSeasons(
    ugProf?.flexPreviousSeasons ?? [],
    opV3Prof?.flexPreviousSeasons ?? [],
    opMcpProf?.flexPreviousSeasons ?? [],
  );

  const soloQueue = mergeRankedQueue(mergeRankedQueue(opV3Prof?.soloQueue, opMcpProf?.soloQueue), ugProf?.soloQueue);
  const flexQueue = mergeRankedQueue(mergeRankedQueue(opV3Prof?.flexQueue, opMcpProf?.flexQueue), ugProf?.flexQueue);

  const prevNameSet = new Set<string>();
  const previousNames: string[] = [];
  for (const n of [...(opV3Prof?.previousNames ?? []), ...(opMcpProf?.previousNames ?? [])]) {
    const clean = n.trim();
    const low = clean.toLowerCase();
    if (!clean || low === gameName.trim().toLowerCase() || prevNameSet.has(low)) continue;
    prevNameSet.add(low);
    previousNames.push(clean);
  }

  return {
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
    averageEnemyTier: opMatchRes.status === "fulfilled" ? opMatchRes.value.averageEnemyTier : undefined,
    seasonSummary,
    opggPuuid: resolvedOpggPuuid,
    lpHistory: opMcpProf?.lpHistory,
    flexLpHistory: opMcpProf?.flexLpHistory,
    soloQueue,
    flexQueue,
    currentSeasonHigh: opMcpProf?.currentSeasonHigh,
    flexSeasonHigh: opMcpProf?.flexSeasonHigh,
    ...(previousNames.length ? { previousNames } : {}),
  };
}

export interface ExternalEncounterResult {
  matches: (EncounterMatch & { detail: MatchDetail })[];
  scannedA: number;
  scannedB: number;
}

/**
 * Search shared season matches between two players via U.GG duo-filtered pages
 * plus OP.GG's recent 20-match scoreboards (covering games U.GG may not have synced yet).
 */
export async function fetchExternalEncounters(
  playerA: { gameName: string; tagLine: string; puuid?: string },
  playerB: { gameName: string; tagLine: string; puuid?: string },
  platformOrRegion: string,
  onProgress?: (scannedA: number, scannedB: number) => void,
): Promise<ExternalEncounterResult> {
  const uggRegion = platformToUggRegion(platformOrRegion);
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);
  const puuidA = playerA.puuid || externalPuuid(playerA.gameName, playerA.tagLine);
  const puuidB = playerB.puuid || externalPuuid(playerB.gameName, playerB.tagLine);

  const matches: (EncounterMatch & { detail: MatchDetail })[] = [];
  const seenIds = new Set<number>();

  // 1. U.GG server-side duo match summaries + total game scan counts.
  const scanUggHistoryCount = async (p: { gameName: string; tagLine: string }): Promise<number> => {
    let total = 0;
    for (let page = 1; page <= 3; page++) {
      try {
        const res = await invoke<UggMatchesResponse>("ugg_matches", {
          regionId: uggRegion,
          gameName: p.gameName,
          tagLine: p.tagLine,
          page,
        });
        const len = res?.matchSummaries?.length ?? 0;
        total += len;
        if (len < 20) break;
      } catch {
        break;
      }
    }
    return total;
  };

  const scanUggDuo = async (): Promise<void> => {
    for (let page = 1; page <= 5; page++) {
      let res: UggMatchesResponse | null = null;
      try {
        res = await invoke<UggMatchesResponse>("ugg_matches", {
          regionId: uggRegion,
          gameName: playerA.gameName,
          tagLine: playerA.tagLine,
          page,
          duoGameName: playerB.gameName,
          duoTagLine: playerB.tagLine,
        });
      } catch {
        break;
      }
      const list = res?.matchSummaries ?? [];
      for (const raw of list) {
        if (seenIds.has(raw.matchId)) continue;
        const norm = normalizeUggMatch(raw, { puuid: puuidA, gameName: playerA.gameName, tagLine: playerA.tagLine, platformId });
        if (!norm) continue;
        // Ensure playerB identity has puuidB so extractEncounter matches cleanly.
        const identB = norm.detail.participantIdentities.find(
          (x) =>
            x.player.gameName.trim().toLowerCase() === playerB.gameName.trim().toLowerCase() &&
            (!playerB.tagLine.trim() || x.player.tagLine.trim().toLowerCase() === playerB.tagLine.trim().toLowerCase()),
        );
        if (identB) identB.player.puuid = puuidB;
        const enc = extractEncounter(norm.detail, puuidA, puuidB);
        if (enc) {
          seenIds.add(raw.matchId);
          matches.push({ ...enc, detail: norm.detail });
        }
      }
      if (list.length < 20) break;
    }
  };

  const [countA, countB, , opARes, opBRes] = await Promise.all([
    scanUggHistoryCount(playerA),
    scanUggHistoryCount(playerB),
    scanUggDuo(),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName: playerA.gameName,
      tagLine: playerA.tagLine,
      limit: 20,
    })
      .then((txt) => parseOpggMatches(txt, { puuid: puuidA, ...playerA, platformId }))
      .catch(() => ({ items: [] as { game: MatchGame; detail: MatchDetail }[] })),
    invoke<string>("opgg_mcp_call", {
      tool: "lol_list_summoner_matches",
      region: opggRegion,
      gameName: playerB.gameName,
      tagLine: playerB.tagLine,
      limit: 20,
    })
      .then((txt) => parseOpggMatches(txt, { puuid: puuidB, ...playerB, platformId }))
      .catch(() => ({ items: [] as { game: MatchGame; detail: MatchDetail }[] })),
  ]);

  const opAll = [...opARes.items, ...opBRes.items];
  for (const item of opAll) {
    // Re-key identities matching playerA / playerB if needed (in case external PUUIDs differed).
    for (const id of item.detail.participantIdentities) {
      if (id.player.gameName.trim().toLowerCase() === playerA.gameName.trim().toLowerCase() && id.player.tagLine.trim().toLowerCase() === playerA.tagLine.trim().toLowerCase()) {
        id.player.puuid = puuidA;
      }
      if (id.player.gameName.trim().toLowerCase() === playerB.gameName.trim().toLowerCase() && id.player.tagLine.trim().toLowerCase() === playerB.tagLine.trim().toLowerCase()) {
        id.player.puuid = puuidB;
      }
    }
    const enc = extractEncounter(item.detail, puuidA, puuidB);
    if (!enc) continue;
    const dup = matches.some((m) =>
      sameExternalMatch(
        {
          gameId: m.gameId,
          championId: m.playerA.championId,
          gameCreation: m.gameCreation,
          gameDuration: m.detail.gameDuration,
        },
        {
          gameId: enc.gameId,
          championId: enc.playerA.championId,
          gameCreation: enc.gameCreation,
          gameDuration: item.detail.gameDuration,
        },
      ),
    );
    if (!dup) matches.push({ ...enc, detail: item.detail });
  }

  matches.sort((a, b) => b.gameCreation - a.gameCreation);
  const scannedA = Math.max(countA, opARes.items.length, matches.length);
  const scannedB = Math.max(countB, opBRes.items.length, matches.length);
  onProgress?.(scannedA, scannedB);
  return { matches, scannedA, scannedB };
}

export interface ExternalSearchHit {
  puuid: string;
  gameName: string;
  tagLine: string;
  platformId: string;
  region: string;
  profileIconId: number;
  level: number;
  tier?: string;
  division?: number;
}

/**
 * Search matching players by Riot ID or bare name on one server via OP.GG v3.
 * Used both for natural tag completion in the search box and tagless disambiguation.
 */
export async function searchExternalPlayers(
  query: string,
  platformOrRegion: string,
): Promise<ExternalSearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const opggRegion = platformToOpggRegion(platformOrRegion);
  const platformId = canonicalPlatform(platformOrRegion);

  try {
    const raw = await invoke<OpggV3ProfileJson[]>("opgg_v3_search", {
      region: opggRegion,
      query: q,
    });
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const hits: ExternalSearchHit[] = [];
    for (const item of raw) {
      const gameName = item?.game_name?.trim();
      const tagLine = item?.tagline?.trim();
      if (!gameName || !tagLine) continue;
      const key = `${gameName.toLowerCase()}#${tagLine.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({
        puuid: item.puuid || externalPuuid(gameName, tagLine),
        gameName,
        tagLine,
        platformId,
        region: opggRegion,
        profileIconId: extractIconFromUrl(item.profile_image_url),
        level: typeof item.level === "number" ? item.level : 0,
        ...(() => {
          const queues = item.league_stats ?? [];
          const isRanked = (q: NonNullable<OpggV3ProfileJson["league_stats"]>[number]) => {
            const tier = normalizeTierName(q.tier_info?.tier);
            return (String(q.game_type ?? "").toUpperCase() === "SOLORANKED" || String(q.game_type ?? "").toUpperCase() === "FLEXRANKED") && tier && tier !== "NONE";
          };
          const ranked = queues.find((q) => String(q.game_type ?? "").toUpperCase() === "SOLORANKED" && isRanked(q))
            ?? queues.find((q) => String(q.game_type ?? "").toUpperCase() === "FLEXRANKED" && isRanked(q));
          const tier = normalizeTierName(ranked?.tier_info?.tier);
          if (!ranked || !tier) return {};
          const division = normalizeDivision(ranked.tier_info?.division, tier);
          return { tier, ...(division ? { division: ROMAN_NUM[division] } : {}) };
        })(),
      });
    }
    return hits.sort((a, b) => b.level - a.level);
  } catch {
    return [];
  }
}

/**
 * Query multiple servers in parallel for Detailed Search (Detaylı Arama),
 * returning all matching accounts sorted by summoner level descending.
 */
export async function searchAcrossRegions(
  query: string,
  platforms: string[],
): Promise<ExternalSearchHit[]> {
  const q = query.trim();
  if (q.length < 2 || !platforms.length) return [];
  const results = await Promise.allSettled(
    platforms.map((p) => searchExternalPlayers(q, p)),
  );
  const out: ExternalSearchHit[] = [];
  const seen = new Set<string>();
  for (const res of results) {
    if (res.status !== "fulfilled") continue;
    for (const hit of res.value) {
      const key = `${hit.platformId}:${hit.gameName.toLowerCase()}#${hit.tagLine.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(hit);
    }
  }
  return out.sort((a, b) => b.level - a.level);
}

const extPastNamesCache = new Map<string, { result: PastNameScanResult; fetchedAt: number }>();

/**
 * Page through OP.GG v3 match history (up to `maxPages * 20` matches) when League
 * is closed (or to supplement SGP) and collect historical Riot IDs & legacy names.
 */
export async function scanExternalPastNames(params: {
  puuid: string;
  platformId: string;
  currentGameName: string;
  currentTagLine: string;
  maxPages?: number;
  maxUggPages?: number;
  onProgress?: (info: PastNameScanResult) => void;
  signal?: AbortSignal;
  /** An earlier scan of this player: each source is only read back to its newest match there. */
  known?: PastNameScanResult;
}): Promise<PastNameScanResult> {
  const {
    puuid,
    platformId,
    currentGameName,
    currentTagLine,
    maxPages = 40,
    maxUggPages = 50,
    onProgress,
    signal,
    known,
  } = params;
  const opggRegion = platformToOpggRegion(platformId);
  const uggRegion = platformToUggRegion(platformId);
  const normPlatform = canonicalPlatform(platformId);
  const opggPuuid = await resolveOpggPuuid(currentGameName, currentTagLine, platformId, puuid);
  const cleanName = currentGameName.trim();
  const cleanTag = currentTagLine.trim();
  if (!opggPuuid && (!cleanName || !cleanTag)) {
    return { scannedGames: 0, names: [], coverage: [] };
  }

  const cacheIdentity = opggPuuid || `${cleanName.toLowerCase()}#${cleanTag.toLowerCase()}`;
  const cacheKey = `${normPlatform}:${cacheIdentity}`;
  const cached = extPastNamesCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 10 * 60_000) {
    return cached.result;
  }

  // Only an unbroken scan: going on from a broken one would leave its gap, or count matches twice.
  const usable = known?.seen && known.coverage.every((c) => c.complete && c.newestTs) ? known : undefined;
  const acc = new Map<string, PastNameRecord>((usable?.seen ?? []).map((r) => [r.name.toLowerCase(), { ...r }]));
  const before = (source: PastNameSource) => usable?.coverage.find((c) => c.source === source);
  const addSeen = (rawName: string, ts: number, source: PastNameSource) => {
    const clean = rawName.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    const prev = acc.get(key);
    if (prev) {
      prev.games += 1;
      prev.sources = mergePastNameSources(prev.sources, [source]);
      if (ts > 0) {
        prev.firstSeen = prev.firstSeen ? Math.min(prev.firstSeen, ts) : ts;
        if (!prev.lastSeen || ts >= prev.lastSeen) {
          prev.lastSeen = ts;
          prev.name = clean;
        }
      }
    } else {
      acc.set(key, {
        name: clean,
        ...(ts > 0 ? { firstSeen: ts, lastSeen: ts } : {}),
        games: 1,
        sources: [source],
      });
    }
  };

  const opggBefore = before("opgg");
  const uggBefore = before("ugg");
  const opggCov: PastNameCoverage = { source: "opgg", scannedGames: 0, reachedEnd: false, ...opggBefore, complete: false };
  const uggCov: PastNameCoverage = { source: "ugg", scannedGames: 0, reachedEnd: false, ...uggBefore, complete: false };
  /** The newest match the earlier scan read: reading stops there. */
  const opggUntil = opggBefore?.newestTs ?? 0;
  const uggUntil = uggBefore?.newestTs ?? 0;
  const noteOldest = (cov: PastNameCoverage, ts: number) => {
    if (ts > 0 && (!cov.oldestTs || ts < cov.oldestTs)) cov.oldestTs = ts;
    if (ts > (cov.newestTs ?? 0)) cov.newestTs = ts;
  };
  const buildResult = (): PastNameScanResult => ({
    scannedGames: Math.max(opggCov.scannedGames, uggCov.scannedGames),
    names: normalizePastNameRecords(acc, currentGameName, currentTagLine),
    coverage: [opggCov, uggCov].filter((c) => c.scannedGames > 0).map((c) => ({ ...c })),
    seen: [...acc.values()],
  });
  const emitProgress = () => {
    onProgress?.(buildResult());
  };

  const scanOpgg = async () => {
    if (!opggPuuid) return;
    const seenOpggIds = new Set<string>();
    let endedAt: string | undefined;

    for (let page = 0; page < maxPages; page++) {
      if (signal?.aborted) return;
      let raw: unknown;
      try {
        raw = await invoke<unknown>("opgg_v3_games", {
          region: opggRegion,
          puuid: opggPuuid,
          limit: 20,
          ...(endedAt ? { endedAt } : {}),
        });
      } catch {
        return;
      }
      if (!Array.isArray(raw) || raw.length === 0) {
        opggCov.reachedEnd = true;
        break;
      }

      let nextCursor: string | undefined;
      let addedInPage = 0;
      let reachedKnown = false;
      for (const gh of raw as OpggV3GameJson[]) {
        if (!gh?.id || !gh.created_at) continue;
        nextCursor = gh.created_at;
        const gid = String(gh.id);
        if (seenOpggIds.has(gid)) continue;
        seenOpggIds.add(gid);
        const ts = Date.parse(gh.created_at);
        if (ts <= opggUntil) {
          reachedKnown = true;
          continue;
        }
        addedInPage += 1;

        opggCov.scannedGames += 1;
        const me = (gh.participants ?? []).find((p) => p.summoner?.puuid === opggPuuid);
        if (!me?.summoner) continue;

        const rName = me.summoner.game_name?.trim() || "";
        const rTag = me.summoner.tagline?.trim() || "";
        const sName = me.summoner.name?.trim() || "";
        const safeTs = Number.isFinite(ts) && ts > 0 ? ts : 0;

        noteOldest(opggCov, safeTs);
        if (rName) addSeen(rTag ? `${rName}#${rTag}` : rName, safeTs, "opgg");
        if (sName && sName.toLowerCase() !== rName.toLowerCase() && isLegacyNameTime(safeTs)) addSeen(sName, safeTs, "opgg");
      }

      emitProgress();
      if (reachedKnown) break;

      if (addedInPage === 0 || !nextCursor || nextCursor === endedAt) {
        opggCov.reachedEnd = true;
        break;
      }
      endedAt = nextCursor;
    }
    opggCov.complete = true;
  };

  const scanUgg = async () => {
    if (!cleanName || !cleanTag) return;
    const seenUggIds = new Set<number>();

    for (let page = 1; page <= maxUggPages; page++) {
      if (signal?.aborted) return;
      let res: UggMatchesResponse;
      try {
        res = await fetchUggMatchesPage(uggRegion, cleanName, cleanTag, page);
      } catch {
        return;
      }
      const arr = res?.matchSummaries ?? [];
      if (!arr.length) {
        uggCov.reachedEnd = true;
        break;
      }

      let addedInPage = 0;
      let reachedKnown = false;
      for (const m of arr) {
        if (!m?.matchId) continue;
        if (seenUggIds.has(m.matchId)) continue;
        seenUggIds.add(m.matchId);
        const matchTs = Number.isFinite(m.matchCreationTime) && m.matchCreationTime > 0 ? m.matchCreationTime : 0;
        if (matchTs > 0 && matchTs <= uggUntil) {
          reachedKnown = true;
          continue;
        }
        addedInPage += 1;
        uggCov.scannedGames += 1;
        noteOldest(uggCov, matchTs);

        if (!m.championId) continue;
        const hits = [...(m.teamA ?? []), ...(m.teamB ?? [])].filter((p) => p.championId === m.championId);
        if (hits.length === 1) {
          const hit = hits[0]!;
          const rName = hit.riotUserName?.trim() || "";
          const rTag = hit.riotTagLine?.trim() || "";
          if (rName) addSeen(rTag ? `${rName}#${rTag}` : rName, matchTs, "ugg");
        }
      }

      emitProgress();
      if (reachedKnown) break;

      if (res?.finishedMatchSummaries === true || addedInPage === 0) {
        uggCov.reachedEnd = true;
        break;
      }
    }
    uggCov.complete = true;
  };

  await Promise.allSettled([scanOpgg(), scanUgg()]);

  const result = buildResult();
  if (!signal?.aborted && result.scannedGames > 0) {
    extPastNamesCache.set(cacheKey, { result, fetchedAt: Date.now() });
  }
  return result;
}
