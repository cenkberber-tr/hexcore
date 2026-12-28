// The ranked news Riot leaves for you (/lol-ranked/v1/notifications): promotions, demotions, LP
// lost to inactivity or as a penalty, rewards. The client tells them over its own screens, which
// Hexcore covers. Pure: which there are and what they say.
import { formatRank } from "@/lib/format";
import { t, tk } from "@/i18n";

export interface RankedNotification {
  id: number;
  gameId?: number;
  /** How the client tells it: over the whole window (VIGNETTE), in a dialog (MODAL) or a small box (TOAST). */
  displayType?: string;
  notifyReason?: string;
  changeReason?: string;
  queueType?: string;
  tier?: string;
  division?: string;
  leaguePoints?: number;
  leaguePointsDelta?: number;
  timeUntilInactivityStatusChanges?: number;
  afkLpPenaltyAmount?: number;
}

export interface RankedNotice {
  key: string;
  /** Every notification it stands for: all are marked as read with it. */
  ids: number[];
  title: string;
  body: string[];
  /** The emblem to show. */
  tier: string | null;
  mood: "good" | "bad";
}

const QUEUES: Record<string, string> = { RANKED_SOLO_5x5: tk("Solo / Duo"), RANKED_FLEX_SR: tk("Flex 5v5"), RANKED_PREMADE_5x5: tk("5v5") };

type Kind = "promoted" | "placed" | "demoted" | "decay-demoted" | "decay" | "decay-soon" | "penalty" | "reward";

function kindOf(n: RankedNotification): Kind | null {
  switch (n.notifyReason) {
    case "LEAGUE_PROMOTED":
      return "promoted";
    case "COMPLETED_PROVISIONALS":
    case "LEAGUE_SEEDED":
      return "placed";
    case "LEAGUE_DEMOTED":
      return n.changeReason === "INACTIVITY" ? "decay-demoted" : "demoted";
    case "LEAGUE_DECAY_WARNING":
      return "decay-soon";
    case "LEAGUE_REWARD":
      return "reward";
  }
  if (n.changeReason === "INACTIVITY") return "decay";
  return (n.afkLpPenaltyAmount ?? 0) < 0 ? "penalty" : null;
}

function say(kind: Kind, n: RankedNotification, lost: number): Pick<RankedNotice, "title" | "body"> {
  const queue = t(QUEUES[n.queueType!]!);
  const rank = formatRank(n.tier ?? "", n.division ?? "NA");
  const lp = n.leaguePoints ?? 0;
  switch (kind) {
    case "promoted":
      return { title: t("Promoted to {rank}", { rank }), body: [t("Congratulations! You went up in Ranked {queue}.", { queue })] };
    case "placed":
      return { title: t("Placements complete: {rank}", { rank }), body: [t("Congratulations on finishing your Ranked {queue} placements. You start with {lp} LP.", { queue, lp })] };
    case "demoted":
      return { title: t("Demoted to {rank}", { rank }), body: [t("You went down in Ranked {queue}. You now have {lp} LP.", { queue, lp })] };
    case "decay-demoted":
      return { title: t("You've been demoted"), body: [t("You were inactive in Ranked {queue} and dropped to {rank}. Playing a ranked game prevents this.", { queue, rank })] };
    case "decay":
      return {
        title: t("Ranked decay"),
        body: [
          lost > 0 ? t("You lost {n} LP for inactivity in Ranked {queue}.", { n: lost, queue }) : t("You lost LP for inactivity in Ranked {queue}.", { queue }),
          t("Play a ranked game within 24 hours, or you lose more and may be demoted."),
        ],
      };
    case "decay-soon": {
      const days = Math.max(1, Math.ceil((n.timeUntilInactivityStatusChanges ?? 0) / 86_400_000));
      return { title: t("You're about to lose LP"), body: [t("Play a game in Ranked {queue} within {n} days, or you start losing LP for inactivity.", { queue, n: days })] };
    }
    case "penalty":
      return { title: t("Ranked LP penalty"), body: [t("You left a recent game or were away from it, and lost {n} LP in Ranked {queue}.", { n: Math.abs(n.afkLpPenaltyAmount ?? 0), queue })] };
    case "reward":
      return { title: t("Ranked reward"), body: [t("You earned a new reward in Ranked {queue}. Look for it in your collection.", { queue })] };
  }
}

/** Told over the whole window (lib/celebrations), not in the dialog. */
export const isRankCelebration = (n: RankedNotification) => n.displayType === "VIGNETTE" && (n.notifyReason === "LEAGUE_PROMOTED" || n.notifyReason === "COMPLETED_PROVISIONALS") && !!QUEUES[n.queueType ?? ""] && !!n.tier && n.tier !== "NONE";
export const rankedQueueName = (queueType: string) => t(QUEUES[queueType] ?? "Ranked");

/** The notices to tell, oldest first; the same news about one queue is told once. */
export function rankedNotices(list: RankedNotification[] | null | undefined): RankedNotice[] {
  const groups = new Map<string, { kind: Kind; items: RankedNotification[] }>();
  for (const n of Array.isArray(list) ? list : []) {
    const kind = kindOf(n);
    if (!kind || !QUEUES[n.queueType ?? ""] || isRankCelebration(n)) continue;
    const key = `${kind}-${n.queueType}`;
    const g = groups.get(key);
    if (g) g.items.push(n);
    else groups.set(key, { kind, items: [n] });
  }
  return [...groups.values()].map(({ kind, items }) => {
    // The newest says where you stand now.
    const now = items[items.length - 1]!;
    const lost = items.reduce((sum, n) => sum + Math.max(0, -(n.leaguePointsDelta ?? 0)), 0);
    const ids = items.map((n) => n.id);
    return { key: `${kind}-${ids.join("-")}`, ids, ...say(kind, now, lost), tier: now.tier && now.tier !== "NONE" ? now.tier : null, mood: kind === "promoted" || kind === "placed" || kind === "reward" ? "good" : "bad" };
  });
}

/** Days left in the season when it is time to say so (the last two weeks), else null. */
export function seasonEndingIn(end: number | undefined, now: number): number | null {
  if (!end) return null;
  const days = Math.ceil((end - now) / 86_400_000);
  return days > 0 && days <= 14 ? days : null;
}

/** Seasonal challenges leave with the year's last season: worth a word 45 days before, as in the client. */
export function challengesRetire(season: { seasonStart: number; seasonEnd: number; metadata?: { currentSplit?: number; totalSplit?: number } } | null | undefined, now: number): { year: number; date: number } | null {
  if (!season?.seasonEnd || season.metadata?.currentSplit !== season.metadata?.totalSplit) return null;
  const days = (season.seasonEnd - now) / 86_400_000;
  return days > 0 && days <= 45 ? { year: new Date(season.seasonStart).getFullYear(), date: season.seasonEnd } : null;
}
