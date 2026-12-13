// Skill points level by level in the Scenario builder.
import { describe, expect, it } from "vitest";
import { orderSequence, ranksAt, setLevelUp, validLevelUps } from "../scenario";

describe("level-ups", () => {
  const qwe = orderSequence("QWE");
  it("turns an order preset into 18 level-ups", () => {
    expect(qwe).toHaveLength(18);
    expect(qwe.slice(0, 3)).toEqual(["Q", "W", "E"]);
    expect([qwe[5], qwe[10], qwe[15]]).toEqual(["R", "R", "R"]);
    expect(ranksAt(qwe, 18)).toEqual({ Q: 5, W: 5, E: 5, R: 3 });
    // Rank 5 needs level 9: Q at 1, 4, 5, 7, 9.
    expect(ranksAt(qwe, 8)).toEqual({ Q: 4, W: 2, E: 1, R: 1 });
    expect(ranksAt(qwe, 9)).toEqual({ Q: 5, W: 2, E: 1, R: 1 });
  });
  it("follows the game's rules", () => {
    expect(validLevelUps(qwe)).toBe(true);
    // The ultimate can't come before 6, nor twice before 11.
    expect(setLevelUp(qwe, 5, "R")).toBeNull();
    expect(setLevelUp(qwe, 7, "R")).toBeNull();
    // A basic ability can't be rank 2 at level 2.
    expect(setLevelUp(qwe, 2, "Q")).toBeNull();
    // Swapping level 4 from Q to W is fine.
    expect(setLevelUp(qwe, 4, "W")?.[3]).toBe("W");
  });
});

describe("changing one level", () => {
  it("keeps later picks that still fit and fixes the rest", () => {
    const qwe = orderSequence("QWE");
    const next = setLevelUp(qwe, 4, "W", "QWE")!;
    expect(next[3]).toBe("W");
    expect(validLevelUps(next)).toBe(true);
    expect(ranksAt(next, 18)).toEqual({ Q: 5, W: 5, E: 5, R: 3 });
    // The ultimate stays at 6, 11 and 16.
    expect([next[5], next[10], next[15]]).toEqual(["R", "R", "R"]);
  });
});
