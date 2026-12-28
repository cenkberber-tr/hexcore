// Ranks as numbers and short names, for the rank card and the chart.
import { isRanked } from "@/lib/format";

export const TIER_ORDER = [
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
export const TIER_COLOR: Record<string, string> = {
  CHALLENGER: "#f5d68a",
  GRANDMASTER: "#e85d5d",
  MASTER: "#c98fff",
  DIAMOND: "#5caeff",
  EMERALD: "#4ec990",
  PLATINUM: "#4dc6d6",
  GOLD: "#c8aa6e",
  SILVER: "#a0a8b0",
  BRONZE: "#c7845e",
  IRON: "#7a7d82",
};
const DIV_INDEX: Record<string, number> = {
  IV: 0,
  "4": 0,
  III: 1,
  "3": 1,
  II: 2,
  "2": 2,
  I: 3,
  "1": 3,
};
const TIER_SHORT_EN: Record<string, string> = {
  IRON: "I",
  BRONZE: "B",
  SILVER: "S",
  GOLD: "G",
  PLATINUM: "P",
  EMERALD: "E",
  DIAMOND: "D",
  MASTER: "M",
  GRANDMASTER: "GM",
  CHALLENGER: "C",
};
const TIER_SHORT_TR: Record<string, string> = {
  IRON: "Dm",
  BRONZE: "Br",
  SILVER: "Gm",
  GOLD: "Al",
  PLATINUM: "Pl",
  EMERALD: "Zm",
  DIAMOND: "El",
  MASTER: "Us",
  GRANDMASTER: "Üs",
  CHALLENGER: "Şm",
};
const DIV_NUM: Record<number, string> = { 0: "4", 1: "3", 2: "2", 3: "1" };
export function shortTierCode(tier: string, lang: string): string {
  const up = tier.toUpperCase();
  const table = lang === "tr" ? TIER_SHORT_TR : TIER_SHORT_EN;
  return table[up] ?? up[0] ?? "";
}
export function rankScore(tier: string, division: string, lp: number, continuousApex = false): number {
  const tIdx = TIER_ORDER.indexOf(tier.toUpperCase() as (typeof TIER_ORDER)[number]);
  if (tIdx < 0) return 0;
  const clampedLp = Math.max(0, lp || 0);
  if (tIdx >= 7) {
    if (continuousApex) {
      // Master+ shares a single continuous LP ladder in intra-season curves.
      return 7 * 400 + clampedLp;
    }
    // Cross-season: preserve Master / Grandmaster / Challenger separation.
    return tIdx * 400 + Math.min(350, clampedLp * 0.25);
  }
  const divIdx = DIV_INDEX[division.toUpperCase()] ?? 0;
  return tIdx * 400 + divIdx * 100 + Math.min(100, clampedLp);
}
export function shortRankAtScore(score: number, lang: string): string {
  if (score >= 2800) {
    const lp = Math.round(score - 2800);
    return `${shortTierCode("MASTER", lang)} ${lp}`;
  }
  const tIdx = Math.min(6, Math.max(0, Math.floor(score / 400)));
  const rem = Math.max(0, score - tIdx * 400);
  const divIdx = Math.min(3, Math.floor(rem / 100));
  const lpRem = Math.round(rem % 100);
  const tier = TIER_ORDER[tIdx]!;
  const code = shortTierCode(tier, lang);
  return lpRem === 0 ? `${code}${DIV_NUM[divIdx] ?? ""}` : `${code}${DIV_NUM[divIdx] ?? ""}·${lpRem}`;
}
const DIVISION_ORDER = ["IV", "III", "II", "I"] as const;
/** The rank one step up from `tier`/`division` (null at Master and above). */
export function nextDivision(tier: string, division: string): { tier: string; division: string } | null {
  const up = tier.toUpperCase();
  const tIdx = TIER_ORDER.indexOf(up as (typeof TIER_ORDER)[number]);
  if (tIdx < 0 || tIdx >= 7) return null;
  const dIdx = DIVISION_ORDER.indexOf(division.toUpperCase() as (typeof DIVISION_ORDER)[number]);
  if (dIdx < 0) return null;
  if (dIdx < 3) return { tier: up, division: DIVISION_ORDER[dIdx + 1]! };
  return { tier: TIER_ORDER[tIdx + 1]!, division: tIdx + 1 >= 7 ? "I" : "IV" };
}
export function pickHigherRank(
  a: { tier: string; division: string; lp: number; color: string } | null,
  b: { tier: string; division: string; lp: number; color?: string } | null | undefined,
  continuousApex: boolean,
): { tier: string; division: string; lp: number; color: string } | null {
  if (!b || !isRanked(b.tier)) return a;
  const bColor = b.color ?? TIER_COLOR[b.tier.toUpperCase()] ?? "#c8aa6e";
  if (!a) return { tier: b.tier, division: b.division, lp: b.lp, color: bColor };
  const sA = rankScore(a.tier, a.division, a.lp, continuousApex);
  const sB = rankScore(b.tier, b.division, b.lp, continuousApex);
  if (sB > sA || (sB === sA && (b.lp || 0) > (a.lp || 0))) {
    return { tier: b.tier, division: b.division, lp: b.lp, color: bColor };
  }
  return a;
}
