import { describe, expect, it } from "vitest";
import type { Mission } from "@/lib/missions";
import { buildCategories, divider, expiresSoon, headKind, objectiveRows, parseReward, progressOf, REST, rewardBack, rewardTotals, subjectIcons, type RawCategory, type RawGroup } from "@/lib/objectives";

const NOW = 1_000_000_000;
const HOUR = 3_600_000;
const objective = (sequence: number, currentProgress: number, totalCount: number, description = `o${sequence}`) => ({ sequence, description, progress: { currentProgress, totalCount } });
const mission = (more: Partial<Mission>): Mission => ({ id: "m", title: "Title", missionLineText: "Line", description: "All", status: "PENDING", displayType: "ALWAYS", startTime: 0, endTime: NOW + HOUR, display: { locations: ["LOL_WEEKLY"] }, objectives: [objective(1, 0, 2)], rewards: [], ...more });
const group = (more: Partial<RawGroup>): RawGroup => ({ id: "g", localizedTitle: ["Weekly"], localizedTag: "Weekly", priority: 1, startDate: 0, endDate: NOW * 2, isEnabled: true, isPooledMission: false, refreshInterval: 0, missions: [mission({})], ...more });
const category = (more: Partial<RawCategory>): RawCategory => ({ id: "c", categoryName: "Season", categorySectionImage: "", categoryType: "kEventHubConfiguration", lolEventHubType: "SEASON_PASS", objectiveCategoryFilter: "kNone", overrideBackgroundImage: "", startDate: 0, endDate: NOW * 2, objectives: [group({})], ...more });
const build = (cs: RawCategory[], live?: Mission[], gameType = "lol") => buildCategories([{ gameType, objectivesCategories: cs }], live, NOW);

