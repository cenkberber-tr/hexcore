import { describe, expect, it } from "vitest";
import { displaySeasonLabel } from "../externalProfile";

describe("displaySeasonLabel", () => {
  it("shows season numbers, not years", () => {
    expect(displaySeasonLabel("S7")).toBe("S7");
    expect(displaySeasonLabel("S2019")).toBe("S9");
    expect(displaySeasonLabel("S2022")).toBe("S12");
    expect(displaySeasonLabel("S2026")).toBe("S16");
  });
  it("writes splits with a dot", () => {
    expect(displaySeasonLabel("S13 S2")).toBe("S13.2");
    expect(displaySeasonLabel("S14 S1")).toBe("S14.1");
  });
  it("leaves anything else alone", () => {
    expect(displaySeasonLabel("Current")).toBe("Current");
  });
});
