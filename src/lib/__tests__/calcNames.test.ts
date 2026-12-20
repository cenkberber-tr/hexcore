// Turkish names for ability values from the game files.
import { describe, expect, it } from "vitest";
import { calcLabelTr } from "../calcNames";
import { damageCalcs, healCalcs, shieldCalcs, type BinSpell } from "../championBin";

describe("ability value names", () => {
  it.each([
    ["DamagePerSecond", "Saniye Başına Hasar"],
    ["BurstDamage", "Ani Hasar"],
    ["MaxDamageTooltip", "Azami Hasar"],
    ["MinDamageTooltip", "Asgari Hasar"],
    ["R2Damage", "R2 Hasarı"],
    ["ShockwaveDamage", "Şok Dalgası Hasarı"],
    ["BleedDamageOverDurationTooltip", "Süre Boyunca Kanama Hasarı"],
    ["BleedMaxDamageOverDurationTooltip", "Süre Boyunca Azami Kanama Hasarı"],
    ["TotalAoEDamage", "Toplam Alan Hasarı"],
    ["WallHitDamage", "Duvara Çarpma Hasarı"],
    ["TotalAttackBonusDamage", "Toplam İlave Saldırı Hasarı"],
    ["TotalMagicDamage", "Toplam Büyü Hasarı"],
    ["PhysicalDamage", "Fiziksel Hasar"],
    ["ShieldAmount", "Kalkan"],
    ["DamageDone", "Hasar"],
    ["PassiveProcDamage", "Pasif Tetikleme Hasarı"],
    ["DeathsDaughterDamage", "Ölümün Kızı Hasarı"],
    ["Tooltip_QQDamage", "QQ Hasarı"],
    ["Tooltip_WWShieldAmount", "WW Kalkanı"],
    ["TotalDamage3", "3 İğne Toplam Hasarı"],
    ["AftershockDamage", "Artçı Şok Hasarı"],
    ["SubesquentDamage", "Sonraki İsabet Hasarı"],
  ])("%s → %s", (name, tr) => expect(calcLabelTr(name)).toBe(tr));

  it("leaves names with unknown words alone", () => {
    expect(calcLabelTr("ZoeBubbleDamage")).toBeNull();
    expect(calcLabelTr("{5e4a31e2}")).toBeNull();
  });
});

describe("calc filters", () => {
  it("excludes percentages, cooldowns, costs, shield amounts from damage, and health/mana/energy from heal", () => {
    const sp: BinSpell = {
      path: "test",
      dataValues: {},
      effects: [],
      cooldown: [],
      cost: [],
      calcs: {
        TotalDamage: {},
        RampageBonusDamagePerc: {},
        Tooltip_WWShieldAmount: {},
        DamageReductionCalc: {},
        EnergyRestore: {},
        ManaRestore: {},
        SkaarlHealth: {},
        HealCooldown: {},
        TotalHeal: {},
        ShieldCooldown: {},
        ShieldAPRatioTooltip: {},
        TotalShield: {},
      },
    };
    expect(damageCalcs(sp)).toEqual(["TotalDamage"]);
    expect(healCalcs(sp)).toEqual(["TotalHeal"]);
    expect(shieldCalcs(sp)).toEqual(["Tooltip_WWShieldAmount", "TotalShield"]);
  });
});