describe("objectives", () => {
  it("keeps categories and groups that run now, in the client's order", () => {
    const cs = build([
      category({ objectives: [group({ id: "b", priority: 2 }), group({ id: "a", priority: 1 }), group({ id: "old", endDate: NOW - 1 }), group({ id: "none", missions: [] })] }),
      category({ id: "gone", endDate: NOW - 1 }),
    ]);
    expect(cs.map((c) => [c.id, c.groups.map((g) => g.id)])).toEqual([["c", ["a", "b"]]]);
    expect(build([category({})], undefined, "tft")).toEqual([]);
    expect(buildCategories(undefined, undefined, NOW)).toEqual([]);
  });

  it("takes a mission's state from the live list", () => {
    const [c] = build([category({})], [mission({ status: "COMPLETED" })]);
    expect(c!.groups[0]).toMatchObject({ done: true, open: 0 });
  });

  it("orders rewards that wait, then the soonest to end, then finished ones", () => {
    const ms = [mission({ id: "done", status: "COMPLETED" }), mission({ id: "late", endTime: NOW + 9 * HOUR }), mission({ id: "soon", endTime: NOW + 2 * HOUR }), mission({ id: "take", status: "SELECT_REWARDS", endTime: NOW - 5 }), mission({ id: "further", endTime: NOW + 9 * HOUR, objectives: [objective(1, 1, 2)] })];
    const g = build([category({ objectives: [group({ missions: ms })] })])[0]!.groups[0]!;
    expect(g.missions.map((m) => m.id)).toEqual(["take", "soon", "further", "late", "done"]);
    expect(g).toMatchObject({ open: 4, done: false, endTime: NOW + HOUR, refreshAt: null });
  });

  it("says when a finished daily or weekly group gets new missions", () => {
    const at = (g: Partial<RawGroup>) => build([category({ objectives: [group({ missions: [mission({ status: "COMPLETED" })], ...g })] })])[0]!.groups[0]!.refreshAt;
    expect(at({ isPooledMission: true, refreshInterval: 96 })).toBe(NOW + HOUR);
    expect(at({ isPooledMission: false, refreshInterval: 0 })).toBeNull();
    expect(at({ isPooledMission: true, refreshInterval: 96, missions: [mission({})] })).toBeNull();
  });

  it("drops the new player's category once it is done, and Classic", () => {
    const npe = (status: string) => build([category({ objectiveCategoryFilter: "kNPE", objectives: [group({ missions: [mission({ status })] })] })]);
    expect(npe("COMPLETED")).toEqual([]);
    expect(npe("PENDING")).toHaveLength(1);
    expect(build([category({ objectives: [group({ missions: [mission({ display: { locations: ["LOL_CLASSIC"] } })] })] })])).toEqual([]);
  });

  it("gives missions without a place a category of their own", () => {
    const cs = build([category({})], [mission({}), mission({ id: "lost" }), mission({ id: "lostDone", status: "COMPLETED" })]);
    expect(cs.map((c) => c.id)).toEqual(["c", REST]);
    expect(cs[1]!.groups[0]!.missions.map((m) => m.id)).toEqual(["lost"]);
  });

  it("counts objectives as the client does", () => {
    const three = mission({ completionExpression: "3 of ALL", metadata: { minRequired: 3 }, objectives: [objective(1, 1, 1), objective(2, 0, 1), objective(3, 1, 1), objective(4, 0, 1)] });
    expect(objectiveRows(three)).toEqual([{ description: "All", current: 2, total: 3, percent: 66, asPercent: false }]);
    const either = mission({ completionExpression: "1 OR 2", objectives: [objective(2, 1, 2), objective(1, 0, 1)] });
    expect(objectiveRows(either).map((r) => [r.description, r.current, r.total])).toEqual([["o1", 0, 1], ["o2", 1, 2]]);
    expect([divider(either), divider({ ...either, completionExpression: "1 AND 2" }), divider({ ...either, completionExpression: "" })]).toEqual(["or", "and", null]);
    expect(progressOf(either)).toBe(0.5);
    expect(progressOf({ ...either, completionExpression: "1 AND 2" })).toBe(0);
    expect(objectiveRows(mission({ objectives: [objective(1, 150, 100)] }))[0]).toMatchObject({ current: 100, percent: 100, asPercent: true });
    expect(objectiveRows(mission({ objectives: [1, 2, 3, 4, 5].map((n) => objective(n, n, 10)) }))).toHaveLength(1);
  });

  it("shows what counts, at most six", () => {
    const of = (n: number, done: number[], need: number) =>
      mission({
        completionExpression: `${need} of ALL`,
        metadata: { minRequired: need, objectiveMetadataMap: Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), { type: "CHAMPION", id: 100 + i }])) },
        objectives: Array.from({ length: n }, (_, i) => objective(i + 1, done.includes(i + 1) ? 1 : 0, 1)),
      });
    expect(subjectIcons(of(3, [2], 2)).map((x) => [x.id, x.done, x.plain])).toEqual([[100, false, false], [101, true, false], [102, false, false]]);
    expect(subjectIcons(of(10, [4, 9], 3)).map((x) => [x.id, x.done, x.plain])).toEqual([[103, true, false], [108, true, false], [100, false, true]]);
    expect(subjectIcons(of(20, [], 12))).toHaveLength(6);
    expect(subjectIcons(mission({}))).toEqual([]);
  });

  it("adds rewards up", () => {
    expect(parseReward("1.000 KXP")).toEqual({ amount: 1000, unit: "KXP" });
    expect(parseReward("Emote")).toBeNull();
    const r = (description: string) => ({ description, iconUrl: "", rewardFulfilled: false });
    expect(rewardTotals([mission({ rewards: [r("100 KXP"), r("Emote")] }), mission({ rewards: [r("1.500 KXP"), r("50 Fame")] })])).toEqual({ sums: [["KXP", 1600], ["Fame", 50]], items: 1 });
  });

  it("knows a reward's background, its hurry and the head's kind", () => {
    expect(rewardBack(mission({ display: { locations: ["TEXT_MXP"] } }), "NON_PASS")).toBe("pass");
    expect(rewardBack(mission({ display: { locations: ["BACKGROUND_GOLD", "TEXT_LEVEL"] } }), "SEASON_PASS")).toBe("legends");
    expect(rewardBack(mission({}), "NON_PASS")).toBeNull();
    expect([expiresSoon(NOW + 47 * HOUR, NOW), expiresSoon(NOW + 49 * HOUR, NOW), expiresSoon(NOW - 1, NOW)]).toEqual([true, false, false]);
    const c = { type: "kEventHubConfiguration", hubType: "SEASON_PASS", filter: "kNone" };
    expect([headKind(c, "Default", {}), headKind(c, "MayhemCustomHub", {}), headKind(c, "Default", null), headKind({ ...c, hubType: "HALL_OF_LEGENDS" }, "Default", {}), headKind({ type: "kNonPass", hubType: "NON_PASS", filter: "kNPE" }, undefined, null)]).toEqual(["pass", "mayhem", "plain", "legends", "newcomer"]);
  });
});
