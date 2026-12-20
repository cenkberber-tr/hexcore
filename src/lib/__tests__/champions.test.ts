import { describe, expect, it } from "vitest";
import { baseChampionId, championMap, isRealChampionId, isRealSkinId } from "../champions";

describe("Classic champion variants", () => {
  it("keeps real champions only", () => {
    expect(isRealChampionId(1)).toBe(true);
    expect(isRealChampionId(950)).toBe(true);
    expect(isRealChampionId(60001)).toBe(false);
    expect(isRealChampionId(-1)).toBe(false);
  });
  it("maps a Classic variant to its champion", () => {
    expect(baseChampionId(60001)).toBe(1);
    expect(baseChampionId(60266)).toBe(266);
    expect(baseChampionId(266)).toBe(266);
  });
  it("drops base and Classic skins", () => {
    expect(isRealSkinId(1001)).toBe(true);
    expect(isRealSkinId(1000)).toBe(false);
    expect(isRealSkinId(60001301)).toBe(false);
  });
  it("lists each champion once but resolves Classic ids", () => {
    const m = championMap([
      { id: 1, name: "Annie" },
      { id: 60001, name: "Annie" },
      { id: -1, name: "None" },
    ]);
    expect([...m.values()].map((c) => c.name)).toEqual(["Annie"]);
    expect(m.get(60001)?.name).toBe("Annie");
    expect(m.has(60001)).toBe(true);
  });
});
