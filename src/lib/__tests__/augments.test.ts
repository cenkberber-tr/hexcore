import { describe, expect, it } from "vitest";
import { arenaStats, buildAugments, mayhemStats, type AramMayhemDataset, type AramMayhemSearchIndex, type ArenaAugment } from "../augments";
import { compute } from "../scenario";
import type { ChampionBin } from "../championBin";

// Shapes copied from cdragon/arena/en_us.json (2026-12-03).
const arena: ArenaAugment[] = [
  { id: 1, apiName: "WitchfulThinking", desc: "Gain <scaleAP>%i:scaleAP% @AP@ Ability Power</scaleAP>.", dataValues: { AP: [60, 60, 120, 180], MaxLevel: [3, 3, 3, 3] }, calculations: {} },
  { id: 2, apiName: "Deft", desc: "Gain <attackSpeed>%i:scaleAS% @AttackSpeed*100@% Attack Speed</attackSpeed>.", dataValues: { AttackSpeed: [0.6, 0.6, 0.8, 1.3] }, calculations: {} },
  { id: 3, apiName: "Dashing", desc: "Your dash, leap, blink, or teleport Abilities gain @Haste@ Ability Haste.", dataValues: { Haste: [200, 200] }, calculations: {} },
  { id: 4, apiName: "Dematerialize", desc: "Gain @AdaptiveForce@ Adaptive Force on takedown, once per champion per round.", dataValues: { AdaptiveForce: [10, 10] }, calculations: {} },
  {
    id: 5,
    apiName: "TheBrutalizer",
    desc: "Gain <scaleAD>@AD@ Attack Damage</scaleAD>, <scaleAH>@AH@ Ability Haste</scaleAH>, and <scaleLethality>@Lethality@ Lethality</scaleLethality>.",
    dataValues: { AD: [20, 20], AH: [15, 15], Lethality: [15, 15] },
    calculations: {},
  },
  { id: 6, apiName: "ADAPt", desc: "Convert Bonus Attack Damage to Ability Power. Gain <scaleAP>@APAmp*100@% Ability Power</scaleAP>.", dataValues: { APAmp: [0.15, 0.1, 0.2] }, calculations: {} },
  { id: 7, apiName: "CelestialBody", desc: "Gain @Health@ Health, but you deal @DamageReduction*100@% less damage.", dataValues: { Health: [1000, 1000, 2000], DamageReduction: [0.1, 0.1] }, calculations: {} },
];

const dummyBin: ChampionBin = {
  stats: {
    hp: 600,
    hpPerLevel: 100,
    mana: 400,
    manaPerLevel: 50,
    ad: 60,
    adPerLevel: 3,
    armor: 35,
    armorPerLevel: 4,
    mr: 32,
    mrPerLevel: 2,
    attackSpeed: 0.65,
    attackSpeedRatio: 0.65,
    attackSpeedPerLevel: 2.5,
    moveSpeed: 340,
    range: 175,
    adaptiveToAp: 0,
  },
  abilities: [],
};

describe("augment stats (Arena)", () => {
  it("reads plain stat gains by level", () => {
    expect(arenaStats(arena[0]!, 1)).toEqual([{ stat: "ap", value: 60 }]);
    expect(arenaStats(arena[0]!, 2)).toEqual([{ stat: "ap", value: 120 }]);
    expect(arenaStats(arena[1]!, 1)).toEqual([{ stat: "as", value: 60 }]);
    expect(arenaStats(arena[4]!, 1)).toEqual([
      { stat: "ad", value: 20 },
      { stat: "ah", value: 15 },
      { stat: "lethality", value: 15 },
    ]);
    expect(arenaStats(arena[6]!, 1)).toEqual([{ stat: "hp", value: 1000 }]);
  });

  it("leaves out conditional gains", () => {
    expect(arenaStats(arena[2]!, 1)).toEqual([]);
    expect(arenaStats(arena[3]!, 1)).toEqual([]);
  });

  it("keeps an Ability Power increase as a multiplier", () => {
    expect(arenaStats(arena[5]!, 1)).toEqual([{ stat: "ap", value: 0.1, amp: true }]);
  });
});

