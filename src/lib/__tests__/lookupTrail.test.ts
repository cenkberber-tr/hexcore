import { describe, expect, it } from "vitest";
import { arrive, backTarget, type Visit } from "../lookupTrail";

const v = (name: string, puuid?: string): Visit => ({ riotId: `${name}#TR1`, puuid, platform: "TR1" });
const names = (t: Visit[]) => t.map((x) => x.riotId.split("#")[0]);

describe("Profile Analysis' Back", () => {
  it("goes back one player at a time", () => {
    let trail = [v("a"), v("b"), v("c")].reduce((t, x) => arrive(t, x, null), [] as Visit[]);
    trail = arrive(trail, v("b"), backTarget(trail, true)!);
    expect(names(trail)).toEqual(["a", "b"]);
    trail = arrive(trail, v("a"), backTarget(trail, true)!);
    expect(names(trail)).toEqual(["a"]);
    expect(backTarget(trail, true)).toBeUndefined();
  });
  it("keeps one entry for a refresh or a new name, and adds one for the same player searched again later", () => {
    let trail = arrive([v("a"), v("b", "p")], v("b2", "p"), null);
    expect(names(trail)).toEqual(["a", "b2"]);
    trail = arrive(trail, v("a"), null);
    expect(names(trail)).toEqual(["a", "b2", "a"]);
  });
  it("returns to the last player while nobody is on the page", () => {
    expect(backTarget([v("a"), v("b")], false)?.riotId).toBe("b#TR1");
  });
});
