// Item Info, Scenario builder and Patch Notes: the parts that don't need the network.
import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { diffItem, parseStatLine, parseStats, patchLabel, sumStats, wordDiff, type DDItem } from "../items";
import { evaluate, splitName, type BinSpell, type CalcStats, type ChampionBin } from "../championBin";
import { autoRanks, championStacks, mitigation } from "../scenario";
import { entityKey, patchOf, rankParts, safeImage } from "../patchNotes";

describe("item stat lines", () => {
  it("reads English and Turkish labels", () => {
    expect(parseStatLine("<attention>40</attention> Attack Damage")).toMatchObject({ key: "ad", value: 40 });
    expect(parseStatLine("<attention>18</attention> Büyü Nüfuzu")).toMatchObject({ key: "magicPenFlat", value: 18 });
    expect(parseStatLine("<attention>20</attention> Zırh Deşme")).toMatchObject({ key: "lethality", value: 20 });
  });
  it("turns a percent move speed or magic penetration into its percent stat", () => {
    expect(parseStatLine("<attention>%5</attention> Hareket Hızı")).toMatchObject({ key: "msPct", value: 5 });
    expect(parseStatLine("<attention>40%</attention> Magic Penetration")).toMatchObject({ key: "magicPen", value: 40 });
  });
  it("keeps unknown lines as text, out of the totals", () => {
    const l = parseStatLine("<attention>3</attention> Something New");
    expect(l?.key).toBeNull();
    expect(sumStats([l!])).toEqual({});
  });
  it("splits the stats block and sums it", () => {
    const lines = parseStats("<mainText><stats><attention>40</attention> Attack Damage<br><attention>20</attention> Attack Damage<br><attention>300</attention> Health</stats><br>Passive text</mainText>");
    expect(lines).toHaveLength(3);
    expect(sumStats(lines)).toEqual({ ad: 60, hp: 300 });
  });
});

describe("patch labels", () => {
  it("numbers 2025+ patches like the game does", () => {
    expect(patchLabel("16.23.1")).toBe("26.23");
    expect(patchLabel("15.1.1")).toBe("25.1");
    expect(patchLabel("14.24.1")).toBe("14.24");
  });
});

const item = (over: Partial<DDItem>): DDItem => ({
  name: "Test Blade",
  description: "<mainText><stats><attention>40</attention> Attack Damage</stats><br><passive>Edge</passive> Deal 10 damage.</mainText>",
  plaintext: "",
  image: { full: "1.png" },
  gold: { base: 400, total: 3000, sell: 2100, purchasable: true },
  tags: [],
  maps: { "11": true },
  from: ["1036", "1037"],
  ...over,
});

describe("item changes between patches", () => {
  it("finds price, stat, recipe and text changes", () => {
    const older = item({});
    const newer = item({
      description: "<mainText><stats><attention>45</attention> Attack Damage</stats><br><passive>Edge</passive> Deal 15 damage.</mainText>",
      gold: { base: 500, total: 3100, sell: 2170, purchasable: true },
      from: ["1036", "1038"],
    });
    const kinds = diffItem(older, newer).map((c) => c.kind);
    expect(kinds).toEqual(["gold", "stat", "recipe", "text"]);
    expect(diffItem(older, newer).find((c) => c.kind === "stat")).toMatchObject({ key: "ad", from: 40, to: 45 });
  });
  it("reports added and removed items, and nothing for the same item", () => {
    expect(diffItem(undefined, item({}))).toEqual([{ kind: "added" }]);
    expect(diffItem(item({}), undefined)).toEqual([{ kind: "removed" }]);
    expect(diffItem(item({}), item({}))).toEqual([]);
  });
  it("diffs text word by word", () => {
    const d = wordDiff("Deal 10 damage.", "Deal 15 damage.");
    expect(d.filter((p) => p.type === "del").map((p) => p.text.trim())).toEqual(["10"]);
    expect(d.filter((p) => p.type === "add").map((p) => p.text.trim())).toEqual(["15"]);
  });
});

const stats: CalcStats = {
  level: 9,
  ap: 100,
  ad: 150,
  baseAd: 100,
  armor: 80,
  baseArmor: 60,
  mr: 40,
  baseMr: 40,
  hp: 1500,
  baseHp: 1200,
  mana: 800,
  baseMana: 800,
  attackSpeed: 1,
  bonusAttackSpeed: 0.2,
  moveSpeed: 345,
  critChance: 0,
  critDamage: 1.75,
  lethality: 0,
  range: 500,
};

const spell = (calcs: BinSpell["calcs"], dataValues: BinSpell["dataValues"] = {}, path = "Characters/Test/Spells/TestQ"): BinSpell => ({ path, dataValues, effects: [], calcs, cooldown: [], cost: [] });

