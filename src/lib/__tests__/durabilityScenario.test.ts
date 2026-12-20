import { describe, expect, it } from "vitest";
import { computeDurability, defaultAttackerProfile } from "../durabilityScenario";
import { compute } from "../scenario";
import type { ChampionBin } from "../championBin";

const tankBin: ChampionBin = {
  stats: {
    hp: 650,
    hpPerLevel: 110,
    mana: 350,
    manaPerLevel: 40,
    ad: 65,
    adPerLevel: 3.5,
    armor: 40,
    armorPerLevel: 5,
    mr: 32,
    mrPerLevel: 2.05,
    attackSpeed: 0.65,
    attackSpeedRatio: 0.65,
    attackSpeedPerLevel: 2,
    moveSpeed: 335,
    range: 125,
    adaptiveToAp: 0,
  },
  abilities: [],
};

function makeBase(alias: string, custom: { stat: "hp" | "armor" | "mr"; value: number }[] = []) {
  return compute({
    bin: tankBin,
    alias,
    level: 11,
    items: [],
    itemText: new Map(),
    perks: [],
    perkText: new Map(),
    values: {},
    custom,
    stacks: {},
    target: { bin: null, level: 11, hp: 1500, armor: 60, mr: 45 },
  });
}

describe("durabilityScenario", () => {
  it("calculates Thornmail + Rammus W reflection and Sunfire burn return damage", () => {
    const base = makeBase("Rammus", [
      { stat: "armor", value: 200 },
      { stat: "hp", value: 1000 },
    ]);
    const res = computeDurability(
      tankBin,
      "Rammus",
      base,
      { Q: 1, W: 5, E: 3, R: 2 },
      ["3075", "3068"], // Thornmail + Sunfire Aegis
      [],
      {},
      defaultAttackerProfile("adc"),
    );
    // Thornmail: 20 + 0.15 * bonusArmor; Rammus W: 15 + 0.15 * totalArmor + 0.15 * totalMr
    expect(res.reflection.perHitRaw).toBeGreaterThan(80);
    expect(res.reflection.perHitNet).toBeCloseTo(res.reflection.perHitRaw * (100 / 150), 1);
    expect(res.reflection.burnDpsRaw).toBeGreaterThan(30);
    expect(res.reflection.totalReturnNet).toBeGreaterThan(200);
    expect(res.reflection.sources.length).toBe(3);
  });

  it("applies Steelcaps, Randuin's, Frozen Heart, and Sterak's Gage cleanly against crit marksmen", () => {
    const base = makeBase("Ornn", [
      { stat: "armor", value: 150 },
      { stat: "hp", value: 1500 },
    ]);
    const adc = defaultAttackerProfile("adc");
    const naked = computeDurability(tankBin, "Ornn", base, { Q: 5, W: 3, E: 1, R: 2 }, [], [], {}, adc);
    const fullDef = computeDurability(
      tankBin,
      "Ornn",
      base,
      { Q: 5, W: 3, E: 1, R: 2 },
      ["3047", "3143", "3110", "3053", "3065"], // Steelcaps + Randuin + Frozen Heart + Sterak + Spirit Visage
      [8473], // Bone Plating
      {},
      adc,
    );
    expect(fullDef.mitigationPct).toBeGreaterThan(naked.mitigationPct);
    expect(fullDef.survivalSec).toBeGreaterThan(naked.survivalSec * 1.6);
    expect(fullDef.totalShields).toBeGreaterThan(1000); // Sterak's 60% bonus HP × Spirit Visage 1.25
    expect(fullDef.reflection.effectiveAttacksPerSec).toBeCloseTo(adc.attackSpeed * 0.8, 2);
  });

  it("generates all 2^k event combinations and 5 attacker archetype comparisons", () => {
    const base = makeBase("Alistar", [
      { stat: "armor", value: 120 },
      { stat: "hp", value: 1200 },
    ]);
    const res = computeDurability(
      tankBin,
      "Alistar",
      base,
      { Q: 5, W: 3, E: 1, R: 2 },
      ["3053", "3075"], // Sterak + Thornmail
      [8444], // Second Wind
      {},
      defaultAttackerProfile("adc"),
    );
    // 4 active axes (shields, Alistar R, healing, enemy pen) => 2^4 = 16 combinations
    expect(res.combinations.length).toBe(16);
    expect(res.combinations[0]!.survivalSec).toBeGreaterThan(res.combinations[15]!.survivalSec);
    expect(res.combinations.filter((c) => c.isCurrent).length).toBe(1);
    expect(res.archetypes.length).toBe(5);
  });
});
