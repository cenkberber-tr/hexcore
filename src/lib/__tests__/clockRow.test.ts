import { describe, expect, it } from "vitest";
import { clockRow } from "@/features/champselect/model";

const us = [0, 1, 2, 3, 4];
const them = [5, 6, 7, 8, 9];
const at = (...cells: number[]) => new Map(cells.map((c) => [c, "pick" as const]));
const all = at(...us, ...them);

describe("clockRow", () => {
  it("is only yours while everyone bans, until your ban is in", () => {
    expect(clockRow(us, 2, { turn: "ban", acting: all, allAct: true })).toBe(2);
    expect(clockRow(us, 2, { turn: null, acting: all, allAct: true })).toBeNull();
    expect(clockRow(them, -1, { turn: "ban", acting: all, allAct: true })).toBeNull();
  });
  it("stands at the player picking, or between the two who are", () => {
    expect(clockRow(us, 2, { turn: null, acting: at(1), allAct: false })).toBe(1);
    expect(clockRow(them, -1, { turn: null, acting: at(6, 7), allAct: false })).toBe(1.5);
    expect(clockRow(us, 2, { turn: null, acting: at(6, 7), allAct: false })).toBeNull();
  });
  it("is at your row while planning", () => {
    expect(clockRow(us, 3, { turn: "intent", acting: at(), allAct: false })).toBe(3);
  });
});
