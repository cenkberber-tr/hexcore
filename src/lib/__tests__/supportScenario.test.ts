import { describe, expect, it } from "vitest";
import type { ChampionBin } from "../championBin";
import { compute } from "../scenario";
import { computeSupport } from "../supportScenario";

const dummyBin: ChampionBin = {
  stats: {
    hp: 600,
    hpPerLevel: 90,
    mana: 400,
    manaPerLevel: 40,
    ad: 55,
    adPerLevel: 3,
    armor: 30,
    armorPerLevel: 4,
    mr: 30,
    mrPerLevel: 1.3,
    attackSpeed: 0.625,
    attackSpeedRatio: 0.625,
    attackSpeedPerLevel: 2,
    moveSpeed: 330,
    range: 550,
    adaptiveToAp: 1,
  },
  abilities: [
    {
      slot: "W",
      spells: [
        {
          path: "W",
          dataValues: { BaseHeal: [0, 100, 130, 160, 190, 220] },
          effects: [],
          calcs: {
            TotalHeal: {
              __type: "GameCalculation",
              mFormulaParts: [
                { __type: "NamedDataValueCalculationPart", mDataValue: "BaseHeal" },
                { __type: "StatByCoefficientCalculationPart", mStat: 0, mCoefficient: 0.5 },
              ],
            },
          },
          cooldown: [0, 8, 7, 6, 5, 4],
          cost: [0, 50, 55, 60, 65, 70],
        },
      ],
    },
    {
      slot: "E",
      spells: [
        {
          path: "E",
          dataValues: { BaseShield: [0, 80, 110, 140, 170, 200] },
          effects: [],
          calcs: {
            ShieldAmount: {
              __type: "GameCalculation",
              mFormulaParts: [{ __type: "NamedDataValueCalculationPart", mDataValue: "BaseShield" }],
            },
          },
          cooldown: [0, 10, 9, 8, 7, 6],
          cost: [0, 60, 60, 60, 60, 60],
        },
      ],
    },
  ],
};

describe("supportScenario", () => {
  it("computes healing, shielding, HSP, Grievous Wounds, and Revitalize", () => {
    const base = compute({
      bin: dummyBin,
      alias: "TestSupport",
      level: 11,
      items: [],
      itemText: new Map(),
      perks: [8453, 8214], // Revitalize + Aery
      perkText: new Map([[8453, "Gain 5% Heal and Shield Power."]]),
      values: {},
      custom: [
        { stat: "ap", value: 100 },
        { stat: "hsp", value: 20 },
      ],
      stacks: {},
      target: { bin: null, level: 11, hp: 1000, armor: 50, mr: 50 },
    });

    const ranks = { Q: 1, W: 5, E: 3, R: 2 };
    const normal = computeSupport(dummyBin, base, ranks, ["3107"], [8453, 8214], {}, { selfTarget: false, targetHpPct: 80, grievousWounds: false });
    const gwLow = computeSupport(dummyBin, base, ranks, ["3107"], [8453, 8214], {}, { selfTarget: false, targetHpPct: 30, grievousWounds: true });

    // W raw = 220 + 0.5 * 100 = 270; HSP = 25% (20 custom + 5 Revitalize) -> 270 * 1.25 = 337.5
    const wRow = normal.rows.find((r) => r.slot === "W")!;
    expect(wRow.raw).toBeCloseTo(270, 1);
    expect(wRow.effective).toBeCloseTo(337.5, 1);
    // Redemption + Aery shield procs included
    expect(normal.procs.some((p) => p.id === "3107")).toBe(true);
    expect(normal.procs.some((p) => p.id === "8214")).toBe(true);
    // Grievous Wounds reduces heal by 40%, while Revitalize <40% boosts shield by +10%
    const wGw = gwLow.rows.find((r) => r.slot === "W")!;
    expect(wGw.effective).toBeLessThan(wRow.effective);
    const eNormal = normal.rows.find((r) => r.slot === "E")!;
    const eLow = gwLow.rows.find((r) => r.slot === "E")!;
    expect(eLow.effective).toBeCloseTo(eNormal.effective * 1.1, 1);
  });
});
