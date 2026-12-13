import { describe, expect, it } from "vitest";
import { autoCount, itemProcs } from "../comboProcs";
import type { CalcStats } from "../championBin";
import type { ItemGameData } from "../itemTooltips";

const stats: CalcStats = {
  level: 9,
  ap: 100,
  ad: 150,
  baseAd: 100,
  armor: 80,
  baseArmor: 80,
  mr: 40,
  baseMr: 40,
  hp: 1800,
  baseHp: 1800,
  mana: 0,
  baseMana: 0,
  attackSpeed: 1,
  bonusAttackSpeed: 0,
  moveSpeed: 345,
  critChance: 0,
  critDamage: 1.75,
  lethality: 0,
  range: 125,
};

// Shapes copied from items.cdtb.bin.json (2026-12-03).
const items: Record<string, ItemGameData> = {
  // Sheen: 100% base AD.
  "3057": { values: {}, calcs: { SpellbladeDamage: { mFormulaParts: [{ mStat: 2, mStatFormula: 1, mCoefficient: 1, __type: "StatByCoefficientCalculationPart" }] } } },
  // Lich Bane: 75% base AD + 45% AP.
  "3100": {
    values: { SpellbladeADRatio: 0.75, LichBaneAPValue: 0.45 },
    calcs: {
      SpellbladeDamage: {
        mFormulaParts: [
          { mStat: 2, mStatFormula: 1, mDataValue: "SpellbladeADRatio", __type: "StatByNamedDataValueCalculationPart" },
          { mDataValue: "LichBaneAPValue", __type: "StatByNamedDataValueCalculationPart" },
        ],
      },
    },
  },
  // Kraken Slayer: 150 (+5 per level from 9), ranged ×0.8.
  "6672": {
    values: { RangedDamageMultiplier: 0.8 },
    calcs: {
      DamageAmount: {
        mFormulaParts: [{ mLevel1Value: 150, mBreakpoints: [{ mLevel: 9, mBonusPerLevelAtAndAfter: 5 }], __type: "ByCharLevelBreakpointsCalculationPart" }],
        mRangedMultiplier: { mDataValue: "RangedDamageMultiplier", __type: "NamedDataValueCalculationPart" },
      },
    },
  },
  "3087": { values: { ChainDamage: 60 }, calcs: {} },
};

describe("combo counts", () => {
  const shape = { attacks: 12, abilities: 2 };
  it("follows each rule", () => {
    expect(autoCount({ kind: "onhit" }, shape)).toBe(12);
    expect(autoCount({ kind: "every", n: 3 }, shape)).toBe(4);
    // Statikk Shiv: charged at the start, again after 11 more attacks.
    expect(autoCount({ kind: "energized", per: 11 }, shape)).toBe(2);
    expect(autoCount({ kind: "energized", per: 11 }, { attacks: 11, abilities: 0 })).toBe(1);
    expect(autoCount({ kind: "spellblade" }, shape)).toBe(2);
    expect(autoCount({ kind: "spellblade" }, { attacks: 1, abilities: 4 })).toBe(1);
    expect(autoCount({ kind: "attacks", n: 3 }, { attacks: 2, abilities: 4 })).toBe(0);
    expect(autoCount({ kind: "hits", n: 3 }, { attacks: 2, abilities: 1 })).toBe(1);
    expect(autoCount({ kind: "ability" }, { attacks: 5, abilities: 0 })).toBe(0);
  });
});

describe("item damage in the combo", () => {
  it("keeps only the strongest spellblade", () => {
    const procs = itemProcs(["3057", "3100", "6672", "3087"], items, false, stats, 2000);
    expect(procs.map((p) => p.itemId).sort()).toEqual(["3087", "3100", "6672"]);
    const lich = procs.find((p) => p.itemId === "3100")!;
    expect(lich.amount(stats, 2000)).toBeCloseTo(75 + 45);
  });

  it("scales with level and range", () => {
    const melee = itemProcs(["6672"], items, false, stats, 2000)[0]!;
    const ranged = itemProcs(["6672"], items, true, stats, 2000)[0]!;
    expect(melee.amount(stats, 2000)).toBeCloseTo(155);
    expect(ranged.amount(stats, 2000)).toBeCloseTo(155 * 0.8);
    expect(melee.amount({ ...stats, level: 1 }, 2000)).toBeCloseTo(150);
  });
});
