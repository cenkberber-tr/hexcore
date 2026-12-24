import { describe, expect, it } from "vitest";
import { choices, isActive, isClaimable, isClassic, isCompleted, missionName, newMissions, rewardGroups, type Mission } from "@/lib/missions";

const NOW = 1000;
const mission = (more: Partial<Mission>): Mission => ({ id: "m", title: "Title", missionLineText: "Line", description: "", status: "PENDING", displayType: "ALWAYS", startTime: 0, endTime: 2000, display: { locations: ["LOL_WEEKLY"] }, objectives: [], rewards: [], ...more });
const reward = (rewardGroup: string, description = rewardGroup) => ({ description, iconUrl: "", rewardFulfilled: false, rewardGroup });

describe("missions", () => {
  it("shows LoL's own missions that are worded Classic", () => {
    // 26.24's Weekly Venture, as the client sends it.
    const venture = mission({ title: "Haftalık Macera", missionLineText: "Classic Haftalık Macera: Oyun oynamak", internalName: "26_S3A2_Weekly_Venture" });
    expect(isClassic(venture)).toBe(false);
    expect(isActive(venture, NOW)).toBe(true);
    expect(missionName(venture)).toBe("Haftalık Macera: Oyun oynamak");
  });
  it("leaves Classic's missions out", () => {
    expect(isClassic(mission({ display: { locations: ["LOL_CLASSIC_WEEKLY"] }, missionLineText: "Haftalık" }))).toBe(true);
    expect(isClassic(mission({ display: { locations: [] }, missionLineText: "Classic Isınma" }))).toBe(true);
    expect(isClassic(mission({ display: null, internalName: "Classic_Warmup" }))).toBe(true);
    expect(isClassic(mission({ display: null }))).toBe(false);
  });
  it("keeps a reward that waits in sight, past the mission's end too", () => {
    const waits = mission({ status: "SELECT_REWARDS", endTime: 500 });
    expect(isClaimable(waits)).toBe(true);
    expect(isActive(waits, NOW)).toBe(false);
    expect(isClaimable(mission({ status: "SELECT_REWARDS", display: { locations: ["LOL_CLASSIC"] } }))).toBe(false);
    expect(isCompleted(mission({ status: "REWARDS_PENDING" }), NOW)).toBe(true);
  });
  it("counts only the new ones the page shows", () => {
    const list = [
      mission({ id: "a", isNew: true }),
      mission({ id: "b", isNew: false }),
      mission({ id: "c", isNew: true, display: { locations: ["LOL_CLASSIC"] } }),
      mission({ id: "d", isNew: true, missionLineText: "", title: "" }),
      mission({ id: "e", isNew: true, status: "COMPLETED" }),
      mission({ id: "f", isNew: true, status: "SELECT_REWARDS" }),
      mission({ id: "g", isNew: true, startTime: 1500 }),
    ];
    expect(newMissions(list, NOW).map((m) => m.id)).toEqual(["a", "f"]);
    expect(newMissions(undefined, NOW)).toEqual([]);
  });
  it("groups rewards to choose from, each once", () => {
    const pick = mission({ rewards: [reward("sona"), reward("thresh"), reward("sona"), reward("thresh"), reward("")], rewardStrategy: { groupStrategy: "SELECT_GROUPS", selectMaxGroupCount: 1 } });
    expect(rewardGroups(pick).map((g) => [g.id, g.rewards.length])).toEqual([["sona", 1], ["thresh", 1]]);
    expect(choices(pick)).toBe(1);
    expect(choices(mission({ rewards: [reward("0", "x"), reward("0", "y")], rewardStrategy: { selectMaxGroupCount: 0 } }))).toBe(1);
    expect(rewardGroups(mission({ rewards: [reward("0", "x"), reward("0", "y")] }))).toHaveLength(1);
    expect(choices(mission({ rewards: [reward("a"), reward("b"), reward("c")], rewardStrategy: { selectMaxGroupCount: 2 } }))).toBe(2);
  });
});
