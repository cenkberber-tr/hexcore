import { describe, expect, it } from "vitest";
import { forLane, mayJoin, listInUse, putInList } from "@/lib/automationRules";
import { automationDefaults } from "@/stores/automation";

const s = { ...automationDefaults, autoPick: true, autoChat: true, pickChampions: [1], banChampions: [2], laneLists: true, lanePicks: { top: [86], jungle: [] }, laneBans: { top: [122] } };

describe("automation", () => {
  it("uses the lane's own lists, else the general ones", () => {
    expect(forLane(s, "TOP")).toMatchObject({ pickChampions: [86], banChampions: [122] });
    expect(forLane(s, "jungle")).toMatchObject({ pickChampions: [1], banChampions: [2] });
    expect(forLane(s, "").pickChampions).toEqual([1]);
    expect(forLane({ ...s, laneLists: false }, "TOP").pickChampions).toEqual([1]);
  });
});

describe("the small window's lists", () => {
  const base = { ...automationDefaults, pickChampions: [1, 2, 3], banChampions: [9], laneLists: true, lanePicks: { top: [86] } };
  it("shows and changes the list that counts on your lane", () => {
    expect(listInUse(base, "pick", "top")).toEqual({ ids: [86], own: true });
    expect(listInUse(base, "pick", "jungle")).toEqual({ ids: [1, 2, 3], own: false });
    expect(putInList(base, "pick", "top", 1, 5)).toEqual({ lanePicks: { top: [86, 5] } });
    expect(putInList({ ...base, laneLists: false }, "pick", "top", 0, 7)).toEqual({ pickChampions: [7, 2, 3] });
  });
  it("leaves no gaps and no champion twice", () => {
    expect(putInList(base, "ban", null, 0, 0)).toEqual({ banChampions: [] });
    expect(putInList(base, "pick", null, 0, 3)).toEqual({ pickChampions: [3, 2] });
    expect(putInList(base, "pick", null, 1, 0)).toEqual({ pickChampions: [1, 3] });
  });
});

describe("accepting invites", () => {
  it("only while idle, and not when the client doesn't say", () => {
    for (const phase of ["None", "Lobby", "EndOfGame"]) expect(mayJoin(phase)).toBe(true);
    for (const phase of ["Matchmaking", "ChampSelect", "InProgress", "", null, undefined]) expect(mayJoin(phase)).toBe(false);
  });
});
