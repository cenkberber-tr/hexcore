import { describe, expect, it } from "vitest";
import { headToHead, levelOf, recordTone, standsOut, teamProfile, type ChampionTraits } from "../enemyIntel";

const champ = (damageType: string, damage: number, durability = 1, crowdControl = 1, mobility = 1): ChampionTraits => ({ tacticalInfo: { damageType }, playstyleInfo: { damage, durability, crowdControl, mobility } });

describe("enemyIntel", () => {
  it("splits the team's damage by who deals it", () => {
    expect(teamProfile([champ("kPhysical", 3), champ("kPhysical", 3)])?.physical).toBe(100);
    expect(teamProfile([champ("kPhysical", 3), champ("kMagic", 3)])?.physical).toBe(50);
    // A tank's magic damage barely counts beside a carry's.
    expect(teamProfile([champ("kPhysical", 3), champ("kMagic", 1, 3)])?.physical).toBe(90);
    expect(teamProfile([champ("kMixed", 2)])?.physical).toBe(50);
  });
  it("averages only the champions it knows", () => {
    expect(teamProfile([undefined, champ("kMagic", 2, 3, 2, 1)])).toMatchObject({ count: 1, durability: 3, crowdControl: 2, mobility: 1 });
    expect(teamProfile([undefined])).toBeNull();
    expect([1, 2, 2.6].map(levelOf)).toEqual([0, 1, 2]);
  });
  it("says what your team lacks and what the enemy is weak to", () => {
    const of = (list: ChampionTraits[], side: "ally" | "enemy") => standsOut(teamProfile(list)!, side);
    const ad = champ("kPhysical", 3, 1, 2);
    const ap = champ("kMagic", 3, 1, 2);
    const tank: ChampionTraits = { ...champ("kMagic", 1, 2, 3), roles: ["tank", "support"] };
    expect(of([ad, ap, ap], "ally")).toBe("noFront");
    // One tank is enough to stand in front, however soft the others are.
    expect(of([ad, ap, ap, ad, tank], "ally")).toBeNull();
    expect(of([ad, ap, champ("kPhysical", 2, 3, 2)], "ally")).toBeNull();
    expect(of([ad, ad, ad, tank], "ally")).toBe("onlyPhysical");
    expect(of([ap, ap, tank], "ally")).toBe("onlyMagic");
    expect(of([champ("kPhysical", 3), champ("kMagic", 3), champ("kMagic", 2, 3)], "ally")).toBe("littleControl");
    expect(of([ad, ad, ad], "enemy")).toBe("armor");
    expect(of([ap, ap, tank], "enemy")).toBe("magicResist");
    expect(of([ad, ap, tank], "enemy")).toBeNull();
    // Two champions say little about a team.
    expect(of([ad, ad], "enemy")).toBeNull();
  });
  it("reads your side of a pairing from either list", () => {
    const c = { beatenBy: [{ championId: 1, winRate: 0.54, games: 900 }], beats: [{ championId: 2, winRate: 0.56, games: 500 }] };
    expect(headToHead(1, c)?.winRate).toBeCloseTo(54);
    expect(headToHead(2, c)?.winRate).toBeCloseTo(44);
    expect(headToHead(3, c)).toBeNull();
    expect(headToHead(0, c)).toBeNull();
  });
  it("doesn't colour a record of one or two games", () => {
    expect(recordTone(1, 0)).toBe("none");
    expect(recordTone(3, 33)).toBe("bad");
    expect(recordTone(4, 50)).toBe("good");
  });
});
