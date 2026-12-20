// How Profile › Challenges is put together: what a category shows, in which order and under which
// headings. The rules are the client's own (rcp-fe-lol-shared-components, "collection"); the
// "closest" and "name" orders and the map filter are ours.
import { challengeMap, type GameChallenge } from "@/lib/progression";

export const LEVELS = ["NONE", "IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"] as const;
export type Level = (typeof LEVELS)[number];
export const levelRank = (level: string | undefined) => Math.max(0, LEVELS.indexOf(level as Level));

export interface ChallengeReward {
  category: string;
  name: string;
  quantity: number;
}

export interface CollectionChallenge extends GameChallenge {
  description: string;
  descriptionShort: string;
  category: string;
  isCapstone: boolean;
  parentId: number;
  childrenIds: number[];
  capstoneGroupId: number;
  currentThreshold: number;
  currentLevelAchievedTime: number;
  retireTimestamp: number;
  /** "NONE", "CHAMPION", "CHAMPION_SKIN" or "ITEM": what has to be collected, if anything. */
  idListType: string;
  availableIds: number[];
  completedIds: number[];
  valueMapping?: string;
  hasLeaderboard?: boolean;
  position?: number;
  playersInLevel?: number;
  friendsAtLevels?: { level: string; friends: string[] }[];
  thresholds?: Record<string, { value: number; rewards?: ChallengeReward[] }>;
}

/** The progress entries of the five live categories. */
export const CATEGORY_IDS: Record<string, number> = { EXPERTISE: 2, TEAMWORK: 4, IMAGINATION: 1, VETERANCY: 3, COLLECTION: 5 };
const CATEGORY_ID_LIST = Object.values(CATEGORY_IDS);

export type Sort = "CAPSTONE" | "RARITY" | "LEVEL" | "ACQUIRED" | "CLOSEST" | "NAME";
export type MapFilter = "classic" | "aram" | "cherry";

export const isRetired = (c: CollectionChallenge, now = Date.now()) => c.category === "LEGACY" && c.retireTimestamp > 0 && c.retireTimestamp < now;
/** A capstone made of challenge groups, not of single challenges. */
export const holdsGroups = (c: CollectionChallenge) => CATEGORY_ID_LIST.includes(c.capstoneGroupId);

/** 0 to 1 between the level it has and the next one. */
export function towardNext(c: CollectionChallenge): number {
  const need = Math.max(c.nextThreshold - c.currentThreshold, 0);
  return need ? Math.max(c.currentValue - c.currentThreshold, 0) / need : 0;
}

/** 0 to 1 of the next level's total, as the client's bars and rings count it. */
export function ofNext(c: { currentValue: number; nextThreshold: number; valueMapping?: string }): number {
  if (c.valueMapping || !c.nextThreshold) return 0;
  return Math.min(Math.max(c.currentValue / c.nextThreshold, 0), 1);
}

/** The level whose art is shown: its own, or the one it is working toward. */
export const artLevel = (c: { currentLevel: string; nextLevel?: string }) => ((c.currentLevel !== "NONE" ? c.currentLevel : c.nextLevel) || "IRON").toLowerCase();