describe("augment stats (ARAM: Mayhem via arammayhem.com)", () => {
  it("extracts flat, level-scaled, dual-pen and % amp stats cleanly", () => {
    expect(mayhemStats("Grants 60 ability haste.", "recursion", 11)).toEqual([{ stat: "ah", value: 60 }]);
    expect(mayhemStats("Increases attack damage by 20%.", "blunt_force", 11)).toEqual([{ stat: "ad", value: 0.2, amp: true }]);
    expect(mayhemStats("Gain 20 Armor, then increase your bonus Armor by 25%.", "fortified", 11)).toEqual([
      { stat: "armor", value: 0.25, amp: true, bonusOnly: true },
      { stat: "armor", value: 20 },
    ]);
    expect(mayhemStats("Gain 20 Magic Resist, then increase your bonus Magic Resist by 25%.", "mystic_guard", 11)).toEqual([
      { stat: "mr", value: 0.25, amp: true, bonusOnly: true },
      { stat: "mr", value: 20 },
    ]);
    expect(mayhemStats("Grants 20 to 80 ability power.", "witchful_thinking", 1)).toEqual([{ stat: "ap", value: 20 }]);
    expect(mayhemStats("Grants 20 to 80 ability power.", "witchful_thinking", 18)).toEqual([{ stat: "ap", value: 80 }]);
    expect(mayhemStats("Grants 18% armor penetration and magic penetration.", "thread_the_needle", 11)).toEqual([
      { stat: "armorPen", value: 18 },
      { stat: "magicPen", value: 18 },
    ]);
    expect(mayhemStats("Grants 35% bonus health, 15% adaptive force, and 50% increased size.", "goliath", 11)).toEqual([
      { stat: "hp", value: 0.35, amp: true, bonusOnly: true },
      { stat: "adaptive", value: 0.15, amp: true },
    ]);
    expect(
      mayhemStats(
        "Your champion abilities deal 35% increased damage and you gain 70 ability haste and 35% increased healing and shielding from all sources, but your ultimate ability is permanently sealed.",
        "back_to_basics",
        11,
      ),
    ).toEqual([
      { stat: "ah", value: 70 },
      { stat: "hsp", value: 35 },
    ]);
    expect(
      mayhemStats("Your abilities can now critically strike. Additionally, gain 25% (+ 4.5% per 100 AP) critical strike chance.", "jeweled_gauntlet", 11),
    ).toEqual([{ stat: "crit", value: 25 }]);
  });

  it("ignores conditional, takedown, conversion-rate, and slot-specific haste text", () => {
    expect(mayhemStats("Gain 40 to 100 adaptive force for 3 seconds upon gaining a shield (5 second cooldown).", "mighty_shield", 11)).toEqual([]);
    expect(mayhemStats("Your champion's first basic ability (Q) gains 100 ability haste.", "bread_and_butter", 11)).toEqual([]);
    expect(mayhemStats("Gain 50 Ultimate Ability Haste.", "ultimate_recursion", 11)).toEqual([]);
    expect(mayhemStats("Gain 60% bonus movement speed towards enemy champions below 40% of their maximum health.", "kill_secured", 11)).toEqual([]);
    expect(
      mayhemStats(
        "Convert all of your bonus attack damage into ability power at a rate of 1 ability power per 0.6 bonus attack damage. Additionally, increase your ability power by 15%.",
        "adapt",
        11,
      ),
    ).toEqual([{ stat: "ap", value: 0.15, amp: true }]);
    expect(
      mayhemStats(
        "Convert all of your ability power into bonus attack damage at a rate of 1 bonus attack damage per 1.66 ability power. Additionally, increase your total attack damage by 15%.",
        "escapade",
        11,
      ),
    ).toEqual([{ stat: "ad", value: 0.15, amp: true }]);
    expect(
      mayhemStats(
        "Convert all of your bonus attack speed into ability haste at a rate of 0.65 ability haste per 1% bonus attack speed. Additionally, your abilities' total cooldowns are reduced by 10%.",
        "purist___caster",
        11,
      ),
    ).toEqual([]);
  });
});

