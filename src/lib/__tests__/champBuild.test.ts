import { describe, expect, it } from "vitest";
import { pickBest, type BuildOption, type ChampBuild } from "../champBuild";
import { adviseItems } from "../itemAdvice";
import type { DDChampion } from "../ddragon";
import type { DDItem } from "../items";

const opt = <T,>(value: T, play: number, winRate: number, pickRate: number): BuildOption<T> => ({ value, play, win: Math.round(play * winRate), pickRate });

describe("pickBest", () => {
  it("prefers a common good option over a rare great one", () => {
    const best = pickBest([opt("common", 5000, 0.54, 0.6), opt("rare", 40, 0.7, 0.04), opt("other", 2000, 0.5, 0.3)]);
    expect(best?.value).toBe("common");
  });

  it("among common options, takes the better win rate", () => {
    const best = pickBest([opt("a", 3000, 0.5, 0.5), opt("b", 2500, 0.53, 0.4)]);
    expect(best?.value).toBe("b");
  });

  it("falls back to every option when none is common", () => {
    expect(pickBest([opt("x", 10, 0.5, 0.01)])?.value).toBe("x");
    expect(pickBest([])).toBeNull();
  });
});

const champ = (key: number, id: string, tags: string[], info: DDChampion["info"]): DDChampion => ({ id, key: String(key), name: id, title: "", blurb: "", tags, partype: "", info });
const item = (name: string, tags: string[], description = ""): DDItem => ({
  name,
  description,
  plaintext: "",
  image: { full: "" },
  gold: { base: 0, total: 3000, sell: 0, purchasable: true },
  tags,
  maps: { "11": true },
});

describe("adviseItems", () => {
  const items: Record<string, DDItem> = {
    "3071": item("Black Cleaver", ["Damage", "ArmorPenetration"]),
    "3026": item("Guardian Angel", ["Armor", "Damage"]),
    "3156": item("Maw", ["SpellBlock", "Damage"]),
    "3033": item("Mortal Reminder", ["Damage"], "<passive>Sepsis:</passive> applies Grievous Wounds"),
    "6676": item("Collector", ["Damage"]),
  };
  const build: ChampBuild = {
    championId: 1,
    runes: [],
    starter: [opt([1055, 2003], 4000, 0.5, 0.9)],
    core: [opt([6676, 3031, 3036], 1600, 0.54, 0.5)],
    boots: [opt([3006], 1700, 0.5, 0.5)],
    lastItems: [opt([3026], 900, 0.55, 0.2), opt([3156], 500, 0.53, 0.1), opt([3033], 600, 0.52, 0.15), opt([3071], 300, 0.5, 0.08)],
    skills: [],
    spells: [],
  };
  const ad = (k: number, id: string) => champ(k, id, ["Fighter"], { attack: 9, defense: 5, magic: 1, difficulty: 5 });
  const dd = new Map<number, DDChampion>([
    [10, ad(10, "Darius")],
    [11, ad(11, "Jinx")],
    [12, ad(12, "Zed")],
    [13, champ(13, "Soraka", ["Support", "Mage"], { attack: 2, defense: 5, magic: 8, difficulty: 3 })],
  ]);

  it("picks the blended core, boots and starter", () => {
    const a = adviseItems(build, [], dd, items);
    expect(a.core).toEqual([6676, 3031, 3036]);
    expect(a.boots).toBe(3006);
    expect(a.starter).toEqual([1055, 2003]);
    expect(a.situational).toEqual([]);
  });

  it("adds armor into an AD-heavy team and anti-heal into healers", () => {
    const a = adviseItems(build, [10, 11, 12, 13], dd, items);
    expect(a.situational).toContainEqual({ id: 3026, reason: "ad" });
    expect(a.situational).toContainEqual({ id: 3033, reason: "heal" });
    expect(a.situational.some((s) => s.reason === "ap")).toBe(false);
  });
});
