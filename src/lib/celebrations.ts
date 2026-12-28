// The level-ups the client celebrates over its own screens, which Hexcore covers: champion mastery
// (/lol-champion-mastery/v1/notifications), overall challenge level (/lol-challenges/v1/notifications)
// honor (/lol-honor-v2/v1/level-change-notifications) and a new rank (/lol-ranked/v1/notifications).
// Pure: which there are, what they say, when.
import { formatRank } from "@/lib/format";
import { isRankCelebration, rankedQueueName, type RankedNotification } from "@/lib/rankedNotices";
import { t } from "@/i18n";

export interface MasteryNotice {
  gameId?: number;
  championId?: number;
  championLevel?: number;
  championLevelUp?: boolean;
}
interface CategoryNotice {
  currentLevel?: string;
  previousLevel?: string;
}
export interface ChallengeNotice {
  id: number;
  level?: string;
  displayType?: string;
  categoryChallenges?: Record<string, CategoryNotice>;
}
export interface HonorMail {
  mailId: string;
  message: string;
}

/** The challenge categories round the crystal, by the client's ids. */
export const CATEGORY_IDS = { imagination: 1, expertise: 2, veterancy: 3, teamwork: 4, collection: 5 } as const;
export type Category = keyof typeof CATEGORY_IDS;

export interface MasteryUp {
  kind: "mastery";
  key: string;
  championId: number;
  level: number;
}
export interface ChallengeUp {
  kind: "challenge";
  key: string;
  id: number;
  /** "GOLD", as the client names levels. */
  level: string;
  tiles: Record<Category, { from: string; to: string }>;
}
export interface HonorUp {
  kind: "honor";
  key: string;
  mailId: string;
  scene: "unlock" | "levelup" | "checkpoint";
  level: number;
  checkpoint: number;
  title: string;
  body: string;
  /** Level 5's words under the emblem. */
  emblem?: { title: string; body: string };
}
/** Honor news the client tells in a small box, not a celebration. */
export interface HonorNote {
  kind: "note";
  key: string;
  mailId: string;
  title: string;
  body: string;
}
export interface RankUp {
  kind: "ranked";
  key: string;
  id: number;
  tier: string;
  /** The tier the crest changes from; null after placements. */
  from: string | null;
  /** Seconds until the name comes in under the crest. */
  nameAt: number;
  title: string;
  body: string;
}
export type Celebration = MasteryUp | ChallengeUp | HonorUp | HonorNote | RankUp;

const RANKS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
const NAME_AT_TIER: Record<string, number> = { BRONZE: 5.1, SILVER: 5, GOLD: 5.3, PLATINUM: 5.3, DIAMOND: 5, MASTER: 6.1, GRANDMASTER: 6.2, CHALLENGER: 7 };
const NAME_AT_PLACED: Record<string, number> = { IRON: 4, BRONZE: 5.1, DIAMOND: 4.7 };

/** A new rank, or the first one after placements. */
export function rankUps(list: RankedNotification[] | undefined | null): RankUp[] {
  if (!Array.isArray(list)) return [];
  return list.filter(isRankCelebration).map((n) => {
    const tier = n.tier!.toUpperCase();
    const division = n.division ?? "NA";
    const at = RANKS.indexOf(tier);
    const placed = n.notifyReason === "COMPLETED_PROVISIONALS";
    const newTier = at >= RANKS.indexOf("MASTER") || division === "IV";
    const queue = rankedQueueName(n.queueType!);
    const rank = formatRank(tier, division);
    return {
      kind: "ranked",
      // Ids start again with every sign-in.
      key: `ranked:${n.gameId ?? 0}:${n.queueType}:${tier}:${division}`,
      id: n.id,
      tier,
      from: placed ? null : newTier ? RANKS[Math.max(0, at - 1)]! : tier,
      nameAt: placed ? (NAME_AT_PLACED[tier] ?? 4.3) : newTier ? (NAME_AT_TIER[tier] ?? 5) : 4.4,
      title: placed ? t("Placements complete: {rank}", { rank: `${rank} ${n.leaguePoints ?? 0} LP` }) : t("Promoted to {rank}", { rank }),
      body: placed ? t("Congratulations on completing your Ranked {queue} placements.", { queue }) : t("Ranked {queue}", { queue }),
    };
  });
}

export function masteryUp(n: MasteryNotice | undefined | null): MasteryUp | null {
  if (!n?.championLevelUp || !n.gameId || !n.championId || (n.championLevel ?? 0) <= 1) return null;
  return { kind: "mastery", key: `mastery:${n.gameId}`, championId: n.championId, level: n.championLevel! };
}

export function challengeUps(list: ChallengeNotice[] | undefined | null): ChallengeUp[] {
  if (!Array.isArray(list)) return [];
  const real = (v: string | undefined) => (v && v !== "NONE" ? v.toUpperCase() : null);
  return list.flatMap((n) => {
    const level = real(n.level);
    if (n.displayType !== "VIGNETTE" || !level) return [];
    const tile = (id: number) => {
      const c = n.categoryChallenges?.[id];
      const to = real(c?.currentLevel) ?? "IRON";
      return { from: real(c?.previousLevel) ?? to, to };
    };
    const tiles = Object.fromEntries(Object.entries(CATEGORY_IDS).map(([name, id]) => [name, tile(id)])) as ChallengeUp["tiles"];
    return [{ kind: "challenge" as const, key: `challenge:${n.id}`, id: n.id, level, tiles }];
  });
}

