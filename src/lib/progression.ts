// What the end-of-game screen's Progression tab shows: which five challenges get a card, how the
// rest are grouped, and how far the pass, mastery and level rings had come before and after the
// game. The choices and the sums are the client's own (rcp-fe-lol-postgame).
import type { EogBlock, UpdatedChallenge } from "@/lib/postGame";

// ---------------------------------------------------------------------------
// Challenges

/** A finished game's challenge, with what the cards and the hover card add. */
export interface GameChallenge extends UpdatedChallenge {
  category?: string;
  previousValue: number;
  pointsAwarded?: number;
  percentile?: number;
  isApex?: boolean;
  isReverseDirection?: boolean;
  capstoneGroupName?: string;
  parentName?: string;
  gameModes?: string[];
  currentLevelAchievedTime?: number;
  retireTimestamp?: number;
}

/** Each card prefers one category, in this order of slots. */
const SLOT_WEIGHTS: Record<string, number>[] = [
  { TEAMWORK: 10, EXPERTISE: 5, IMAGINATION: 3, VETERANCY: 1 },
  { EXPERTISE: 10, TEAMWORK: 5, IMAGINATION: 3, VETERANCY: 1 },
  { IMAGINATION: 10, EXPERTISE: 5, TEAMWORK: 3, VETERANCY: 1 },
  { VETERANCY: 13, EXPERTISE: 8, TEAMWORK: 5, IMAGINATION: 3 },
  { TEAMWORK: 10, EXPERTISE: 8, IMAGINATION: 6, VETERANCY: 3 },
];
const LEVEL_WEIGHT: Record<string, number> = { NONE: 1, IRON: 2, BRONZE: 3, SILVER: 5, GOLD: 8, PLATINUM: 13, DIAMOND: 21 };
const LEVELS = ["NONE", "IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];

export const upgraded = (c: GameChallenge) => c.currentLevel !== c.previousLevel;
/** How far into its level a challenge is, 0 to 1 (0 where there is no next level). */
export const levelShare = (c: UpdatedChallenge, value = c.currentValue) => {
  const span = c.nextThreshold - c.currentThreshold;
  return span > 0 ? Math.max(0, Math.min(1, (value - c.currentThreshold) / span)) : 0;
};

function score(c: GameChallenge, slot: number): number {
  // Not `levelShare`: in the client a top level without a next one divides by zero, which puts
  // those challenges first. Kept, so the same five cards show.
  const into = (c.currentValue - c.currentThreshold) / (c.nextThreshold - c.currentThreshold);
  const category = SLOT_WEIGHTS[slot]?.[c.category ?? ""] ?? 1;
  return (c.priority || 1) * category * (LEVEL_WEIGHT[c.currentLevel] ?? 1) * (upgraded(c) ? 10 : 1 + (Number.isNaN(into) ? 0 : into));
}

/** The client's answer is an object keyed by number; capstones have no card. */
export const gameChallenges = (raw: Record<string, GameChallenge> | GameChallenge[] | undefined): GameChallenge[] =>
  Object.values(raw ?? {}).filter((c): c is GameChallenge => !!c && typeof c === "object" && "currentLevel" in c && !c.isCapstone);

/** The challenges on the five cards: the best for each slot in turn, none twice. */
export function challengeCards(list: GameChallenge[], count = 5): GameChallenge[] {
  const left = [...list];
  const out: GameChallenge[] = [];
  for (let slot = 0; slot < count && left.length; slot++) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (score(left[i]!, slot) > score(left[best]!, slot)) best = i;
    out.push(...left.splice(best, 1));
  }
  return out;
}

/** The window's two groups: levels gained first, then the rest; highest level first in each. */
export function challengeGroups(list: GameChallenge[]): { upgraded: GameChallenge[]; progressed: GameChallenge[] } {
  const sorted = [...list].sort((a, b) => LEVELS.indexOf(b.currentLevel) - LEVELS.indexOf(a.currentLevel) || levelShare(b) - levelShare(a) || a.id - b.id);
  return { upgraded: sorted.filter(upgraded), progressed: sorted.filter((c) => !upgraded(c)) };
}

