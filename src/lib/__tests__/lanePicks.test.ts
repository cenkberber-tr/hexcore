import { describe, expect, it } from "vitest";
import { pickLane } from "@/lib/lanePicks";

describe("picking lanes in a lobby", () => {
  it("changes only the slot it was picked for", () => {
    expect(pickLane("first", "TOP", "MIDDLE", "UTILITY")).toEqual(["TOP", "UTILITY"]);
    expect(pickLane("second", "TOP", "MIDDLE", "UTILITY")).toEqual(["MIDDLE", "TOP"]);
  });

  it("swaps the two when the other slot's lane is picked", () => {
    expect(pickLane("first", "UTILITY", "MIDDLE", "UTILITY")).toEqual(["UTILITY", "MIDDLE"]);
    expect(pickLane("second", "MIDDLE", "MIDDLE", "UTILITY")).toEqual(["UTILITY", "MIDDLE"]);
  });

  it("never leaves the first slot empty", () => {
    expect(pickLane("second", "MIDDLE", "MIDDLE", "")).toEqual(["MIDDLE", "UNSELECTED"]);
    expect(pickLane("first", "TOP", "", "")).toEqual(["TOP", "UNSELECTED"]);
  });
});
