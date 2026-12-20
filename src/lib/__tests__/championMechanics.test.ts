import { describe, expect, it } from "vitest";
import type { ChampionBin } from "../championBin";
import { compute } from "../scenario";
import { buildAugments, type ArenaAugment } from "../augments";

const baseBin: ChampionBin = {
  stats: {
    hp: 600,
    hpPerLevel: 100,
    mana: 400,
    manaPerLevel: 40,
    ad: 60,
    adPerLevel: 3,
    armor: 35,
    armorPerLevel: 4,
    mr: 32,
    mrPerLevel: 1.5,
    attackSpeed: 0.65,
    attackSpeedRatio: 0.65,
    attackSpeedPerLevel: 2.5,
    moveSpeed: 345,
    range: 175,
    adaptiveToAp: 0,
  },
  abilities: [],
};

const runFor = (
  alias: string,
  opts: {
    level?: number;
    ranks?: { Q: number; W: number; E: number; R: number };
    values?: Record<string, number>;
    custom?: { stat: "hp" | "ad" | "ap" | "ms" | "msPct" | "crit" | "armor" | "mr" | "as"; value: number }[];
  } = {},
) =>
  compute({
    bin: baseBin,
    alias,
    level: opts.level ?? 18,
    ranks: opts.ranks ?? { Q: 5, W: 5, E: 5, R: 3 },
    items: [],
    itemText: new Map(),
    perks: [],
    perkText: new Map(),
    values: opts.values ?? {},
    custom: opts.custom ?? [],
    stacks: {},
    target: { bin: null, level: 18, hp: 2000, armor: 100, mr: 100 },
  });

describe("championMechanics", () => {
  it("grants Aphelios Q AD, W Attack Speed, and E Lethality", () => {
    const r = runFor("Aphelios", { level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 } });
    // At level 18 with 5/5/5 ranks, defaults auto-scale to 6/6/6: 30 AD, 54% AS, 33 Lethality
    expect(r.stats.lethality).toBeCloseTo(33, 1);
    expect(r.stats.bonusAd).toBeCloseTo(30, 1);
    expect(r.stats.bonusAs).toBeGreaterThan(54);
  });

  it("converts Hecarim bonus Move Speed into bonus AD via Warpath", () => {
    const slow = runFor("Hecarim", { level: 18 });
    const fast = runFor("Hecarim", { level: 18, custom: [{ stat: "ms", value: 100 }] });
    expect(fast.stats.bonusAd).toBeGreaterThan(slow.stats.bonusAd + 10);
  });

  it("applies Darius E Armor Penetration and Mordekaiser E Magic Penetration by rank", () => {
    const d = runFor("Darius", { ranks: { Q: 5, W: 1, E: 5, R: 3 } });
    expect(d.stats.armorPen).toBe(40);
    const m = runFor("Mordekaiser", { ranks: { Q: 5, W: 1, E: 5, R: 3 } });
    expect(m.stats.magicPen).toBe(15);
  });

  it("converts Pyke bonus HP to bonus AD and keeps HP at base", () => {
    const p = runFor("Pyke", { level: 18, custom: [{ stat: "hp", value: 700 }] });
    expect(p.stats.hp).toBeCloseTo(p.stats.baseHp, 1);
    expect(p.stats.bonusAd).toBeCloseTo(50, 1);
  });

  it("applies Vladimir Crimson Pact non-recursively", () => {
    const v = runFor("Vladimir", { level: 18, custom: [{ stat: "hp", value: 600 }, { stat: "ap", value: 100 }] });
    // AP gains 600/30 = 20 -> 120; HP gains 100*1.6 = 160 -> bonusHp = 760
    expect(v.stats.ap).toBeCloseTo(120, 1);
    expect(v.stats.hp - v.stats.baseHp).toBeCloseTo(760, 1);
  });

  it("applies Yasuo excess crit to AD and Nilah crit to armor pen", () => {
    const y = runFor("Yasuo", { level: 18, custom: [{ stat: "crit", value: 75 }] });
    // 75*2 = 150% crit -> capped 100%, 50 excess * 0.4 = +20 AD
    expect(y.stats.crit).toBe(100);
    expect(y.stats.bonusAd).toBeCloseTo(20, 1);

    const n = runFor("Nilah", { level: 18, custom: [{ stat: "crit", value: 100 }] });
    expect(n.stats.armorPen).toBeCloseTo(33, 1);
  });

  it("filters out kEventChoice non-augments and keeps Kiwi ARAM: Mayhem augments", () => {
    const arena: ArenaAugment[] = [
      { id: 358, apiName: "GoHWolf", name: "Kurdun Hiddeti", rarity: 4, desc: "Event", dataValues: {}, calculations: {} },
    ];
    const client = [
      { id: 358, augmentNameId: "GoHWolf", nameTRA: "Kurdun Hiddeti", augmentSmallIconPath: "/wolf.png", rarity: "kEventChoice" },
      {
        id: 2076,
        augmentNameId: "TitansPulse",
        nameTRA: "Azmini Kaybetme",
        augmentSmallIconPath: "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/GenericAbilityAugmentIcon_Silver.png",
        rarity: "kSilver",
      },
    ];
    const list = buildAugments(client, arena);
    expect(list.some((a) => a.id === 358)).toBe(false);
    expect(list.find((a) => a.id === 2076)?.mode).toBe("mayhem");
  });
});
