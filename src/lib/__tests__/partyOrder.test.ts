import { describe, expect, it } from "vitest";
import { centredOrder } from "../partyOrder";

describe("centredOrder", () => {
  it("puts you in the middle and the others left, right, far left, far right", () => {
    expect(centredOrder("me", ["a", "b", "c", "d"], 5)).toEqual(["c", "a", "me", "b", "d"]);
  });
  it("leaves open slots where nobody stands yet", () => {
    expect(centredOrder("me", ["a"], 5)).toEqual([null, "a", "me", null, null]);
    expect(centredOrder("me", [], 5)).toEqual([null, null, "me", null, null]);
  });
});