describe("augment list", () => {
  const clientTr = [
    { id: 1, augmentNameId: "WitchfulThinking", nameTRA: "Abra Kadabra", augmentSmallIconPath: "/a.png", rarity: "kSilver" },
    { id: 1001, augmentNameId: "ARAM_WitchfulThinking", nameTRA: "Abra Kadabra", augmentSmallIconPath: "/a.png", rarity: "kSilver" },
    { id: 1002, augmentNameId: "ARAM_Firebrand", nameTRA: "Ateş Damgası", augmentSmallIconPath: "/b.png", rarity: "kGold" },
    { id: 1424, augmentNameId: "Kiwi_RetiredThing", nameTRA: "???", augmentSmallIconPath: "/x.png", rarity: "kSilver" },
    { id: 2076, augmentNameId: "TitansPulse", nameTRA: "Azmini Kaybetme", augmentSmallIconPath: "/Kiwi/t.png", rarity: "kSilver" },
    { id: 99, augmentNameId: "OldThing", nameTRA: "Eski", augmentSmallIconPath: "/c.png", rarity: "kGold" },
    { id: 500, augmentNameId: "GoHTahmKench", nameTRA: "Tahm Kench", augmentSmallIconPath: "/g.png", rarity: "kEventChoice" },
  ];
  const clientEn = [
    { id: 1, augmentNameId: "WitchfulThinking", nameTRA: "Witchful Thinking", augmentSmallIconPath: "/a.png", rarity: "kSilver" },
    { id: 1001, augmentNameId: "ARAM_WitchfulThinking", nameTRA: "Witchful Thinking", augmentSmallIconPath: "/a.png", rarity: "kSilver" },
    { id: 1002, augmentNameId: "ARAM_Firebrand", nameTRA: "Firebrand", augmentSmallIconPath: "/b.png", rarity: "kGold" },
    { id: 1424, augmentNameId: "Kiwi_RetiredThing", nameTRA: "???", augmentSmallIconPath: "/x.png", rarity: "kSilver" },
    { id: 2076, augmentNameId: "TitansPulse", nameTRA: "Stay Resolute", augmentSmallIconPath: "/Kiwi/t.png", rarity: "kSilver" },
  ];

  it("splits modes and filters out kEventChoice when offline", () => {
    const list = buildAugments(clientTr, arena);
    expect(list.some((a) => a.id === 500)).toBe(false);
    expect(list.some((a) => a.id === 99)).toBe(false);
    const mayhem = list.find((a) => a.id === 1001)!;
    expect(mayhem.borrowed).toBe(true);
    expect(mayhem.stats(1)).toEqual([{ stat: "ap", value: 60 }]);
  });

  it("uses arammayhem.com active pool, excludes retired Kiwi entries, and attaches live stats & combos", () => {
    const amData: AramMayhemDataset = {
      rows: [
        { augmentId: "witchful_thinking", name: { en: "Witchful Thinking" }, rarity: "silver", retiredPatch: null, pickRate: 25.4 },
        { augmentId: "stay_resolute", name: { en: "Stay Resolute" }, rarity: "silver", retiredPatch: null, pickRate: 7.47 },
      ],
    };
    const amSearch: AramMayhemSearchIndex = {
      augments: [
        { id: "witchful_thinking", name: { en: "Witchful Thinking" }, description: { en: "Grants 20 to 80 [stat:ap]ability power[/stat]." } },
        { id: "stay_resolute", name: { en: "Stay Resolute" }, description: { en: "When your chosen ability damages enemy champions, gain the required number of Armor and Magic Resistance." } },
      ],
      combos: [{ championId: "Brand", augmentIds: ["witchful_thinking"] }],
    };
    const list = buildAugments(clientTr, arena, null, clientEn, amData, amSearch);
    const mayhem = list.filter((a) => a.mode === "mayhem");
    expect(mayhem.map((a) => a.name).sort()).toEqual(["Abra Kadabra", "Azmini Kaybetme"]);
    // Retired ??? is gone
    expect(mayhem.some((a) => a.id === 1424)).toBe(false);
    const wt = mayhem.find((a) => a.amId === "witchful_thinking")!;
    expect(wt.fromAramMayhem).toBe(true);
    expect(wt.borrowed).toBe(false);
    expect(wt.synergyChamps).toEqual(["Brand"]);
    expect(wt.stats(1, { level: 18 } as never)).toEqual([{ stat: "ap", value: 80 }]);

    // Ability-bound augment detection + Turkish {{SpellName}} substitution
    const sr = mayhem.find((a) => a.amId === "stay_resolute")!;
    expect(sr.abilityBound).toBe(true);
    const strings = {
      kiwi_titanspulse_summary: "{{Spellname}} ile rakip şampiyonlara hasar verdiğinde @ARMR_Inc@ <scaleArmor>Zırh</scaleArmor> ve <scaleMR>Büyü Direnci</scaleMR> kazanırsın.",
    };
    expect(sr.desc(1, undefined, strings)).toBe("Seçtiğin yetenek ile rakip şampiyonlara hasar verdiğinde Zırh ve Büyü Direnci kazanırsın.");
    expect(sr.desc(1, undefined, strings, "Galeyan (Q)")).toBe("Galeyan (Q) ile rakip şampiyonlara hasar verdiğinde Zırh ve Büyü Direnci kazanırsın.");
  });

  it("fills live ARAM: Mayhem numbers into official Riot Turkish stringtable templates", () => {
    const clientTrBar = [
      { id: 2050, augmentNameId: "HandOfBaron", nameTRA: "Baron'un Yaveri", augmentSmallIconPath: "/Kiwi/b.png", rarity: "kPrismatic" },
      { id: 2051, augmentNameId: "ARAM_Eureka", nameTRA: "Evreka!", augmentSmallIconPath: "/Kiwi/e.png", rarity: "kPrismatic" },
    ];
    const clientEnBar = [
      { id: 2050, augmentNameId: "HandOfBaron", nameTRA: "Hand of Baron", augmentSmallIconPath: "/Kiwi/b.png", rarity: "kPrismatic" },
      { id: 2051, augmentNameId: "ARAM_Eureka", nameTRA: "Eureka", augmentSmallIconPath: "/Kiwi/e.png", rarity: "kPrismatic" },
    ];
    const amData: AramMayhemDataset = {
      rows: [
        { augmentId: "hand_of_baron", name: { en: "Hand of Baron" }, rarity: "prismatic", retiredPatch: null },
        { augmentId: "eureka", name: { en: "Eureka" }, rarity: "prismatic", retiredPatch: null },
      ],
    };
    const amSearch: AramMayhemSearchIndex = {
      augments: [
        { id: "hand_of_baron", name: { en: "Hand of Baron" }, description: { en: "Gain 33% Adaptive Force. Nearby allied minions are greatly empowered." } },
        { id: "eureka", name: { en: "Eureka" }, description: { en: "Gain ability haste equal to 30% AP." } },
      ],
    };
    const strings = {
      kiwi_aram_handofbaron_tooltip: "<scaleAP>%@AFAmp*100@ Değişken Kuvvet</scaleAP> kazanırsın. Yakındaki dost minyonlar büyük ölçüde güçlenir.",
      cherry_eureka_summary: "<scaleAbilityHaste>Yetenek hızın</scaleAbilityHaste> <scaleAP>yetenek gücünün %@APToHasteConversion*100@</scaleAP> kadarına eşdeğer miktarda artar.",
    };
    const list = buildAugments(clientTrBar, arena, null, clientEnBar, amData, amSearch, "tr_TR");
    const baron = list.find((a) => a.amId === "hand_of_baron")!;
    const eureka = list.find((a) => a.amId === "eureka")!;
    expect(baron.desc(1, undefined, strings)).toBe("%33 Değişken Kuvvet kazanırsın. Yakındaki dost minyonlar büyük ölçüde güçlenir.");
    expect(eureka.desc(1, undefined, strings)).toBe("Yetenek hızın yetenek gücünün %30 kadarına eşdeğer miktarda artar.");
  });
});

