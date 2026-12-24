// What the client's "What is Ranked?" window says about each tier: its season rewards and which of
// its divisions you have passed.
import { t } from "@/i18n";
import { tierName } from "@/lib/format";

export const RANK_TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"] as const;
export type RankTier = (typeof RANK_TIERS)[number];
const DIVISIONS = ["IV", "III", "II", "I"];
/** Ranked wins the Victorious skin asks for. */
const WINS = 15;

export const isApex = (tier: string) => tier === "MASTER" || tier === "GRANDMASTER" || tier === "CHALLENGER";

/** A tier's rewards, the client's order; `strong` is its bright part. */
export function tierRewards(tier: RankTier): { strong?: string; text: string }[] {
  const rank = tierName(tier);
  return [
    { strong: rank, text: t("Banner Skin") },
    { strong: rank, text: t("Border") },
    { strong: t("{n} Ranked Wins: Victorious", { n: WINS }), text: t("Skin") },
    ...(tier === "IRON" ? [] : [{ strong: t("{n} Ranked Wins: Victorious", { n: WINS }), text: t("Chroma") }]),
    ...(tier === "CHALLENGER" ? [{ strong: rank, text: t("Recall") }] : []),
  ];
}

export const yearRewards = () => [t("End of year icon"), t("End of year emote"), t("End of year skin border if you earned 3 Victorious skins")];

export type DivisionMark = "completed" | "current" | "future";

/** The four marks (IV to I) of a tier for someone at `mine`; none for the tiers without divisions. */
export function divisionMarks(tier: RankTier, mine: string | undefined, division: string | undefined): DivisionMark[] {
  if (isApex(tier)) return [];
  const at = RANK_TIERS.indexOf(mine as RankTier);
  const i = RANK_TIERS.indexOf(tier);
  const d = DIVISIONS.indexOf(division ?? "");
  return DIVISIONS.map((_, k) => (at > i ? "completed" : at < i ? "future" : k < d ? "completed" : k === d ? "current" : "future"));
}
