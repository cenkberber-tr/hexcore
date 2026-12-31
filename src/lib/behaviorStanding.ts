// The client's Behavior Standing panel (its honor-panel): which penalties and rewards it lists.
// The rules, order and texts are the client's own.
import { tk } from "@/i18n";

/** /lol-summoner-profiles/v1/get-honor-view */
export interface HonorView {
  honorLevel?: number;
  /** Set while the level is held down for a time. */
  checkpoint?: number;
}

export interface Restriction {
  restrictionType: string;
  /** How long the penalty itself is (a queue delay's minutes). */
  restrictionsMillis?: number;
  expirationData?: { expirationMillis?: number; redemptions?: { redemptionCountRemaining?: number }[] };
}

/** /lol-summoner-profiles/v1/get-restriction-view */
export interface RestrictionView {
  restrictions?: Restriction[];
}

interface RestrictionKind {
  key: string;
  type?: string;
  icon: string;
  title: string;
  text: string;
  /** What lifts it when the client doesn't say: games, time, or a higher honor level. */
  source: "game" | "event" | "honor";
  /** In force for everyone under this honor level. */
  below?: number;
}

/** In the order the panel lists them. */
export const RESTRICTIONS: RestrictionKind[] = [
  { key: "honor_downgrade", type: "REPUTATION_LIMIT", icon: "honor-downgrade", source: "game", title: tk("Honor Downgrade"), text: tk("Your Honor level has been temporarily reduced and related privileges revoked") },
  { key: "ranked_suspension", type: "RANKED_RESTRICTION", icon: "ranked-suspension", source: "honor", title: tk("Ranked Suspension"), text: tk("You are unable to play ranked queues") },
  { key: "queue_lock", type: "QUEUE_LOCKOUT", icon: "queue-lock", source: "event", title: tk("Queue Lock"), text: tk("You cannot queue for games") },
  { key: "queue_delay", type: "QUEUE_DELAY", icon: "queue-delay", source: "game", title: tk("Queue Delay"), text: tk("You must wait before entering a queue") },
  { key: "chat_restriction", type: "TEXT_CHAT_RESTRICTION", icon: "chat-restriction", source: "event", title: tk("Chat Restriction"), text: tk("You can send only a limited number of in-game messages") },
  { key: "ping_restriction", type: "ALL_PINGS_RESTRICTION", icon: "ping-restriction", source: "event", title: tk("Ping Restriction"), text: tk("You can use only a limited number of in-game pings") },
  { key: "gameflow_chat_locked", icon: "chat-restriction", source: "honor", below: 2, title: tk("Gameflow Chat Locked"), text: tk("You cannot use chat in champion select, during games, or in post-game.") },
  { key: "gameflow_voice_locked", type: "TEAM_VOICE_LOCKOUT", icon: "voice-restriction", source: "event", title: tk("Team Voice Locked"), text: tk("You can not join Team Voice Chat") },
  { key: "voice_chat_muted", type: "VOICE_CHAT_MUTED", icon: "voice-restriction", source: "honor", below: 3, title: tk("Team Voice Muted"), text: tk("You can not speak in Team Voice Chat") },
];

export interface Reward {
  key: string;
  icon: string;
  title: string;
  level: number;
  /** Kept at higher levels too; the others belong to their level alone. */
  andUp?: boolean;
}

const REWARDS: Reward[] = [
  { key: "ultra_pass_xp_drops", icon: "pass-xp-drops", title: tk("ULTRA Pass XP Drops"), level: 5 },
  { key: "honor_skins_unlocked", icon: "honor-skins", title: tk("Honor Skins Unlocked"), level: 5 },
  { key: "honor_recall", icon: "honor-recall", title: tk("Honor Recall"), level: 5 },
  { key: "mega_pass_xp_drops", icon: "pass-xp-drops", title: tk("MEGA Pass XP Drops"), level: 4 },
  { key: "pass_xp_drops", icon: "pass-xp-drops", title: tk("Pass XP Drops"), level: 3 },
  { key: "ranked_rewards", icon: "ranked-rewards", title: tk("Ranked Rewards"), level: 3, andUp: true },
];

export const rewardsAt = (level: number): Reward[] => REWARDS.filter((r) => (r.andUp ? level >= r.level : level === r.level));

export interface RestrictionRow {
  kind: RestrictionKind;
  source: "game" | "event" | "honor";
  /** Games left to play without incident. */
  games: number;
  /** Until it ends, in ms. */
  left: number;
  /** The honor level that lifts it. */
  needs: number;
  /** The penalty's own length, in ms. */
  length: number;
}

const gamesLeft = (r: Restriction) => {
  const all = r.expirationData?.redemptions ?? [];
  return Math.max(0, (all.find((x) => (x.redemptionCountRemaining ?? 0) > 0) ?? all[0])?.redemptionCountRemaining ?? 0);
};

/** Still in force: its time isn't over, or games are left to play. */
function active(r: Restriction, now: number): boolean {
  const ends = r.expirationData?.expirationMillis ?? 0;
  if (ends > 0) return ends > now;
  return !r.expirationData?.redemptions?.length || gamesLeft(r) > 0;
}