/** What the game added, as the client writes it: "+2", or "-2" where lower is better. */
export const challengeGain = (c: GameChallenge, format: (n: number) => string = String) =>
  `${c.isReverseDirection ? "-" : "+"}${format(Math.abs(Math.round((c.currentValue - c.previousValue) * 100) / 100))}`;

/** Grandmaster and Challenger count on past their last level, so the card also shows the total. */
export const showsTotal = (c: GameChallenge) => !!c.isApex && (c.currentLevel === "GRANDMASTER" || c.currentLevel === "CHALLENGER");

export const challengeIcon = (c: UpdatedChallenge): string | undefined => c.levelToIconPath?.[c.currentLevel !== "NONE" ? c.currentLevel : (c.nextLevel ?? "")];

/** The one map a challenge is earned on, or null where it counts on several. */
export function challengeMap(modes: string[] | undefined): "aram" | "classic" | "cherry" | null {
  if (!modes?.length) return null;
  if (modes.every((m) => m === "ARAM" || m.startsWith("KIWI"))) return "aram";
  // Swiftplay is played on Summoner's Rift too.
  if (modes.every((m) => m === "CLASSIC" || m === "SWIFTPLAY")) return "classic";
  if (modes.every((m) => m === "CHERRY")) return "cherry";
  return null;
}

// ---------------------------------------------------------------------------
// The rings

/** A ring's two arcs, in percent: where it stood before the game, and where it stands now. */
export interface Ring {
  from: number;
  to: number;
  levelUp: boolean;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));
/** A level gained starts the ring again from empty. */
const ring = (before: number, now: number, total: number, levelUp: boolean): Ring => {
  const pct = (n: number) => (total > 0 ? clamp((n / total) * 100) : 0);
  return { from: levelUp ? 0 : pct(before), to: pct(now), levelUp };
};

export interface PassBanner {
  trackProgressNextReward?: { currentLevel?: number; currentXP?: number; nextLevelXP?: number; nextReward?: { name?: string; thumbIconPath?: string; state?: string } };
  rewardTrackProgress?: { passProgress?: number };
}

/** The pass ring. `before` is the pass's total at the start of the game. */
export function passRing(banner: PassBanner, before: number): (Ring & { gained: number; level: number; xp: number; next: number }) | null {
  const track = banner.trackProgressNextReward;
  const total = banner.rewardTrackProgress?.passProgress;
  if (!track || total === undefined) return null;
  const level = track.currentLevel ?? 0;
  const xp = track.currentXP ?? 0;
  const next = track.nextLevelXP ?? 0;
  const gained = Math.max(0, total - before);
  return { ...ring(Math.max(0, xp - gained), xp, next, level > 1 && gained > xp), gained, level, xp, next };
}

export interface MasteryUpdate {
  championId: number;
  championLevel: number;
  championLevelUp: boolean;
  championPointsGained: number;
  /** The game passed a season milestone, which gives a Mark of Mastery. */
  championSeasonMilestoneUp?: boolean;
  championPointsSinceLastLevelBeforeGame: number;
  championPointsUntilNextLevelBeforeGame: number;
  championPointsUntilNextLevelAfterGame: number;
  playerGrade?: string;
  tokensEarned?: number;
  markRequiredForNextLevel?: number;
  milestoneGrades?: string[];
  seasonMilestone?: { requireGradeCounts?: Record<string, number> };
  memberGrades?: { puuid: string; championId: number; grade: string }[];
}

/** `/lol-end-of-game/v1/champion-mastery-updates`: the same, under other names and without the milestone. */
export interface EogMastery {
  gameId: number;
  championId: number;
  level: number;
  hasLeveledUp: boolean;
  grade?: string;
  pointsGained: number;
  pointsSinceLastLevelBeforeGame: number;
  pointsUntilNextLevelBeforeGame: number;
  pointsUntilNextLevelAfterGame: number;
  tokensEarned?: number;
  memberGrades?: MasteryUpdate["memberGrades"];
}

