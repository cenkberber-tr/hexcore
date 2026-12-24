// The client's missions (/lol-missions/v1/missions): which of them Hexcore shows, what state they are
// in, and the rewards that wait to be taken. Pure; the page and the Missions button's count use it.

export interface MissionObjective {
  description: string;
  progress: { currentProgress: number; totalCount: number };
  sequence: number;
}
export interface MissionReward {
  description: string;
  iconUrl: string;
  rewardFulfilled: boolean;
  /** Rewards of one group come together; with several groups you choose. */
  rewardGroup?: string;
  rewardType?: string;
  quantity?: number;
  sequence?: number;
}
/** What an objective is about, for its small icon. */
export interface ObjectiveSubject {
  type: string;
  id: number | string;
}
export interface Mission {
  id: string;
  title: string;
  internalName?: string;
  missionLineText: string;
  description: string;
  status: string;
  displayType: string;
  startTime: number;
  endTime: number;
  completedDate?: number;
  isNew?: boolean;
  display?: { locations?: string[] } | null;
  objectives: MissionObjective[];
  rewards: MissionReward[];
  rewardStrategy?: { groupStrategy?: string; selectMaxGroupCount?: number };
  /** How its objectives count: "1 AND 2", "1 OR 2", "3 of ALL". */
  completionExpression?: string;
  missionType?: string;
  media?: { backgroundUrl?: string };
  metadata?: { minRequired?: number; objectiveMetadataMap?: Record<string, ObjectiveSubject> | null } | null;
}

const locations = (m: Mission) => m.display?.locations ?? [];

/**
 * Missions of LoL Classic are left out: the maintainer found them noise. Where a mission is shown says
 * whether it is one; its text only counts without a place, as Riot words some of LoL's own "Classic …"
 * (the Weekly Venture of 26.24, which counts games of any mode).
 */
export function isClassic(m: Mission): boolean {
  const at = locations(m);
  if (at.length > 0) return at.every((l) => l.startsWith("LOL_CLASSIC"));
  return !!m.internalName?.startsWith("Classic_") || /^Classic\b/.test(m.missionLineText || m.title);
}

/** The line it goes by, without a "Classic" that isn't its own. */
export function missionName(m: Mission): string {
  const line = m.missionLineText || m.title;
  return isClassic(m) ? line : line.replace(/^Classic\s+(?=\S)/, "");
}

const isShown = (m: Mission) => !isClassic(m) && m.displayType !== "TUTORIAL_ONLY" && !!(m.missionLineText || m.title);

/** What the client shows in its mission list: started, not finished, not tutorial-only (Classic left out). */
export const isActive = (m: Mission, now: number) => isShown(m) && m.status === "PENDING" && m.startTime <= now && m.endTime > now;
/** Done, its reward not taken yet. Shown past its end too: the reward would be lost out of sight. */
export const isClaimable = (m: Mission) => isShown(m) && m.status === "SELECT_REWARDS";
/** Done while its event or week still runs; the reward may still be on its way. */
export const isCompleted = (m: Mission, now: number) => isShown(m) && (m.status === "COMPLETED" || m.status === "REWARDS_PENDING") && m.endTime > now;
/** Given out but not started yet. */
export const isUpcoming = (m: Mission, now: number) => isShown(m) && (m.status === "UPCOMING" || (m.status === "PENDING" && m.startTime > now)) && m.endTime > now;

/** The missions the button's count and "New" mean: new ones that the window shows. */
export const newMissions = (list: Mission[] | undefined, now: number) => (list ?? []).filter((m) => m.isNew && (isActive(m, now) || isClaimable(m)));

export interface RewardGroup {
  id: string;
  rewards: MissionReward[];
}

/** The reward groups to take from, each reward once (a mission with several objectives repeats them). */
export function rewardGroups(m: Mission): RewardGroup[] {
  const groups = new Map<string, MissionReward[]>();
  for (const r of m.rewards) {
    if (!r.rewardGroup) continue;
    const list = groups.get(r.rewardGroup) ?? [];
    if (!list.some((x) => x.description === r.description && x.iconUrl === r.iconUrl)) list.push(r);
    groups.set(r.rewardGroup, list);
  }
  return [...groups].map(([id, rewards]) => ({ id, rewards }));
}

/** How many of the groups may be chosen. */
export const choices = (m: Mission) => Math.max(1, Math.min(rewardGroups(m).length, m.rewardStrategy?.selectMaxGroupCount || 1));
