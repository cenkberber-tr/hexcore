import { describe, expect, it } from "vitest";
import { friendEntries, rankPoints, weekChange, writeDown, type FriendRow, type RankHistory } from "@/lib/friendRanks";

const row = (puuid: string, tier: string, division: string, leaguePoints: number): FriendRow => ({ puuid, gameName: puuid, tagLine: "TR1", tier, division, leaguePoints, wins: 1, leaderboardPosition: 0 });
const DAY = 86_400_000;
const Q = "RANKED_SOLO_5x5" as const;
const start = new Date(2026, 11, 1, 12).getTime();

describe("friends by rank", () => {
  it("count a rank in LP", () => {
    expect(rankPoints("GOLD", "IV", 74)! - rankPoints("SILVER", "I", 80)!).toBe(94);
    expect(rankPoints("MASTER", "I", 10)! - rankPoints("DIAMOND", "I", 90)!).toBe(20);
    expect(rankPoints("NONE", "NA", 0)).toBeNull();
  });
  it("stand best first, without those who have no rank", () => {
    const list = friendEntries({ rowData: [row("c", "GOLD", "IV", 74), row("n", "NONE", "NA", 0), row("a", "DIAMOND", "II", 75), row("b", "GOLD", "I", 1)] });
    expect(list.map((e) => [e.position, e.puuid])).toEqual([[1, "a"], [2, "b"], [3, "c"]]);
    expect(friendEntries(null)).toEqual([]);
  });
  it("write one rank a day down and compare with the oldest of the week", () => {
    let h: RankHistory = writeDown({}, Q, { rowData: [row("a", "GOLD", "II", 90)] }, start);
    const now = friendEntries({ rowData: [row("a", "GOLD", "I", 30)] })[0]!;
    expect(weekChange(h, Q, now, start + 3_600_000)).toBeNull();
    expect(writeDown(h, Q, { rowData: [row("a", "GOLD", "I", 30)] }, start + 3_600_000)).toBe(h);
    h = writeDown(h, Q, { rowData: [row("a", "GOLD", "I", 10)] }, start + DAY);
    expect(weekChange(h, Q, now, start + DAY)).toEqual({ points: 40, since: start });
    expect(weekChange(h, "RANKED_FLEX_SR", now, start + DAY)).toBeNull();
    h = writeDown(h, Q, { rowData: [row("a", "GOLD", "I", 30)] }, start + 8.5 * DAY);
    expect(h[Q]!.a!.map((x) => x.points)).toHaveLength(2);
  });
});
