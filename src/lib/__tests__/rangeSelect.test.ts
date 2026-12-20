import { describe, expect, it } from "vitest";
import { isMultiClick, rangeBetween } from "@/hooks/useRangeSelect";

describe("range select", () => {
  const order = ["a", "b", "c", "d", "e"];
  it("takes every key between two, either way round", () => {
    expect(rangeBetween(order, "b", "d")).toEqual(["b", "c", "d"]);
    expect(rangeBetween(order, "d", "b")).toEqual(["b", "c", "d"]);
    expect(rangeBetween(order, "c", "c")).toEqual(["c"]);
  });
  it("gives nothing when a key isn't shown", () => {
    expect(rangeBetween(order, "a", "z")).toBeNull();
  });
  it("counts Ctrl, Cmd and Shift as multi-select", () => {
    expect(isMultiClick({ ctrlKey: true, metaKey: false, shiftKey: false })).toBe(true);
    expect(isMultiClick({ ctrlKey: false, metaKey: true, shiftKey: false })).toBe(true);
    expect(isMultiClick({ ctrlKey: false, metaKey: false, shiftKey: true })).toBe(true);
    expect(isMultiClick({ ctrlKey: false, metaKey: false, shiftKey: false })).toBe(false);
  });
});
