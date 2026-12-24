// The client's Objectives window (rcp-fe-lol-objectives 16.24) as data: its categories and groups with
// the missions in each (/lol-objectives/v1/objectives/lol), how a mission's objectives are counted, and
// the head over them (the season pass, ARAM: Mayhem's fame, a new player's level). Pure.
import { isActive, isClaimable, isClassic, isCompleted, isUpcoming, type Mission, type MissionReward } from "@/lib/missions";

export interface RawGroup {
  id: string;
  localizedTitle: string[];
  localizedTag: string;
  priority: number;
  startDate: number;
  endDate: number;
  isEnabled: boolean;
  isPooledMission: boolean;
  refreshInterval: number;
  missions: Mission[];
}
export interface RawCategory {
  id: string;
  categoryName: string;
  categorySectionImage: string;
  categoryType: string;
  lolEventHubType: string;
  objectiveCategoryFilter: string;
  overrideBackgroundImage: string;
  startDate: number;
  endDate: number;
  objectives: RawGroup[];
}
export interface RawObjectives {
  gameType: string;
  objectivesCategories: RawCategory[];
}

export interface Group {
  id: string;
  /** The client's own words; empty for Hexcore's group of missions without a place. */
  title: string;
  enabled: boolean;
  missions: Mission[];
  /** Missions still open. */
  open: number;
  done: boolean;
  /** The soonest end in it, 0 when there is none. */
  endTime: number;
  isNew: boolean;
  /** When the next missions come, for a finished daily or weekly group. */
  refreshAt: number | null;
}
export interface Category {
  id: string;
  name: string;
  icon: string;
  background: string;
  type: string;
  hubType: string;
  filter: string;
  groups: Group[];
}

const HOURS_48 = 172_800_000;
/** Progress at or above this (0–1) reads as "almost there". */
export const NEARLY = 0.8;
/** Hexcore's own category for missions the client's list gives no place. */
export const REST = "hexcore-rest";

const inTime = (x: { startDate: number; endDate: number }, now: number) => x.startDate <= now && x.endDate >= now;
export const isDone = (m: Mission) => m.status === "COMPLETED" || m.status === "REWARDS_PENDING";
export const expiresSoon = (endTime: number, now: number) => endTime > now && endTime - now <= HOURS_48;
/** Missions without a real end date use one far in the future. */
export const hasEnd = (endTime: number, now: number) => endTime > 0 && endTime - now < 365 * 86_400_000;

/** The furthest any of its objectives has come, 0–1. */
const furthest = (m: Mission) => Math.max(0, ...m.objectives.map((o) => (o.progress?.totalCount ? o.progress.currentProgress / o.progress.totalCount : 0)));

/** The client's order (finished last, soonest to end first, then the furthest), after rewards that wait. */
export function byUrgency(a: Mission, b: Mission): number {
  const rank = (m: Mission) => (isClaimable(m) ? 0 : isDone(m) ? 2 : 1);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (rank(a) === 2) return (b.completedDate ?? 0) - (a.completedDate ?? 0);
  return a.endTime - b.endTime || furthest(b) - furthest(a);
}

const shown = (m: Mission, now: number) => isClaimable(m) || isActive(m, now) || isCompleted(m, now) || namelessActive(m, now);
/** The client lists a mission without a name too, as long as an objective says what to do. */
function namelessActive(m: Mission, now: number) {
  if (m.missionLineText || m.title || m.displayType === "TUTORIAL_ONLY" || isClassic(m)) return false;
  return (m.status === "PENDING" || isDone(m)) && m.startTime <= now && m.endTime > now && m.objectives.some((o) => o.description);
}

function makeGroup(g: Pick<RawGroup, "id" | "isEnabled" | "isPooledMission" | "refreshInterval"> & { title: string }, missions: Mission[], now: number): Group {
  const list = [...missions].sort(byUrgency);
  const open = list.filter((m) => !isDone(m));
  const ends = list.map((m) => m.endTime).filter((e) => e > now);
  const endTime = ends.length ? Math.min(...ends) : 0;
  const done = open.length === 0;
  return {
    id: g.id,
    title: g.title,
    enabled: g.isEnabled,
    missions: list,
    open: open.length,
    done,
    endTime,
    isNew: open.some((m) => m.isNew),
    refreshAt: done && g.isPooledMission && g.refreshInterval > 0 && hasEnd(endTime, now) ? endTime : null,
  };
}