describe("dynamic augment mechanics in compute()", () => {
  const baseInput = () => ({
    bin: dummyBin,
    alias: "Dummy",
    level: 11,
    items: [],
    itemText: new Map<string, string>(),
    perks: [],
    perkText: new Map<number, string>(),
    values: {},
    custom: [],
    stacks: {},
    target: { bin: null, level: 11, hp: 1500, armor: 60, mr: 45 },
  });

  it("applies ADAPt bonus AD -> AP conversion and +15% AP", () => {
    const r = compute({
      ...baseInput(),
      custom: [{ stat: "ad", value: 60 }],
      augments: [{ stat: "ap", value: 0.15, amp: true }],
      augmentIds: ["adapt"],
    });
    expect(r.stats.bonusAd).toBeCloseTo(0, 1);
    expect(r.stats.ap).toBeCloseTo((60 / 0.6) * 1.15, 1);
  });

  it("applies Fortified +20 Armor and +25% bonus Armor", () => {
    const r = compute({
      ...baseInput(),
      custom: [{ stat: "armor", value: 80 }],
      augments: [
        { stat: "armor", value: 20 },
        { stat: "armor", value: 0.25, amp: true, bonusOnly: true },
      ],
      augmentIds: ["fortified"],
    });
    // Bonus armor = (80 + 20) * 1.25 = 125
    expect(r.stats.armor - r.stats.baseArmor).toBeCloseTo(125, 1);
  });

  it("applies Eureka, With Haste, Protein Shake, Scopier Weapons, and Bread And Butter", () => {
    const r = compute({
      ...baseInput(),
      custom: [
        { stat: "ap", value: 200 },
        { stat: "armor", value: 100 },
        { stat: "mr", value: 100 },
      ],
      augments: [{ stat: "hsp", value: 25 }],
      augmentIds: ["eureka", "with_haste", "protein_shake", "scopier_weapons", "bread_and_butter"],
    });
    expect(r.stats.ah).toBeCloseTo(60, 1);
    expect(r.stats.hsp).toBeCloseTo(25 + 35 + 35, 1);
    expect(r.stats.range).toBe(175 + 200);
    expect(r.slotAh.Q).toBe(100);
  });
});