/** What reaching `level` says; `again` after it was lost. */
function honorLevelText(level: number, again: boolean): string {
  switch (level) {
    case 1:
      return t("You're on your way back to honorable standing.");
    case 2:
      return again ? t("You made it back to level 2. You're on your way to more loot and better rewards.") : "";
    case 3:
      return again ? t("You're back to level 3! You can earn loading screen flairs again.") : t("Play well, play nice, and play fair to maintain your good standing.");
    case 4:
      return again ? t("Welcome back to level 4! Your flair got an upgrade and so did your rewards!") : t("You're consistently positive, respectful, and collaborate effectively with your team.");
    default:
      return "";
  }
}

interface HonorChange {
  actionType?: string;
  currentState?: { level?: number; checkpoint?: number };
}

/** One honor message; null when it is nothing the client shows. */
export function honorNews(mail: HonorMail): HonorUp | HonorNote | null {
  let change: HonorChange | null;
  try {
    change = JSON.parse(mail.message) as HonorChange | null;
  } catch {
    return null;
  }
  const level = change?.currentState?.level;
  const action = change?.actionType;
  if (typeof level !== "number" || level < 0 || level > 5 || !action) return null;
  const checkpoint = Math.max(0, change?.currentState?.checkpoint ?? 0);
  const base = { key: `honor:${mail.mailId}`, mailId: mail.mailId };
  const note = (title: string, body: string): HonorNote => ({ kind: "note", ...base, title, body });
  const up = (scene: HonorUp["scene"], title: string, body: string, emblem?: HonorUp["emblem"]): HonorUp => ({ kind: "honor", ...base, scene, level, checkpoint, title, body, emblem });

  switch (action) {
    case "DEMOTION":
      return note(t("Honor level"), t("Your honor level has dropped to {n}. You can raise it again by coordinating with teammates or receiving honor votes.", { n: level }));
    case "DEMOTION_WARNING":
      return note(t("Honor level"), t("Your honor is dipping a bit. Continue to coordinate with your teammates and receive honor votes to maintain your current level."));
    case "REDEMPTION_COMPLETE":
      return note(t("Honor restriction removed"), t("You're no longer honor restricted and your level reflects your recent behavior."));
    case "REWARDS_UNLOCKED":
      if (level === 0) return up("unlock", t("Honor unlocked"), t("You can finally level up in Honor again. Be careful, you'll be back here pretty fast with dishonorable behavior."));
      if (level === 1) return up("unlock", t("Rewards unlocked"), t("You can unlock loot and Honor rewards again. Stay cool."));
      return null;
    case "LEVEL_UP":
    case "RECLIMB_LEVEL_UP": {
      const again = action === "RECLIMB_LEVEL_UP";
      if (level < (again ? 1 : 2)) return null;
      const title = t("Welcome to Honor {n}!", { n: level });
      if (level < 5) return up("levelup", title, honorLevelText(level, again));
      const emblem = again
        ? { title: t("You're back to the highest honor level"), body: t("You've unlocked the best rewards.") }
        : { title: t("You represent a rare class of players who make games fun."), body: t("Thank you for fostering a welcoming and supportive environment. <3") };
      return up("levelup", title, "", emblem);
    }
    case "CHECKPOINT_REACHED":
    case "RECLIMB_CHECKPOINT_REACHED": {
      const title = t("Checkpoint reached");
      if (level === 5) return action === "CHECKPOINT_REACHED" ? note(title, t("Nice job!")) : null;
      const body = checkpoint >= 3 ? t("You've reached the last checkpoint before Honor level {n}.", { n: level + 1 }) : t("You've reached checkpoint {c} of 3 in Honor level {n}.", { c: checkpoint, n: level });
      if (level < 2) return action === "RECLIMB_CHECKPOINT_REACHED" ? note(title, body) : null;
      return up("checkpoint", title, body);
    }
    default:
      return null;
  }
}

/** Where the client shows each; everywhere else it waits. */
const PHASES: Record<Celebration["kind"], readonly string[]> = {
  mastery: ["None", "Lobby", "Matchmaking", "EndOfGame"],
  challenge: ["None", "Lobby", "Matchmaking"],
  honor: ["None", "Lobby", "EndOfGame"],
  note: ["None", "Lobby", "EndOfGame"],
  ranked: ["None", "Lobby", "Matchmaking", "EndOfGame"],
};
/** The step before the end of game in which the client waits until a new rank was seen. */
export const RANKED_STEP = "ranked-celebration";
export const canShow = (kind: Celebration["kind"], phase: string | null | undefined, step?: string) =>
  !!phase && (PHASES[kind].includes(phase) || (kind === "ranked" && phase === "PreEndOfGame" && step === RANKED_STEP));

/** The client's vignette sizes: how far its top and bottom banners reach into the window. */
export function bannerHeight(c: Celebration): number {
  if (c.kind !== "honor") return 104;
  if (c.level === 4 || (c.level === 5 && c.checkpoint > 0)) return 137;
  return c.level === 5 ? 104 : 195;
}

/** The mastery video's words come in when its crest has changed (seconds, by the level before). */
const MASTERY_TEXT_AT: Record<number, number> = { 1: 6, 2: 4, 3: 6, 4: 6, 5: 6, 6: 6.6, 7: 6, 8: 9, 9: 9.4, 10: 4.2 };
export function masteryScene(level: number) {
  const before = Math.min(Math.max(level - 1, 1), 10);
  // From 10 on the crest no longer changes, so the numbers are drawn over it.
  return { video: before, textAt: MASTERY_TEXT_AT[before]!, plateBefore: level > 10 ? level - 1 : null, plateAfter: level >= 10 ? level : null, plateAt: before === 9 ? 9.4 : 3.2 };
}