/**
 * The window's categories. A mission's state comes from the missions list (`live`), which the client
 * keeps current. Left out: what is out of its time, Classic, empty groups, and the new player's
 * category once all of it is done. Active missions without a place get a category of ours, so none is lost.
 */
export function buildCategories(raw: RawObjectives[] | undefined, live: Mission[] | undefined, now: number): Category[] {
  const current = new Map((live ?? []).map((m) => [m.id, m]));
  const placed = new Set<string>();
  const out: Category[] = [];
  for (const c of (raw ?? []).filter((x) => x.gameType === "lol").flatMap((x) => x.objectivesCategories)) {
    if (!inTime(c, now)) continue;
    const groups = c.objectives
      .filter((g) => inTime(g, now))
      .sort((a, b) => a.priority - b.priority)
      .map((g) => {
        const missions = g.missions.map((m) => current.get(m.id) ?? m).filter((m) => shown(m, now));
        for (const m of missions) placed.add(m.id);
        return makeGroup({ ...g, title: g.localizedTitle[0] || g.localizedTag }, missions, now);
      })
      .filter((g) => g.missions.length > 0);
    if (groups.length === 0 || (c.objectiveCategoryFilter === "kNPE" && groups.every((g) => g.done))) continue;
    out.push({ id: c.id, name: c.categoryName, icon: c.categorySectionImage, background: c.overrideBackgroundImage, type: c.categoryType, hubType: c.lolEventHubType, filter: c.objectiveCategoryFilter, groups });
  }
  const rest = (live ?? []).filter((m) => !placed.has(m.id) && (isActive(m, now) || isClaimable(m)));
  if (rest.length > 0) {
    const group = makeGroup({ id: `${REST}-missions`, title: "", isEnabled: true, isPooledMission: false, refreshInterval: 0 }, rest, now);
    out.push({ id: REST, name: "", icon: "", background: "", type: "kNonPass", hubType: "NON_PASS", filter: "kNone", groups: [group] });
  }
  return out;
}

export const upcoming = (live: Mission[] | undefined, now: number) => (live ?? []).filter((m) => isUpcoming(m, now)).sort((a, b) => a.startTime - b.startTime);

export interface ObjectiveRow {
  description: string;
  current: number;
  total: number;
  /** 0–100, whole. */
  percent: number;
  /** Long counts show as a percentage. */
  asPercent: boolean;
}

const row = (description: string, current: number, total: number): ObjectiveRow => {
  const cur = Math.max(0, Math.min(current, total));
  return { description, current: cur, total, percent: total > 0 ? Math.floor((cur / total) * 100) : 0, asPercent: String(Math.abs(total)).length >= 3 };
};
const met = (o: Mission["objectives"][number]) => o.progress.currentProgress >= o.progress.totalCount;
const expression = (m: Mission) => ` ${(m.completionExpression ?? "").toLowerCase()} `;

/** A mission's objectives as the client counts them: "any 3 of them" is one row, the rest one each. */
export function objectiveRows(m: Mission): ObjectiveRow[] {
  const objectives = [...m.objectives].sort((a, b) => a.sequence - b.sequence);
  const need = m.metadata?.minRequired ?? 0;
  if (expression(m).includes(" of ") && need > 0) return [row(m.description, objectives.filter(met).length, need)];
  // A long list that doesn't say how many count: only the furthest, not a wall of rings.
  const rows = objectives.map((o) => row(o.description, o.progress.currentProgress, o.progress.totalCount));
  return rows.length > 4 ? [rows.reduce((best, r) => (r.percent > best.percent ? r : best))] : rows;
}

/** What stands between two objectives. */
export function divider(m: Mission): "and" | "or" | null {
  const e = expression(m);
  return e.includes(" or ") ? "or" : e.includes(" and ") ? "and" : null;
}

