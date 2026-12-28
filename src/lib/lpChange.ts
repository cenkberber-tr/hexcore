// What a ranked game did to your rank, from the client's own notification. It says the same as
// the client's end-of-game screen: the LP won or lost, a promotion or demotion, and why a loss
// cost less (or a game cost more) than usual.
import { formatRank, isRanked } from "@/lib/format";
import { t } from "@/i18n";

/** `/lol-ranked/v1/current-lp-change-notification`, the fields used here. */
export interface LpNotification {
  gameId?: number;
  notifyReason?: string;
  tier?: string;
  division?: string;
  leaguePoints?: number;
  leaguePointsDelta?: number;
  provisionalGamesRemaining?: number;
  consolationLpUsed?: number;
  afkLpPenaltyAmount?: number;
  /** Set when the Aegis of Valor doubled a win or saved a loss. */
  lpBonusAppliedReason?: string;
}

export interface LpChange {
  headline: string;
  tone: "up" | "down" | "even";
  /** The rank after the game; null during placements, before there is one. */
  tier: string | null;
  rank: string;
  /** LP after the game, and before it where that is the same division's count. */
  points: number | null;
  from: number | null;
  note: string | null;
  /** The screen's title when your rank changed, in place of Victory or Defeat. */
  tagline: string | null;
  /** Promoted or demoted: the new rank matters more than the LP. */
  moved: boolean;
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n} LP`;

/** The change to show for this game; null when the notification is missing or about another game. */
export function lpChange(n: LpNotification | null | undefined, game: { gameId: number; won: boolean; lossPrevented?: boolean }): LpChange | null {
  if (!n || typeof n !== "object" || n.gameId !== game.gameId) return null;
  const placements = n.provisionalGamesRemaining ?? 0;
  const placed = isRanked(n.tier);
  if (!placed && placements <= 0) return null;
  const delta = n.leaguePointsDelta ?? 0;
  const points = placed ? (n.leaguePoints ?? 0) : null;
  const moved = placements > 0 ? null : n.notifyReason === "LEAGUE_PROMOTED" ? "up" : n.notifyReason === "LEAGUE_DEMOTED" ? "down" : null;

  const rank = placed ? formatRank(n.tier!, n.division ?? "NA") : t("Placement games");
  const tagline =
    !placed || placements > 0
      ? null
      : n.notifyReason === "LEAGUE_PROMOTED"
        ? t("Promoted to {rank}##endgame", { rank })
        : n.notifyReason === "LEAGUE_DEMOTED"
          ? t("Demoted to {rank}##endgame", { rank })
          : n.notifyReason === "LEAGUE_SEEDED"
            ? t("Placed into {rank}", { rank })
            : null;
  const base = { tier: placed ? n.tier! : null, rank, points, from: null, tagline, moved: !!moved };
  const note =
    placements > 0
      ? t("{n} placement games left", { n: placements })
      : (n.consolationLpUsed ?? 0) > 0
        ? t("Loss mitigated ({lp})", { lp: signed(n.consolationLpUsed!) })
        : (n.afkLpPenaltyAmount ?? 0) < 0
          ? t("Penalty applied ({lp})", { lp: signed(n.afkLpPenaltyAmount!) })
          : n.lpBonusAppliedReason
            ? game.won
              ? t("LP bonus applied")
              : t("LP protection applied")
            : null;

  // The LP count starts over in a new division, so the difference would say nothing there.
  if (moved) return { ...base, headline: moved === "up" ? t("Promoted") : t("Demoted"), tone: moved, note };
  if (game.lossPrevented) return { ...base, headline: t("Loss prevented"), tone: "even", note };
  if (delta === 0) return { ...base, headline: placements > 0 ? (game.won ? t("Victory") : t("Defeat")) : signed(0), tone: placements > 0 ? (game.won ? "up" : "down") : "even", note };
  return { ...base, headline: signed(delta), tone: delta > 0 ? "up" : "down", from: points === null ? null : Math.max(0, points - delta), note };
}
