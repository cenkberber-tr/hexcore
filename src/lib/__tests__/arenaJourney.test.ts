import { describe, expect, it } from "vitest";
import { medallion, missionsPath, pageNumbers, pageOf, seriesIds, sortChampions } from "../arenaJourney";
import type { ChampionSummary } from "../types";

const champ = (id: number, name: string, roles: string[] = []): ChampionSummary => ({ id, name, alias: name, roles });

describe("Arena's season journey", () => {
  it("gives each level its medal", () => {
    expect([0, 2, 3, 6, 9, 11, 12].map((l) => medallion(l).match(/(\w+)-medallion\.png/)![1])).toEqual(["wood", "wood", "bronze", "silver", "gold", "gold", "gladiator"]);
  });
  it("shows five page numbers around the open one", () => {
    expect(pageNumbers(1, 10)).toEqual([1, 2, 3, 4, 5]);
    expect(pageNumbers(6, 10)).toEqual([4, 5, 6, 7, 8]);
    expect(pageNumbers(10, 10)).toEqual([6, 7, 8, 9, 10]);
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageOf(Array.from({ length: 20 }, (_, i) => i), 2)).toEqual([18, 19]);
  });
  it("sorts by mastery with the unplayed last by name, and filters", () => {
    const list = [champ(1, "Zed", ["assassin"]), champ(2, "Annie", ["mage"]), champ(3, "Braum", ["support"]), champ(66601, "Copy")];
    const mastery = [{ championId: 3, championPoints: 50 }];
    expect(sortChampions(list, mastery, { search: "", sort: "mastery", role: "" }).map((c) => c.id)).toEqual([3, 2, 1]);
    expect(sortChampions(list, mastery, { search: "", sort: "name", role: "" }).map((c) => c.id)).toEqual([2, 3, 1]);
    expect(sortChampions(list, mastery, { search: "ze", sort: "name", role: "assassin" }).map((c) => c.id)).toEqual([1]);
  });
  it("takes the season's mission list, else the store's ids", () => {
    const known = { track: { "1": "a" } };
    expect(seriesIds(known, "track", undefined)).toEqual({ "1": "a" });
    expect(seriesIds(known, "other", [{ itemId: 1, itemInstanceId: "b" }])).toEqual({ "1": "b" });
    expect(seriesIds(known, "other", undefined)).toBeNull();
    expect(missionsPath([undefined])).toBeNull();
    expect(missionsPath(["a", undefined])).toBe("/lol-cap-missions/v1/getmissions?Ids=%5B%22a%22%5D");
  });
});