/** This game's mastery: the full notice when it is about this game, else what the end-of-game service says. */
export function gameMastery(gameId: number, notice: (MasteryUpdate & { gameId: number }) | null | undefined, eog: EogMastery | null | undefined): MasteryUpdate | undefined {
  if (notice?.gameId === gameId && notice.championLevel) return notice;
  if (eog?.gameId !== gameId || !eog.level) return undefined;
  return {
    championId: eog.championId,
    championLevel: eog.level,
    championLevelUp: eog.hasLeveledUp,
    championPointsGained: eog.pointsGained,
    championPointsSinceLastLevelBeforeGame: eog.pointsSinceLastLevelBeforeGame,
    championPointsUntilNextLevelBeforeGame: eog.pointsUntilNextLevelBeforeGame,
    championPointsUntilNextLevelAfterGame: eog.pointsUntilNextLevelAfterGame,
    playerGrade: eog.grade,
    tokensEarned: eog.tokensEarned,
    memberGrades: eog.memberGrades,
  };
}

export function masteryRing(m: MasteryUpdate): Ring {
  const since = m.championPointsSinceLastLevelBeforeGame;
  if (m.championLevelUp) {
    // What the game gave past the level it finished.
    const spill = Math.max(0, m.championPointsGained - m.championPointsUntilNextLevelBeforeGame);
    return ring(0, spill, spill + Math.max(0, m.championPointsUntilNextLevelAfterGame), true);
  }
  return ring(since, since + m.championPointsGained, since + m.championPointsUntilNextLevelBeforeGame, false);
}

const GRADES = ["D-", "D", "D+", "C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+", "S-", "S", "S+"];

/** The grades the mastery milestone asks for, best first, each with whether a game has met it. */
export function milestoneGrades(m: MasteryUpdate): { letter: string; done: boolean }[] {
  const asked = Object.entries(m.seasonMilestone?.requireGradeCounts ?? {})
    .flatMap(([grade, n]) => Array.from({ length: n }, () => grade))
    .sort((a, b) => GRADES.indexOf(b) - GRADES.indexOf(a));
  const earned = [...(m.milestoneGrades ?? [])].sort((a, b) => GRADES.indexOf(b) - GRADES.indexOf(a));
  return asked
    .map((grade) => {
      const i = earned.findIndex((g) => GRADES.indexOf(g) >= GRADES.indexOf(grade));
      if (i >= 0) earned.splice(i, 1);
      return { letter: grade[0]!, done: i >= 0 };
    })
    .sort((a, b) => Number(b.done) - Number(a.done));
}

/** The summoner level's part of the client's end-of-game block. */
export interface XpBlock {
  currentLevel?: number;
  leveledUp?: boolean;
  experienceEarned?: number;
  experienceTotal?: number;
  nextLevelXp?: number;
  boostXpEarned?: number;
  globalBoostXpEarned?: number;
  loyaltyBoostXpEarned?: number;
  xbgpBoostXpEarned?: number;
  missionsXpEarned?: number;
}

export function xpRing(b: XpBlock): Ring | null {
  if (!b.nextLevelXp || b.experienceTotal === undefined) return null;
  return ring(b.experienceTotal - (b.experienceEarned ?? 0), b.experienceTotal, b.nextLevelXp, !!b.leveledUp);
}

// ---------------------------------------------------------------------------
// The map's name

export interface MapNames {
  MapId: number;
  MapNameBase: string;
  Mutators?: { MapNameOverride?: string; Mutator?: { ExpandedMutator?: string } }[];
}

/**
 * The map as the header names it: its own name, or the skin's it was played with. The client's
 * session calls every random-map game "Random Map", so this list comes first.
 */
export function mapNameOf(names: MapNames[] | undefined, mapId: number | undefined, mutators: EogBlock["gameMutators"]): string | undefined {
  const map = names?.find((m) => m.MapId === mapId);
  if (!map) return undefined;
  const played = new Set((mutators ?? []).map((m) => m.toLowerCase()));
  const skin = map.Mutators?.find((m) => played.has((m.Mutator?.ExpandedMutator ?? "").toLowerCase()));
  return skin?.MapNameOverride || map.MapNameBase || undefined;
}