describe("game file formulas", () => {
  const q = spell(
    {
      TotalDamage: {
        mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "BaseDamage" },
          { __type: "StatByNamedDataValueCalculationPart", mStat: 0, mDataValue: "APRatio" },
          { __type: "StatByCoefficientCalculationPart", mStat: 2, mStatFormula: 2, mCoefficient: 0.5 },
        ],
      },
      Stacked: { mFormulaParts: [{ __type: "BuffCounterByCoefficientCalculationPart", mBuffName: "TestStacks", mCoefficient: 2 }] },
    },
    { BaseDamage: [0, 80, 120, 160, 200, 240, 0], APRatio: [0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6] },
  );
  it("adds base damage by rank, AP and bonus AD ratios", () => {
    // 160 + 100 AP × 0.6 + 50 bonus AD × 0.5
    expect(evaluate("TotalDamage", { spell: q, rank: 3, stats, stacks: {} }).value).toBeCloseTo(245);
  });
  it("reads stack counters and reports which ones", () => {
    const r = evaluate("Stacked", { spell: q, rank: 1, stats, stacks: { TestStacks: 7 } });
    expect(r.value).toBe(14);
    expect(r.buffs).toEqual(["TestStacks"]);
  });
  it("marks a missing calculation as partial", () => {
    expect(evaluate("Nope", { spell: q, rank: 1, stats, stacks: {} }).partial).toBe(true);
  });
  it("splits calculation names into words", () => {
    expect(splitName("TotalDamage")).toBe("Total Damage");
    expect(splitName("PAttackDamageMax")).toBe("P Attack Damage Max");
  });
});

describe("scenario helpers", () => {
  it("mitigates by 100 / (100 + resist), and amplifies below zero", () => {
    expect(mitigation(100)).toBeCloseTo(0.5);
    expect(mitigation(0)).toBe(1);
    expect(mitigation(-100)).toBeCloseTo(1.5);
  });
  it("spreads skill points: one each first, then max in order, R at 6/11/16", () => {
    expect(autoRanks(1, "QWE")).toEqual({ Q: 1, W: 0, E: 0, R: 0 });
    expect(autoRanks(6, "QWE")).toEqual({ Q: 3, W: 1, E: 1, R: 1 });
    expect(autoRanks(11, "QEW")).toEqual({ Q: 5, W: 1, E: 3, R: 2 });
    expect(autoRanks(18, "QWE")).toEqual({ Q: 5, W: 5, E: 5, R: 3 });
  });
  it("puts Thresh's souls under his passive, as armor and AP per soul", () => {
    const soul = { __type: "BuffCounterByNamedDataValueCalculationPart", mBuffName: "{5fbfbf13}", mDataValue: "StatValuePerSoul" };
    const bin: ChampionBin = {
      stats: {} as ChampionBin["stats"],
      abilities: [
        { slot: "W", spells: [spell({ TotalShield: { mFormulaParts: [soul] } }, {}, "Characters/Thresh/Spells/ThreshW")] },
        { slot: "P", spells: [spell({ CurrentSoulBonus: { mFormulaParts: [soul] } }, { StatValuePerSoul: [1, 1, 1, 1, 1, 1, 1] }, "Characters/Thresh/Spells/ThreshPassiveSouls")] },
      ],
    };
    expect(championStacks(bin, stats)).toEqual([{ buff: "{5fbfbf13}", slot: "P", perStack: { armor: 1, ap: 1 } }]);
  });
});

describe("patch notes", () => {
  it("finds the patch number in a title", () => {
    expect(patchOf("League of Legends 26.23 Yama Notları")).toBe("26.23");
    expect(patchOf("Patch 25.S1.2 Notes")).toBe("25.S1.2");
    expect(patchOf("TFT news")).toBeNull();
    // Older titles: one-digit seasons and lettered follow-up patches.
    expect(patchOf("9.24b Yama Notları")).toBe("9.24b");
    expect(patchOf("13.1B Yama Notları")).toBe("13.1b");
    expect(patchOf("9.1 Yama Notları")).toBe("9.1");
  });
  it("only allows images from known hosts, unwrapping the resizer", () => {
    expect(safeImage("https://cmsassets.rgpub.io/sanity/images/x.jpg")).toBe("https://cmsassets.rgpub.io/sanity/images/x.jpg");
    expect(safeImage("https://am-a.akamaihd.net/image?f=https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/1001.png")).toBe(
      "https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/1001.png",
    );
    expect(safeImage("https://evil.example/x.png")).toBeNull();
    // Known hosts linked over http (older articles) are fetched over https.
    expect(safeImage("https://am-a.akamaihd.net/image?f=http://ddragon.leagueoflegends.com/cdn/13.3.1/img/champion/Ahri.png")).toBe("https://ddragon.leagueoflegends.com/cdn/13.3.1/img/champion/Ahri.png");
    expect(safeImage("http://evil.example/x.png")).toBeNull();
    expect(safeImage("javascript:alert(1)")).toBeNull();
    expect(safeImage(null)).toBeNull();
  });
  it("marks the ranks that changed", () => {
    expect(rankParts("8 / 12 / 16", "8 / 14 / 20").filter((p) => p.changed).map((p) => p.text)).toEqual(["14", "20"]);
    expect(rankParts("8 / 12", "8 / 12 / 16")).toEqual([{ text: "8 / 12 / 16", changed: true }]);
  });
  it("matches names across punctuation and case", () => {
    expect(entityKey("Kai'Sa")).toBe(entityKey("KAİSA".toLocaleLowerCase("tr")));
    expect(entityKey("Rabadon's Deathcap")).toBe("rabadonsdeathcap");
  });
});
