import { describe, expect, it } from "vitest";
import { introLength, pinsOf } from "@/features/champselect/positionPins";

const player = (cellId: number, assignedPosition: string) => ({ cellId, assignedPosition, championId: 0 });

describe("position pins", () => {
  it("puts the support second in the bottom lane and marks you", () => {
    const pins = pinsOf([player(5, "utility"), player(6, "BOTTOM"), player(7, "middle")], 6);
    expect(pins.map((p) => [p.slot, p.lane, p.lanePosition, p.me])).toEqual([
      [0, "bottom", 1, false],
      [1, "bottom", 2, true],
      [2, "middle", 1, false],
    ]);
  });
  it("has no pins without positions", () => {
    expect(pinsOf([player(0, ""), player(1, "")], 0)).toEqual([]);
  });
  it("plays only at the start of planning", () => {
    const at = { hasPosition: true, phase: "PLANNING", timeLeft: 23_800, total: 24_000, reduce: false };
    expect(introLength(at)).toMatchObject({ animate: true, behind: 0 });
    // A real one: the screen came 1045 ms into planning, the client's own at 390.
    expect(introLength({ ...at, timeLeft: 22_955 }).behind).toBe(655);
    expect(introLength({ ...at, timeLeft: 15_000 }).length).toBe(0);
    expect(introLength({ ...at, phase: "BAN_PICK" }).length).toBe(0);
    expect(introLength({ ...at, hasPosition: false }).length).toBe(0);
    expect(introLength({ ...at, reduce: true })).toEqual({ animate: false, length: 2000, behind: 0 });
  });
});