/** The next title or banner accent on the way up, and the level that gives it. */
export function nextReward(c: CollectionChallenge): { reward: ChallengeReward; level: string } | null {
  for (let i = levelRank(c.nextLevel); i > 0 && i < LEVELS.length; i++) {
    const level = LEVELS[i]!;
    const reward = c.thresholds?.[level]?.rewards?.find((r) => r.category === "TITLE" || r.category === "BANNER_ACCENT");
    if (reward) return { reward, level };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Orders

type Compare = (a: CollectionChallenge, b: CollectionChallenge) => number;
const byId: Compare = (a, b) => a.id - b.id;
const byCompletion: Compare = (a, b) => towardNext(b) - towardNext(a) || byId(a, b);
const byLevel: Compare = (a, b) => levelRank(a.currentLevel) - levelRank(b.currentLevel) || byCompletion(a, b);

function byCapstone(a: CollectionChallenge, b: CollectionChallenge, now: number): number {
  const retired = Number(isRetired(a, now)) - Number(isRetired(b, now));
  if (retired) return retired;
  const group = a.category === "LEGACY" && b.category === "LEGACY" ? b.capstoneGroupId - a.capstoneGroupId : a.capstoneGroupId - b.capstoneGroupId;
  return group || Number(b.isCapstone) - Number(a.isCapstone) || byLevel(a, b);
}

/** Those that can still go up by playing: what "closest" is about. */
export const climbing = (c: CollectionChallenge) => !c.isCapstone && !!c.nextLevel && c.nextLevel !== "NONE" && c.nextThreshold > 0 && !c.isApex && !c.valueMapping && !c.isReverseDirection;

export function sortChallenges(list: CollectionChallenge[], sort: Sort, names: (c: CollectionChallenge) => string = (c) => c.name, now = Date.now()): CollectionChallenge[] {
  const top = (c: CollectionChallenge) => CATEGORY_ID_LIST.includes(c.parentId);
  const compare: Record<Sort, Compare> = {
    CAPSTONE: (a, b) => Number(top(b)) - Number(top(a)) || byCapstone(a, b, now),
    RARITY: (a, b) => (a.percentile ? (b.percentile ? a.percentile - b.percentile || byLevel(a, b) : -1) : b.percentile ? 1 : byLevel(a, b)),
    LEVEL: (a, b) => levelRank(b.currentLevel) - levelRank(a.currentLevel) || byCompletion(a, b),
    ACQUIRED: (a, b) => b.currentLevelAchievedTime - a.currentLevelAchievedTime || byLevel(a, b),
    CLOSEST: byCompletion,
    NAME: (a, b) => names(a).localeCompare(names(b)),
  };
  return [...(sort === "CLOSEST" ? list.filter((c) => climbing(c) && !isRetired(c, now)) : list)].sort(compare[sort]);
}

// ---------------------------------------------------------------------------
// The "Group" view: capstones, groups with their cards, retired ones

export type Row =
  | { kind: "title"; title: "capstones" | "groups" | "retired" }
  | { kind: "capstone"; challenge: CollectionChallenge }
  | { kind: "group"; challenge: CollectionChallenge }
  | { kind: "loose"; ids: number[] };

export function groupRows(list: CollectionChallenge[], now = Date.now()): Row[] {
  const rows: Row[] = [];
  const grouped = new Set<number>();
  const sorted = sortChallenges(list, "CAPSTONE", undefined, now);
  for (const c of sorted) {
    if (!c.childrenIds.length) continue;
    const kind = holdsGroups(c) ? "capstone" : "group";
    if (kind === "group") c.childrenIds.forEach((id) => grouped.add(id));
    rows.push({ kind, challenge: c });
  }
  // The client leaves out single challenges outside any group unless they are retired; ours shows them too.
  const loose = sorted.filter((c) => !c.childrenIds.length && !grouped.has(c.id)).map((c) => c.id);
  if (loose.length) rows.push({ kind: "loose", ids: loose });

  const retired = (r: Row) => r.kind === "loose" || (r.kind === "group" && isRetired(r.challenge, now));
  const before = (match: (r: Row) => boolean, title: "capstones" | "groups" | "retired") => {
    const at = rows.findIndex((r) => r.kind !== "title" && match(r));
    if (at >= 0) rows.splice(at, 0, { kind: "title", title });
  };
  before((r) => r.kind === "capstone", "capstones");
  before((r) => r.kind === "group" && !retired(r), "groups");
  before(retired, "retired");
  return rows;
}

// ---------------------------------------------------------------------------
// The other orders: cards under headings

export type Heading = { by: "level"; level: string } | { by: "top"; percent: number } | { by: "other" } | { by: "year"; year: number } | { by: "group"; id: number; retired: boolean; legacy: boolean; retires: number } | null;
export interface Section {
  key: string;
  heading: Heading;
  items: CollectionChallenge[];
}

const DAY = 86_400_000;
/** Days until it retires, once that is less than 30 days away. */
export function retiresIn(c: { retireTimestamp: number }, now = Date.now()): number | null {
  const left = c.retireTimestamp - now;
  return c.retireTimestamp > 0 && left > 0 && left < 30 * DAY ? Math.floor(left / DAY) : null;
}

export function sections(list: CollectionChallenge[], sort: Sort, names?: (c: CollectionChallenge) => string, now = Date.now()): Section[] {
  const headingOf = (c: CollectionChallenge): [string, Heading] => {
    switch (sort) {
      case "LEVEL":
        return [c.currentLevel, { by: "level", level: c.currentLevel }];
      case "RARITY": {
        const p = c.percentile ?? 0;
        const top = p > 0 ? [1, 5, 10, 25, 50].find((n) => p <= n) : undefined;
        return top ? [`top-${top}`, { by: "top", percent: top }] : ["other", { by: "other" }];
      }
      case "ACQUIRED": {
        const year = new Date(c.currentLevelAchievedTime || now).getFullYear();
        return [`year-${year}`, { by: "year", year }];
      }
      case "CAPSTONE": {
        const retired = c.retireTimestamp > 0 && c.retireTimestamp < now;
        return [`group-${c.capstoneGroupId}${retired ? "-retired" : ""}`, { by: "group", id: c.capstoneGroupId, retired, legacy: c.category === "LEGACY", retires: c.retireTimestamp }];
      }
      default:
        return ["all", null];
    }
  };
  const out = new Map<string, Section>();
  for (const c of sortChallenges(list, sort, names, now)) {
    const [key, heading] = headingOf(c);
    const section = out.get(key);
    if (section) section.items.push(c);
    else out.set(key, { key, heading, items: [c] });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------
// Small sums

/** How many challenges stand at each level, lowest first, empty levels left out. */
export function countLevels(list: CollectionChallenge[]): { level: Level; count: number }[] {
  return LEVELS.map((level) => ({ level, count: list.filter((c) => (c.currentLevel || "NONE") === level).length })).filter((x) => x.count);
}

/** The challenges nearest to their next level, over every live category. */
export function closest(list: CollectionChallenge[], count: number, now = Date.now()): CollectionChallenge[] {
  return sortChallenges(list, "CLOSEST", undefined, now)
    .filter((c) => c.category !== "LEGACY" && towardNext(c) > 0 && towardNext(c) < 1)
    .slice(0, count);
}

export const onMap = (c: CollectionChallenge, map: MapFilter | null) => !map || challengeMap(c.gameModes) === map;

/** The friends to compare with: those at your level, or else above it, or else below. */
export function friendsToCompare(c: CollectionChallenge): { where: "equal" | "above" | "below"; puuids: string[] } | null {
  const mine = levelRank(c.currentLevel);
  const pick = (test: (rank: number) => boolean) => (c.friendsAtLevels ?? []).filter((f) => test(levelRank(f.level))).flatMap((f) => f.friends);
  for (const [where, test] of [
    ["equal", (r: number) => r === mine],
    ["above", (r: number) => r > mine],
    ["below", (r: number) => r < mine],
  ] as const) {
    const puuids = pick(test);
    if (puuids.length) return { where, puuids };
  }
  return null;
}

/** What has to be collected: the challenge's own list, or everything of that kind when it has none. */
export function requirements(c: Pick<CollectionChallenge, "availableIds" | "completedIds">, all: Map<number, string>): { id: number; name: string; done: boolean }[] {
  const done = new Set(c.completedIds);
  const ids = c.availableIds.length ? c.availableIds : [...all.keys()];
  return ids
    .map((id) => ({ id, name: all.get(id) ?? "", done: done.has(id) }))
    .filter((x) => x.id > 0 && x.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}
