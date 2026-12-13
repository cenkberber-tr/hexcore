// Abilities with several hits or more damage to wounded targets, in a combo.
import { describe, expect, it } from "vitest";
import { hitPlan, simulateCombo } from "../abilityRules";
import type { BinSpell } from "../championBin";

// Jhin's R as in CommunityDragon's jhin.bin.json (patch 26.23), trimmed.
const jhinR: BinSpell = {
  path: "Characters/Jhin/Spells/JhinRAbility/JhinR",
  dataValues: { Damage: [0, 64, 128, 192], FourthShotMultiplier: [2, 2, 2, 2], PercentMissingAmp: [3, 3, 3, 3], ADRatio: [0.25, 0.25, 0.25, 0.25] },
  effects: [],
  calcs: {
    DamageCalc: { __type: "GameCalculation", mFormulaParts: [{ __type: "NamedDataValueCalculationPart", mDataValue: "Damage" }] },
    MaxIncreaseCalc: {
      __type: "GameCalculationModified",
      mModifiedGameCalculation: "DamageCalc",
      mMultiplier: { __type: "SumOfSubPartsCalculationPart", mSubparts: [{ __type: "NumberCalculationPart", mNumber: 1 }, { __type: "NamedDataValueCalculationPart", mDataValue: "PercentMissingAmp" }] },
    },
  },
  cooldown: [],
  cost: [],
};

describe("hitPlan", () => {
  it("reads Jhin's R: four shots, the last ×2, +3× missing health", () => {
    const plan = hitPlan(jhinR, "DamageCalc", 1)!;
    expect(plan.hits).toBe(4);
    expect(plan.hitMult).toEqual([1, 1, 1, 2]);
    expect(plan.missing!(0.5)).toBeCloseTo(2.5);
  });
  it("finds a missing-health bonus in the data without a rule", () => {
    const other = { ...jhinR, path: "Characters/Someone/Spells/X/X" };
    const plan = hitPlan(other, "DamageCalc", 1)!;
    expect(plan.hits).toBe(1);
    expect(plan.missing!(1)).toBeCloseTo(4);
  });
  it("leaves plain rows alone", () => {
    expect(hitPlan({ ...jhinR, path: "Characters/X/Spells/Y/Y", calcs: { DamageCalc: jhinR.calcs.DamageCalc! } }, "DamageCalc", 1)).toBeNull();
  });
});

describe("simulateCombo", () => {
  it("counts finishers last, each hit against the health left", () => {
    const plan = hitPlan(jhinR, "DamageCalc", 1)!;
    // 500 from other damage first, then four shots of 100 against 1000 health.
    const { totals, hits } = simulateCombo([{ per: 100, count: 1, plan }, { per: 500, count: 1 }], 1000);
    expect(totals[1]).toBe(500);
    // Shot 1 at 50% missing: 100 × 2.5 = 250; then 75% → 325; then 100% → 400; last ×2 at 100% → 800.
    expect(hits[0]).toEqual([250, 325, 400, 800]);
    expect(totals[0]).toBe(1775);
  });
  it("starts from the target's missing health", () => {
    const plan = hitPlan({ ...jhinR, path: "Characters/X/Spells/Y/Y" }, "DamageCalc", 1)!;
    expect(simulateCombo([{ per: 100, count: 1, plan }], 1000, 0.5).totals[0]).toBe(250);
  });
});
