// Item texts filled from the game's templates and item formulas. Tests run with
// the Turkish dictionary (the default language), so labels come out in Turkish.
import { describe, expect, it } from "vitest";
import { extractPack, itemTooltip, unresolvedReason, type TooltipPack } from "../itemTooltips";
import { wordDiff } from "../items";

// Shapes as in CommunityDragon's lol.stringtable.json and items.cdtb.bin.json (patch 26.23).
const strings = {
  entries: {
    item_cooldown: "%i:cooldown% (@Cooldown@ sec.)",
    item_3174_tooltip:
      "<passive>Plating</passive><br>Reduces damage from Attacks by %@DamageReduction*100@.<br><passive>Noxian Endurance</passive> {{ Item_Cooldown }}<br>Gain a <shield>@ShieldAmountCalc@</shield> shield for @ShieldDuration@ seconds.",
    item_3071_tooltip: "Grants <speed>@MSBonusSplit@ Move Speed</speed>.",
    item_melee_ranged_split: "{{ Item_Range_Mod_@ChampRange@ }}",
    item_range_mod_1: "{{ Item_Range_Type_Melee }}",
    item_range_type_melee: "(%i:meleeActive%@MeleeItemCalcValue@ | %i:rangedInactive%<if0is0>@RangedItemCalcValue@</if0is0>)",
    item_3155_tooltip: "Shield of <shield>{{ Item_Melee_Ranged_Split }}</shield>.",
    item_9999_tooltip: "Uses <b>@{5e4a31e2}@</b>.",
    spell_unrelated: "not an item string",
  },
};
const bin = {
  "Items/3174": {
    mFlatArmorMod: 35,
    mDataValues: [
      { mName: "DamageReduction", mValue: 0.1 },
      { mName: "Cooldown", mValue: 15 },
      { mName: "ShieldAmount", mValue: 0.08 },
      { mName: "ShieldDuration", mValue: 5 },
    ],
    mItemCalculations: {
      ShieldAmountCalc: {
        mFormulaParts: [
          { __type: "ByCharLevelBreakpointsCalculationPart", mLevel1Value: 90, mBreakpoints: [{ mLevel: 9, mBonusPerLevelAtAndAfter: 10 }] },
          { __type: "StatByNamedDataValueCalculationPart", mStat: 12, mStatFormula: 2, mDataValue: "ShieldAmount" },
        ],
      },
    },
  },
  "Items/3071": {
    mDataValues: [
      { mName: "MoveSpeedBonus", mValue: 20 },
      { mName: "RangedMod", mValue: 0.5 },
    ],
    mItemCalculations: { MSBonusSplit: { mFormulaParts: [{ __type: "NamedDataValueCalculationPart", mDataValue: "MoveSpeedBonus" }], mRangedMultiplier: { __type: "NamedDataValueCalculationPart", mDataValue: "RangedMod" } } },
  },
  "Items/3155": {
    mItemCalculations: {
      MeleeItemCalcValue: { mFormulaParts: [{ __type: "ByCharLevelInterpolationCalculationPart", mStartValue: 110, mEndValue: 280 }] },
      RangedItemCalcValue: { __type: "GameCalculationModified", mModifiedGameCalculation: "MeleeItemCalcValue", mMultiplier: { __type: "NumberCalculationPart", mNumber: 0.75 } },
    },
  },
  "Items/3174/Spells/3174Shield": { mScriptName: "3174Shield" },
};

const pack: TooltipPack = extractPack(strings, bin);

describe("item tooltip pack", () => {
  it("keeps only item strings and item records", () => {
    expect(pack.strings.spell_unrelated).toBeUndefined();
    expect(Object.keys(pack.items).sort()).toEqual(["3071", "3155", "3174"]);
    expect(pack.items["3174"]!.values.FlatArmorMod).toBe(35);
  });
});

describe("item tooltips", () => {
  it("fills level-scaled shields, ratios, cooldowns and *100 values", () => {
    const text = itemTooltip("3174", pack)!;
    expect(text).toContain("%10.");
    expect(text).toContain("(15 sec.)");
    // 90 at level 1, +10 a level from 9: 190 at 18; plus 8% bonus health.
    expect(text).toContain("<shield>90–190 (+%8 ilave can) (seviyeye göre)</shield>");
    expect(text).toContain("for 5 seconds");
  });
  it("writes melee/ranged splits as (melee | ranged)", () => {
    expect(itemTooltip("3071", pack)).toBe("Grants <speed>(yakın dövüş 20 | menzilli 10) Move Speed</speed>.");
    expect(itemTooltip("3155", pack)).toBe("Shield of <shield>(yakın dövüş 110–280 (seviyeye göre) | menzilli 82,5–210 (seviyeye göre))</shield>.");
  });
  it("gives up on values it can't read, so the Data Dragon text is used", () => {
    expect(itemTooltip("9999", pack)).toBeNull();
    expect(unresolvedReason("9999", pack)).toBe("{5e4a31e2}");
    expect(itemTooltip("1234", pack)).toBeNull();
  });
});

describe("text changes", () => {
  it("joins words changed together into one phrase", () => {
    const d = wordDiff("within the last 3 seconds of a kill", "soon after a kill");
    expect(d.filter((p) => p.type === "del").map((p) => p.text)).toEqual(["within the last 3 seconds of"]);
    expect(d.filter((p) => p.type === "add").map((p) => p.text)).toEqual(["soon after"]);
  });
});