/** Overall progress, 0–1: the best of alternatives, the least of what is all needed. */
export function progressOf(m: Mission): number {
  const shares = objectiveRows(m).map((r) => r.percent / 100);
  if (shares.length === 0) return 0;
  return divider(m) === "or" ? Math.max(...shares) : Math.min(...shares);
}

export interface SubjectIcon {
  type: string;
  id: number | string;
  done: boolean;
  /** Too many to tell apart: the ones still open show a plain mark. */
  plain: boolean;
}

/** The champions, items or modes that count, at most six; past six the finished ones first. */
export function subjectIcons(m: Mission): SubjectIcon[] {
  const need = m.metadata?.minRequired ?? 0;
  const map = m.metadata?.objectiveMetadataMap;
  if (!need || !map || Object.keys(map).length === 0) return [];
  const many = m.objectives.length > 6;
  const all = [...m.objectives]
    .sort((a, b) => a.sequence - b.sequence)
    .flatMap((o) => {
      const subject = map[String(o.sequence)];
      return subject ? [{ type: subject.type, id: subject.id, done: met(o), plain: many && !met(o) }] : [];
    });
  if (!many) return all;
  return all.sort((a, b) => Number(b.done) - Number(a.done)).slice(0, Math.min(6, need));
}

/** "1.000 KXP" → 1000 of "KXP"; null for a reward without a leading number (a champion, an emote). */
export function parseReward(text: string): { amount: number; unit: string } | null {
  const m = /^\s*([\d.,]+)\s+(.+?)\s*$/.exec(text);
  if (!m) return null;
  const amount = Number(m[1]!.replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(amount) && amount > 0 ? { amount, unit: m[2]! } : null;
}

/** What the open missions give altogether: the counted rewards by their unit, and how many others. */
export function rewardTotals(missions: Mission[]): { sums: [string, number][]; items: number } {
  const sums = new Map<string, number>();
  let items = 0;
  for (const m of missions)
    for (const r of m.rewards) {
      if (!r.description || r.rewardFulfilled) continue;
      const p = parseReward(r.description);
      if (p) sums.set(p.unit, (sums.get(p.unit) ?? 0) + p.amount);
      else items++;
    }
  return { sums: [...sums.entries()].sort((a, b) => b[1] - a[1]), items };
}

/** Rewards whose amount stands on the card (experience, essence, event currency). */
const COUNTED = new Set(["PROGRESSION", "XP", "EVENT_CURRENCY", "BLUE_ESSENCE", "ORANGE_ESSENCE"]);
export const isCounted = (r: MissionReward | undefined) => !!r?.rewardType && COUNTED.has(r.rewardType);

export type RewardBack = "pass" | "legends" | null;

/** The picture behind a reward: a mission's own place first, then its category's. */
export function rewardBack(m: Mission, hubType: string): RewardBack {
  const at = m.display?.locations ?? [];
  if (at.includes("BACKGROUND_GOLD") && at.includes("TEXT_LEVEL")) return "legends";
  if (at.includes("TEXT_MXP")) return "pass";
  return hubType === "HALL_OF_LEGENDS" ? "legends" : hubType.startsWith("SEASON_PASS") ? "pass" : null;
}

// ---------------------------------------------------------------------------
// The head

export interface HubBanner {
  eventName?: string;
  eventEndDate?: string;
  objectiveBannerImage?: string;
  currentChapter?: { objectiveBannerImage?: string };
  rewardTrackProgress?: { level?: number; totalLevels?: number };
  trackProgress?: { currentLevel?: number; currentXP?: number; nextLevelXP?: number; nextReward?: { name?: string; description?: string; level?: string | number; state?: string; thumbIconPath?: string } };
}

export type HeadKind = "pass" | "mayhem" | "legends" | "newcomer" | "plain";

export function headKind(c: Pick<Category, "type" | "hubType" | "filter">, passSubType: string | undefined, banner: HubBanner | null | undefined): HeadKind {
  if (c.type !== "kEventHubConfiguration") return c.filter === "kNPE" ? "newcomer" : "plain";
  if (!banner) return "plain";
  if (c.hubType === "HALL_OF_LEGENDS") return "legends";
  return passSubType === "MayhemCustomHub" ? "mayhem" : "pass";
}