export function restrictionRows(level: number, restrictions: Restriction[], now: number): RestrictionRow[] {
  const rows: RestrictionRow[] = [];
  for (const kind of RESTRICTIONS) {
    if (level > 0 && kind.below && level < kind.below) {
      rows.push({ kind, source: "honor", games: 0, left: 0, needs: kind.below, length: 0 });
      continue;
    }
    const r = kind.type ? restrictions.find((x) => x.restrictionType === kind.type && active(x, now)) : undefined;
    if (!r) continue;
    const ends = r.expirationData?.expirationMillis ?? 0;
    const games = gamesLeft(r);
    const source = ends > 0 ? "event" : games > 0 ? "game" : kind.source;
    rows.push({ kind, source, games, left: ends > 0 ? ends - now : 0, needs: source === "honor" ? Math.min(5, level + 1) : 0, length: r.restrictionsMillis ?? 0 });
  }
  return rows;
}

/** A span as the client counts it: rounded up to a minute, its empty parts left out. */
export function spanParts(ms: number, most = 2): { unit: "d" | "h" | "m"; n: number }[] {
  const total = Math.max(1, Math.ceil(ms / 60_000));
  const parts = [
    { unit: "d" as const, n: Math.floor(total / 1440) },
    { unit: "h" as const, n: Math.floor((total % 1440) / 60) },
    { unit: "m" as const, n: total % 60 },
  ].filter((p) => p.n > 0);
  return parts.slice(0, most);
}

/** The box over the friends list (the client's lol-social-restriction-banner): one pill for each kind, in its order. */
const PILLS: { icon: string; title: string; types: string[] }[] = [
  { icon: "honor-downgrade", title: tk("Honor Downgrade"), types: ["REPUTATION_LIMIT"] },
  { icon: "ranked-suspension", title: tk("Ranked Suspension"), types: ["RANKED_RESTRICTION"] },
  { icon: "queue-lock", title: tk("Queue Lock"), types: ["QUEUE_LOCKOUT"] },
  { icon: "queue-delay", title: tk("Queue Delay"), types: ["QUEUE_DELAY"] },
  { icon: "chat-restriction", title: tk("Chat Restriction"), types: ["TEXT_CHAT_RESTRICTION", "DM_RESTRICTION", "HONOR_GAMEFLOW_CHAT_LOCKED"] },
  { icon: "ping-restriction", title: tk("Ping Restriction"), types: ["ALL_PINGS_RESTRICTION"] },
  { icon: "voice-restriction", title: tk("Voice Restriction"), types: ["HONOR_VOICE_CHAT_MUTED", "TEAM_VOICE_LOCKOUT", "VOICE_CHAT_MUTED"] },
];
/** Lifted by an honor level. */
const HONOR_LOCKS: Record<string, number> = { HONOR_GAMEFLOW_CHAT_LOCKED: 2, HONOR_VOICE_CHAT_MUTED: 3 };

export interface PenaltyPill {
  icon: string;
  title: string;
  /** One of these says when it ends; none when the client doesn't. */
  left: number;
  games: number;
  needs: number;
}

export function penaltyPills(restrictions: Restriction[], now: number): PenaltyPill[] {
  // Of two of one kind, the one with a clock, then the one with games.
  const rank = (r: Restriction) => (HONOR_LOCKS[r.restrictionType] ? 2 : (r.expirationData?.expirationMillis ?? 0) > 0 ? 0 : r.expirationData?.redemptions?.length ? 1 : 2);
  return PILLS.flatMap(({ icon, title, types }) => {
    const r = restrictions.filter((x) => types.includes(x.restrictionType) && active(x, now)).sort((a, b) => rank(a) - rank(b))[0];
    if (!r) return [];
    const needs = HONOR_LOCKS[r.restrictionType] ?? 0;
    const ends = needs ? 0 : (r.expirationData?.expirationMillis ?? 0);
    return [{ icon, title, left: ends > 0 ? ends - now : 0, games: needs || ends > 0 ? 0 : gamesLeft(r), needs }];
  });
}

/** A span in its biggest unit alone, rounded up. */
export function spanUnit(ms: number): { unit: "d" | "h" | "m"; n: number } {
  if (ms >= 86_400_000) return { unit: "d", n: Math.ceil(ms / 86_400_000) };
  if (ms >= 3_600_000) return { unit: "h", n: Math.ceil(ms / 3_600_000) };
  return { unit: "m", n: Math.max(1, Math.ceil(ms / 60_000)) };
}

export const SIGNALS: { title: string; signals: { name: string; text: string }[] }[] = [
  {
    title: tk("Play To Win"),
    signals: [
      { name: tk("Intentional Feeding"), text: tk("Deliberately helping the enemy team gain an advantage.") },
      { name: tk("Resource Sabotage"), text: tk("Undermining your team by taking or misusing shared resources.") },
      { name: tk("Reckless Play"), text: tk("Consistently making avoidable decisions that put your team at a disadvantage.") },
      { name: tk("Nonparticipation"), text: tk("Failing to meaningfully contribute to your team's efforts or refusing to play your assigned role") },
      { name: tk("Griefing and Ally Disruption"), text: tk("Actively interfering with teammates' ability to play or succeed.") },
    ],
  },
  {
    title: tk("Play Fair"),
    signals: [
      { name: tk("Cheating"), text: tk("Using unauthorized tools or exploits to gain an unfair advantage.") },
      { name: tk("Rank Manipulation"), text: tk("Artificially altering rank or matchmaking outcomes.") },
    ],
  },
  {
    title: tk("Play With Respect"),
    signals: [
      { name: tk("Spamming"), text: tk("Flooding chat or pings in a way that disrupts communication for your team.") },
      { name: tk("Harassment"), text: tk("Targeting others with unwanted repeated or abusive behavior.") },
      { name: tk("Threats"), text: tk("Expressing intent to harm or intimidate others.") },
    ],
  },
];
