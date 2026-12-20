// Scenario builder math: a champion at a level, with items, runes and
// situational effects (stacks, toggles, custom bonuses), against a target.
//
// Numbers come from live sources so they follow patches:
//  - champion base stats and ability formulas: championBin.ts (game files)
//  - item stats: the item's stat lines (items.ts); item passives that give
//    stats are read from the English item text of the current patch, e.g.
//    "Increases your total Ability Power by 30%." (Rabadon's Deathcap)
//  - rune numbers: the English rune text (CommunityDragon perks.json)
// When a text doesn't match (Riot rewrote it), that effect is left out and
// listed as not calculated, rather than using an old number.
import type { Item, StatKey } from "./items";
import { evaluate, damageCalcs, growth, type BinStats, type CalcStats, type ChampionBin } from "./championBin";
import { evaluateChampionMechanics, type SkillRanks } from "./championMechanics";

export type DamageType = "physical" | "magic" | "true";

/* ------------------------------------------------------------------ */
/* Effects                                                             */
/* ------------------------------------------------------------------ */

/** An effect the user can set: on/off, or a stack count. */
export interface Effect {
  id: string;
  source: "item" | "rune" | "champion";
  /** Item id, perk id or ability slot, for the icon. */
  ref: string;
  /** English label; the UI translates known ones. */
  label: string;
  kind: "toggle" | "stacks";
  max: number;
  /** Shown default when the user hasn't set it. */
  initial: number;
}

interface Ctx {
  level: number;
  ranged: boolean;
  /** Effect values set by the user (toggle 0/1, stacks n). */
  value: (id: string, fallback: number) => number;
}

/** What effects add, before conversions. */
interface Gains {
  flat: Partial<Record<StatKey, number>>;
  adaptive: number;
  /** Multipliers on total AP / bonus resistances, conversions (applied later). */
  apMult: number;
  bonusResistMult: number;
  itemHealthMult: number;
  conversions: { from: "bonusHp" | "bonusMana" | "maxMana" | "baseManaRegen"; to: StatKey; ratio: number }[];
  /** Damage dealt ×(1 + x) (all damage / abilities only). */
  amp: number;
  abilityAmp: number;
  /** Target resist reduction (fraction, e.g. 0.3). */
  armorShred: number;
  mrShred: number;
  /** Extra damage rows (keystones, on-hit). */
  procs: Proc[];
  onHitMagic: number;
  notes: string[];
}

export interface Proc {
  id: string;
  label: string;
  ref: string;
  source: "rune" | "item";
  type: DamageType | "adaptive";
  /** Damage once the final stats are known. */
  amount: (s: FinalStats, target: TargetStats) => number;
}

const n = (s: string | undefined) => (s === undefined ? NaN : Number(s));
const lerp = (a: number, b: number, level: number) => a + ((b - a) * (Math.min(18, Math.max(1, level)) - 1)) / 17;
/** "70 - 240" based on level. */
const range = (m: RegExpMatchArray | null, level: number) => (m ? lerp(n(m[1]), n(m[2]), level) : NaN);
const plain = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/* ---------------------------- Items ---------------------------- */

interface ItemRule {
  effects?: (item: Item) => Effect[];
  apply: (text: string, ctx: Ctx, g: Gains, item: Item) => boolean;
}

const ITEM_RULES: Record<string, ItemRule> = {
  // Rabadon's Deathcap
  "3089": {
    apply: (t, _c, g) => {
      const m = t.match(/total Ability Power by (\d+(?:\.\d+)?)%/i);
      if (!m) return false;
      g.apMult *= 1 + n(m[1]) / 100;
      return true;
    },
  },
  // Overlord's Bloodmail
  "2501": {
    apply: (t, _c, g) => {
      const m = t.match(/(\d+(?:\.\d+)?)% of your bonus Health as Attack Damage/i);
      if (!m) return false;
      g.conversions.push({ from: "bonusHp", to: "ad", ratio: n(m[1]) / 100 });
      return true;
    },
  },
  // Riftmaker
  "4633": {
    effects: (i) => [{ id: `item:${i.id}:void`, source: "item", ref: i.id, label: "Void Corruption at full strength", kind: "toggle", max: 1, initial: 1 }],
    apply: (t, c, g, i) => {
      const m = t.match(/(\d+(?:\.\d+)?)% of your bonus Health as Ability Power/i);
      const amp = t.match(/up to (\d+(?:\.\d+)?)%/i);
      if (!m) return false;
      g.conversions.push({ from: "bonusHp", to: "ap", ratio: n(m[1]) / 100 });
      if (amp && c.value(`item:${i.id}:void`, 1)) g.amp += n(amp[1]) / 100;
      return true;
    },
  },
  // Archangel's Staff / Seraph's Embrace
  "3003": { apply: (t, _c, g) => manaToAp(t, g) },
  "3040": { apply: (t, _c, g) => manaToAp(t, g) },
  // Warmog's Armor
  "3083": {
    apply: (t, _c, g) => {
      const m = t.match(/bonus Health equal to (\d+(?:\.\d+)?)% of your Item Health/i);
      if (!m) return false;
      g.itemHealthMult *= 1 + n(m[1]) / 100;
      return true;
    },
  },
  // Dawncore
  "6621": {
    apply: (t, _c, g) => {
      const m = t.match(/(\d+(?:\.\d+)?) Ability Power per 100% Base Mana Regen/i);
      if (!m) return false;
      g.conversions.push({ from: "baseManaRegen", to: "ap", ratio: n(m[1]) / 100 });
      return true;
    },
  },
  // Jak'Sho, The Protean
  "6665": {
    effects: (i) => [{ id: `item:${i.id}:combat`, source: "item", ref: i.id, label: "After 5 s of champion combat", kind: "toggle", max: 1, initial: 1 }],
    apply: (t, c, g, i) => {
      const m = t.match(/bonus Armor and Magic Resist by (\d+(?:\.\d+)?)%/i);
      if (!m) return false;
      if (c.value(`item:${i.id}:combat`, 1)) g.bonusResistMult *= 1 + n(m[1]) / 100;
      return true;
    },
  },
  // Dark Seal, Mejai's Soulstealer
  "1082": { effects: (i) => gloryEffect(i, 10), apply: (t, c, g, i) => glory(t, c, g, i) },
  "3041": { effects: (i) => gloryEffect(i, 25), apply: (t, c, g, i) => glory(t, c, g, i) },
  // Rod of Ages
  "6657": {
    effects: (i) => [{ id: `item:${i.id}:stacks`, source: "item", ref: i.id, label: "Timeless stacks", kind: "stacks", max: 10, initial: 10 }],
    apply: (t, c, g, i) => {
      const m = t.match(/gains (\d+) Health, (\d+) Mana and (\d+) Ability Power every \d+ seconds up to (\d+) times/i);
      if (!m) return false;
      const k = Math.min(n(m[4]), c.value(`item:${i.id}:stacks`, 10));
      add(g, "hp", n(m[1]) * k);
      add(g, "mana", n(m[2]) * k);
      add(g, "ap", n(m[3]) * k);
      return true;
    },
  },
  // Gluttonous Greaves, Immortal Path (Slay)
  "3008": { effects: (i) => slayEffect(i), apply: (t, c, g, i) => slay(t, c, g, i) },
  "3168": {
    effects: (i) => [...slayEffect(i), { id: `item:${i.id}:half`, source: "item", ref: i.id, label: "Above half health", kind: "toggle", max: 1, initial: 1 }],
    apply: (t, c, g, i) => {
      const ok = slay(t, c, g, i);
      const m = t.match(/above half Health, deal (\d+(?:\.\d+)?)% increased damage/i);
      if (m && c.value(`item:${i.id}:half`, 1)) g.amp += n(m[1]) / 100;
      return ok && !!m;
    },
  },
  // Black Cleaver
  "3071": {
    effects: (i) => [{ id: `item:${i.id}:carve`, source: "item", ref: i.id, label: "Carve stacks on the target", kind: "stacks", max: 5, initial: 5 }],
    apply: (t, c, g, i) => {
      const m = t.match(/Armor by (\d+(?:\.\d+)?)% for \d+ seconds\.? \(stacks (\d+) times\)/i);
      if (!m) return false;
      g.armorShred += (n(m[1]) / 100) * Math.min(n(m[2]), c.value(`item:${i.id}:carve`, n(m[2])));
      return true;
    },
  },
  // Bloodletter's Curse
  "8010": {
    effects: (i) => [{ id: `item:${i.id}:decay`, source: "item", ref: i.id, label: "Vile Decay stacks on the target", kind: "stacks", max: 4, initial: 4 }],
    apply: (t, c, g, i) => {
      const m = t.match(/Magic Resist by (\d+(?:\.\d+)?)% for \d+ seconds\.? \(Stacks (\d+) times\)/i);
      if (!m) return false;
      g.mrShred += (n(m[1]) / 100) * Math.min(n(m[2]), c.value(`item:${i.id}:decay`, n(m[2])));
      return true;
    },
  },
  // Spear of Shojin
  "3161": {
    effects: (i) => [{ id: `item:${i.id}:will`, source: "item", ref: i.id, label: "Focused Will stacks", kind: "stacks", max: 4, initial: 4 }],
    apply: (t, c, g, i) => {
      const m = t.match(/Passive damage by (\d+(?:\.\d+)?)% for \d+ seconds\.? \(stacks (\d+) times\)/i);
      if (!m) return false;
      g.abilityAmp += (n(m[1]) / 100) * Math.min(n(m[2]), c.value(`item:${i.id}:will`, n(m[2])));
      return true;
    },
  },
  // Blackfire Torch
  "2503": {
    effects: (i) => [{ id: `item:${i.id}:blaze`, source: "item", ref: i.id, label: "Targets burning", kind: "stacks", max: 5, initial: 1 }],
    apply: (t, c, g, i) => {
      const m = t.match(/gain (\d+(?:\.\d+)?)% Ability Power/i);
      if (!m) return false;
      g.apMult *= 1 + (n(m[1]) / 100) * c.value(`item:${i.id}:blaze`, 1);
      return true;
    },
  },
  // Guinsoo's Rageblade
  "3124": {
    effects: (i) => [{ id: `item:${i.id}:wrath`, source: "item", ref: i.id, label: "Seething Strike stacks", kind: "stacks", max: 4, initial: 4 }],
    apply: (t, c, g, i) => {
      const dmg = t.match(/Attacks deal (\d+) bonus magic damage On-Hit/i);
      const as = t.match(/Attacks grant (\d+(?:\.\d+)?)% Attack Speed for \d+ seconds\.? \(stacks (\d+) times\)/i);
      if (dmg) g.onHitMagic += n(dmg[1]);
      if (as) add(g, "as", n(as[1]) * Math.min(n(as[2]), c.value(`item:${i.id}:wrath`, n(as[2]))));
      return !!dmg && !!as;
    },
  },
};

function add(g: Gains, k: StatKey, v: number) {
  if (Number.isFinite(v)) g.flat[k] = (g.flat[k] ?? 0) + v;
}
function manaToAp(t: string, g: Gains) {
  const m = t.match(/Ability Power equal to (\d+(?:\.\d+)?)% bonus Mana/i);
  if (!m) return false;
  g.conversions.push({ from: "bonusMana", to: "ap", ratio: n(m[1]) / 100 });
  return true;
}
const gloryEffect = (i: Item, max: number): Effect[] => [{ id: `item:${i.id}:glory`, source: "item", ref: i.id, label: "Glory stacks", kind: "stacks", max, initial: max }];
function glory(t: string, c: Ctx, g: Gains, i: Item) {
  const m = t.match(/Gain (\d+(?:\.\d+)?) Ability Power per Glory/i);
  const cap = t.match(/up to (\d+)/i);
  if (!m) return false;
  const k = Math.min(cap ? n(cap[1]) : 25, c.value(`item:${i.id}:glory`, cap ? n(cap[1]) : 0));
  add(g, "ap", n(m[1]) * k);
  const ms = t.match(/(\d+)% Move Speed at (\d+) or higher Glory/i);
  if (ms && k >= n(ms[2])) add(g, "msPct", n(ms[1]));
  return true;
}
const slayEffect = (i: Item): Effect[] => [{ id: `item:${i.id}:slay`, source: "item", ref: i.id, label: "Takedown stacks", kind: "stacks", max: 10, initial: 0 }];
function slay(t: string, c: Ctx, g: Gains, i: Item) {
  const m = t.match(/Gain (\d+(?:\.\d+)?)% Omnivamp on Champion takedown, stacking up to (\d+) times/i);
  if (!m) return false;
  add(g, "omnivamp", n(m[1]) * Math.min(n(m[2]), c.value(`item:${i.id}:slay`, 0)));
  return true;
}

/* ---------------------------- Runes ---------------------------- */

interface RuneRule {
  effects?: (id: number) => Effect[];
  apply: (text: string, ctx: Ctx, g: Gains, id: number) => boolean;
}

const eff = (id: number, key: string, label: string, kind: Effect["kind"], max: number, initial: number): Effect => ({
  id: `rune:${id}:${key}`,
  source: "rune",
  ref: String(id),
  label,
  kind,
  max,
  initial,
});

const statShard = (re: RegExp, k: StatKey | "adaptive", byLevel = false): RuneRule => ({
  apply: (t, c, g) => {
    const m = t.match(re);
    if (!m) return false;
    const v = byLevel ? lerp(n(m[1]), n(m[2]), c.level) : n(m[1]);
    if (k === "adaptive") g.adaptive += v;
    else add(g, k, v);
    return true;
  },
});

const RUNE_RULES: Record<number, RuneRule> = {
  5008: statShard(/\+(\d+(?:\.\d+)?) Adaptive Force/i, "adaptive"),
  5005: statShard(/\+(\d+(?:\.\d+)?)% Attack Speed/i, "as"),
  5007: statShard(/\+(\d+(?:\.\d+)?) Ability Haste/i, "ah"),
  5010: statShard(/\+(\d+(?:\.\d+)?)% Move Speed/i, "msPct"),
  5001: statShard(/\+(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?) Health/i, "hp", true),
  5011: statShard(/\+(\d+(?:\.\d+)?) Health/i, "hp"),
  5013: statShard(/\+(\d+(?:\.\d+)?)% Tenacity/i, "tenacity"),
  // Conqueror
  8010: {
    effects: (id) => [eff(id, "stacks", "Conqueror stacks", "stacks", 12, 12)],
    apply: (t, c, g, id) => {
      const per = t.match(/gaining (\d+(?:\.\d+)?)-(\d+(?:\.\d+)?) Adaptive Force per stack/i);
      const max = t.match(/Stacks up to (\d+) times/i);
      if (!per || !max) return false;
      g.adaptive += lerp(n(per[1]), n(per[2]), c.level) * Math.min(n(max[1]), c.value(`rune:${id}:stacks`, n(max[1])));
      return true;
    },
  },
  // Lethal Tempo
  8008: {
    effects: (id) => [eff(id, "stacks", "Lethal Tempo stacks", "stacks", 6, 6)],
    apply: (t, c, g, id) => {
      const m = t.match(/\[(\d+(?:\.\d+)?)% Melee \|\| (\d+(?:\.\d+)?)% Ranged\] Attack Speed for \d+ seconds, up to (\d+)/i);
      if (!m) return false;
      add(g, "as", (c.ranged ? n(m[2]) : n(m[1])) * Math.min(n(m[3]), c.value(`rune:${id}:stacks`, n(m[3]))));
      return true;
    },
  },
  // Press the Attack
  8005: {
    effects: (id) => [eff(id, "on", "Target exposed", "toggle", 1, 1)],
    apply: (t, c, g, id) => {
      const dmg = t.match(/(\d+) - (\d+) bonus adaptive damage/i);
      const amp = t.match(/amplifies your damage dealt by (\d+(?:\.\d+)?)%/i);
      if (!dmg || !amp) return false;
      if (c.value(`rune:${id}:on`, 1)) g.amp += n(amp[1]) / 100;
      const v = range(dmg, c.level);
      g.procs.push({ id: `rune:${id}`, label: "Press the Attack", ref: String(id), source: "rune", type: "adaptive", amount: () => v });
      return true;
    },
  },
  // Electrocute, Arcane Comet, Summon Aery
  8112: { apply: (t, c, g, id) => keystoneDamage(t, c, g, id, "Electrocute", /Damage: (\d+) - (\d+) \(\+(\d+(?:\.\d+)?) bonus AD, \+(\d+(?:\.\d+)?) AP\)/i) },
  8229: { apply: (t, c, g, id) => keystoneDamage(t, c, g, id, "Arcane Comet", /Adaptive Damage : (\d+) - (\d+) based on level \( ?\+(?:(\d+(?:\.\d+)?) AP) and \+(\d+(?:\.\d+)?) bonus AD ?\)/i, true) },
  8214: { apply: (t, c, g, id) => keystoneDamage(t, c, g, id, "Summon Aery", /dealing (\d+) - (\d+) based on level \(\+ ?(\d+(?:\.\d+)?) AP ?\) \(\+ ?(\d+(?:\.\d+)?) bonus AD ?\)/i, true) },
  // Dark Harvest
  8128: {
    effects: (id) => [eff(id, "souls", "Dark Harvest souls", "stacks", 100, 0)],
    apply: (t, c, g, id) => {
      const m = t.match(/Dark Harvest damage: (\d+) \(\+(\d+) damage per soul\) \(\+(\d+(?:\.\d+)?) bonus AD\) \(\+(\d+(?:\.\d+)?) AP\)/i);
      if (!m) return false;
      const souls = c.value(`rune:${id}:souls`, 0);
      g.procs.push({
        id: `rune:${id}`,
        label: "Dark Harvest",
        ref: String(id),
        source: "rune",
        type: "adaptive",
        amount: (s) => n(m[1]) + n(m[2]) * souls + n(m[3]) * s.bonusAd + n(m[4]) * s.ap,
      });
      return true;
    },
  },
  // Grasp of the Undying
  8437: {
    effects: (id) => [eff(id, "hp", "Permanent health gained", "stacks", 500, 0)],
    apply: (t, c, g, id) => {
      const m = t.match(/magic damage equal to (\d+(?:\.\d+)?)% of your max health/i);
      const hp = c.value(`rune:${id}:hp`, 0);
      add(g, "hp", hp);
      if (!m) return false;
      const ratio = (n(m[1]) / 100) * (c.ranged ? 0.6 : 1);
      g.procs.push({ id: `rune:${id}`, label: "Grasp of the Undying", ref: String(id), source: "rune", type: "magic", amount: (s) => ratio * s.hp });
      return true;
    },
  },
  // Absolute Focus
  8233: {
    effects: (id) => [eff(id, "on", "Above 70% health", "toggle", 1, 1)],
    apply: (t, c, g, id) => {
      const m = t.match(/up to (\d+(?:\.\d+)?) Attack Damage or (\d+(?:\.\d+)?) Ability Power/i);
      const lv1 = t.match(/Grants (\d+(?:\.\d+)?) Attack Damage or (\d+(?:\.\d+)?) Ability Power at level 1/i);
      if (!m || !lv1) return false;
      // Adaptive: counted in AP terms (AD = 0.6 × AP, as the rune's numbers show).
      if (c.value(`rune:${id}:on`, 1)) g.adaptive += lerp(n(lv1[2]), n(m[2]), c.level);
      return true;
    },
  },
  // Gathering Storm
  8236: {
    effects: (id) => [eff(id, "min", "Game time (10-minute steps)", "stacks", 6, 2)],
    apply: (t, c, g, id) => {
      const steps = [...t.matchAll(/(\d+) min : \+ (\d+) AP or (\d+) AD/gi)];
      if (!steps.length) return false;
      const k = Math.min(steps.length, c.value(`rune:${id}:min`, 2));
      if (k > 0) g.adaptive += n(steps[k - 1]![2]);
      return true;
    },
  },
  // Eyeball Collection
  8138: {
    effects: (id) => [eff(id, "eyes", "Eyeballs", "stacks", 10, 10)],
    apply: (t, c, g, id) => {
      const per = t.match(/(\d+(?:\.\d+)?) Attack Damage or (\d+(?:\.\d+)?) Ability Power, per eyeball/i);
      const full = t.match(/at 10 eyeballs, additionally gain an adaptive bonus of (\d+(?:\.\d+)?) Attack Damage, or (\d+(?:\.\d+)?) Ability Power/i);
      if (!per) return false;
      const k = c.value(`rune:${id}:eyes`, 10);
      g.adaptive += n(per[2]) * k + (full && k >= 10 ? n(full[2]) : 0);
      return true;
    },
  },
  // Legend runes
  9105: legend(/Gain (\d+(?:\.\d+)?) basic ability haste for every Legend stack/i, "ah", 0, 10),
  9104: legend(/Gain (\d+(?:\.\d+)?)% attack speed plus an additional (\d+(?:\.\d+)?)% for every Legend stack/i, "as", 1, 10),
  9103: legend(/Gain (\d+(?:\.\d+)?)% Life Steal for every Legend stack/i, "lifesteal", 0, 15),
  // Transcendence
  8210: {
    apply: (t, c, g) => {
      const m = [...t.matchAll(/Level (\d+): \+(\d+) Ability Haste/gi)];
      if (!m.length) return false;
      for (const x of m) if (c.level >= n(x[1])) add(g, "ah", n(x[2]));
      return true;
    },
  },
  // Conditioning
  8429: {
    effects: (id) => [eff(id, "on", "After 12 minutes", "toggle", 1, 1)],
    apply: (t, c, g, id) => {
      const m = t.match(/\+(\d+) Armor and \+(\d+) Magic Resist and increase your Armor and Magic Resist by (\d+(?:\.\d+)?)%/i);
      if (!m) return false;
      if (c.value(`rune:${id}:on`, 1)) {
        add(g, "armor", n(m[1]));
        add(g, "mr", n(m[2]));
        g.bonusResistMult *= 1 + n(m[3]) / 100;
      }
      return true;
    },
  },
  // Coup de Grace, Cut Down, Last Stand
  8014: ampRune(/Deal (\d+(?:\.\d+)?)% more damage to champions who have less than/i, "Target below 40% health"),
  8017: ampRune(/Deal (\d+(?:\.\d+)?)% more damage to champions who have more than/i, "Target above 60% health"),
  8299: ampRune(/Deal \d+(?:\.\d+)?% - (\d+(?:\.\d+)?)% increased damage/i, "You at 30% health or less"),
  // Revitalize
  8453: statShard(/Gain (\d+(?:\.\d+)?)% Heal and Shield Power/i, "hsp"),
  // Cosmic Insight has no combat stats; Jack of All Trades is counted in compute().
};

function keystoneDamage(t: string, c: Ctx, g: Gains, id: number, label: string, re: RegExp, apFirst = false) {
  const m = t.match(re);
  if (!m) return false;
  const base = lerp(n(m[1]), n(m[2]), c.level);
  const ad = apFirst ? n(m[4]) : n(m[3]);
  const ap = apFirst ? n(m[3]) : n(m[4]);
  g.procs.push({ id: `rune:${id}`, label, ref: String(id), source: "rune", type: "adaptive", amount: (s) => base + ad * s.bonusAd + ap * s.ap });
  return true;
}

function legend(re: RegExp, k: StatKey, baseGroup: number, max: number): RuneRule {
  return {
    effects: (id) => [eff(id, "stacks", "Legend stacks", "stacks", max, max)],
    apply: (t, c, g, id) => {
      const m = t.match(re);
      if (!m) return false;
      const stacks = Math.min(max, c.value(`rune:${id}:stacks`, max));
      const base = baseGroup ? n(m[1]) : 0;
      const per = baseGroup ? n(m[2]) : n(m[1]);
      add(g, k, base + per * stacks);
      return true;
    },
  };
}

function ampRune(re: RegExp, label: string): RuneRule {
  return {
    effects: (id) => [eff(id, "on", label, "toggle", 1, 1)],
    apply: (t, c, g, id) => {
      const m = t.match(re);
      if (!m) return false;
      if (c.value(`rune:${id}:on`, 1)) g.amp += n(m[1]) / 100;
      return true;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Champion specifics                                                  */
/* ------------------------------------------------------------------ */

const STAT_TOKENS: [RegExp, StatKey][] = [
  [/^(AP|AbilityPower)/i, "ap"],
  [/^(AD|AttackDamage)/i, "ad"],
  [/^(Armor)/i, "armor"],
  [/^(MR|MagicResist|SpellBlock)/i, "mr"],
  [/^(HP|Health|MaxHealth)/i, "hp"],
  [/^(AS|AttackSpeed)/i, "as"],
  [/^(Crit)/i, "crit"],
];

export interface ChampionStack {
  /** Buff name in the game files (stack inputs are keyed by it). */
  buff: string;
  slot: string;
  /** Stats per stack, from "<Stat>PerStack" calculations (Veigar: APPerStack = 1). */
  perStack: Partial<Record<StatKey, number>>;
}

/**
 * Stack passives whose stats the game files only give as a number: the
 * tooltip names the stats. Thresh: each soul is armor and AP.
 */
const STACK_STATS: { path: RegExp; calc: string; stats: StatKey[] }[] = [{ path: /\/Thresh\//i, calc: "CurrentSoulBonus", stats: ["armor", "ap"] }];

/**
 * Stack counters a champion's formulas read (Nasus Q stacks, Cho'Gath Feast…)
 * and stat-per-stack passives (Veigar's AP per stack).
 */
export function championStacks(bin: ChampionBin, stats: CalcStats): ChampionStack[] {
  const out = new Map<string, ChampionStack>();
  // The passive first: a counter it reads belongs to it (Thresh's souls are
  // also read by his W and E).
  const abilities = [...bin.abilities].sort((a, b) => Number(b.slot === "P") - Number(a.slot === "P"));
  for (const a of abilities)
    for (const sp of a.spells) {
      for (const name of Object.keys(sp.calcs)) {
        const r = evaluate(name, { spell: sp, rank: 1, stats, stacks: {} });
        for (const b of r.buffs) if (!out.has(b)) out.set(b, { buff: b, slot: a.slot, perStack: {} });
        const known = STACK_STATS.find((s) => s.path.test(sp.path) && s.calc === name);
        if (known && r.buffs[0]) {
          const per = evaluate(name, { spell: sp, rank: 1, stats, stacks: { [r.buffs[0]]: 1 } }).value;
          const e = out.get(r.buffs[0])!;
          for (const k of known.stats) e.perStack[k] = per;
        }
        const m = name.match(/^(\w+?)PerStack$/);
        const key = m && STAT_TOKENS.find(([re]) => re.test(m[1]!))?.[1];
        if (key) {
          const id = `stat:${a.slot}`;
          const e = out.get(id) ?? { buff: id, slot: a.slot, perStack: {} };
          e.perStack[key] = r.value;
          out.set(id, e);
        }
      }
    }
  return [...out.values()];
}

/** Champions whose crit chance from items counts double. */
const DOUBLE_CRIT = new Set(["yasuo", "yone"]);

/* ------------------------------------------------------------------ */
/* Compute                                                             */
/* ------------------------------------------------------------------ */

export interface FinalStats {
  level: number;
  hp: number;
  baseHp: number;
  mana: number;
  baseMana: number;
  ad: number;
  baseAd: number;
  bonusAd: number;
  ap: number;
  armor: number;
  baseArmor: number;
  mr: number;
  baseMr: number;
  attackSpeed: number;
  bonusAs: number;
  crit: number;
  critDamage: number;
  ah: number;
  ms: number;
  lethality: number;
  armorPen: number;
  magicPen: number;
  magicPenFlat: number;
  lifesteal: number;
  omnivamp: number;
  hsp: number;
  tenacity: number;
  range: number;
  hpRegen: number;
  manaRegen: number;
  /** Where each stat came from, for the breakdown bars. */
  parts: Partial<Record<"hp" | "ad" | "ap" | "armor" | "mr" | "as", { base: number; items: number; runes: number; other: number }>>;
}

export interface TargetStats {
  hp: number;
  armor: number;
  mr: number;
  /** After shred and penetration. */
  effArmor: number;
  effMr: number;
}

export interface ScenarioInput {
  bin: ChampionBin;
  alias: string;
  level: number;
  items: Item[];
  /** English description by item id (for passives). */
  itemText: Map<string, string>;
  perks: number[];
  /** English long description by perk id. */
  perkText: Map<number, string>;
  values: Record<string, number>;
  custom: { stat: StatKey; value: number }[];
  /** Stat gains from augments (ARAM: Mayhem, Arena). */
  augments?: { stat: StatKey | "adaptive"; value: number; amp?: boolean; bonusOnly?: boolean }[];
  /** Canonical IDs of active augments (e.g. "adapt", "eureka", "protein_shake") for dynamic conversions/effects. */
  augmentIds?: string[];
  stacks: Record<string, number>;
  /** Current ability ranks (Q/W/E/R); defaults to autoRanks(level, "QWE") when omitted. */
  ranks?: SkillRanks;
  target: { bin: ChampionBin | null; level: number; hp: number; armor: number; mr: number };
}

export interface ScenarioResult {
  stats: FinalStats;
  target: TargetStats;
  effects: Effect[];
  /** Item and rune effects that couldn't be read from this patch's text. */
  unread: { source: "item" | "rune"; ref: string }[];
  procs: Proc[];
  amp: number;
  abilityAmp: number;
  onHitMagic: number;
  calc: CalcStats;
  champStacks: ChampionStack[];
  /** Per-slot extra Ability Haste from augments (e.g. Bread and Butter Q +100, Ultimate Recursion R +50). */
  slotAh: Partial<Record<"Q" | "W" | "E" | "R", number>>;
}

export const statAt = (base: number, per: number, level: number) => base + per * growth(level);

export function baseStats(b: BinStats, level: number) {
  return {
    hp: statAt(b.hp, b.hpPerLevel, level),
    mana: statAt(b.mana, b.manaPerLevel, level),
    ad: statAt(b.ad, b.adPerLevel, level),
    armor: statAt(b.armor, b.armorPerLevel, level),
    mr: statAt(b.mr, b.mrPerLevel, level),
    asGrowth: b.attackSpeedPerLevel * growth(level),
  };
}

export function compute(input: ScenarioInput): ScenarioResult {
  const { bin, level } = input;
  const ranged = bin.stats.range > 300;
  const effects: Effect[] = [];
  const unread: ScenarioResult["unread"] = [];
  const value = (id: string, fallback: number) => input.values[id] ?? fallback;
  const ctx: Ctx = { level, ranged, value };
  const g: Gains = { flat: {}, adaptive: 0, apMult: 1, bonusResistMult: 1, itemHealthMult: 1, conversions: [], amp: 0, abilityAmp: 0, armorShred: 0, mrShred: 0, procs: [], onHitMagic: 0, notes: [] };

  // Items: stat lines, then passives. Unique passives count once.
  const itemFlat: Partial<Record<StatKey, number>> = {};
  const seen = new Set<string>();
  for (const it of input.items) {
    for (const [k, v] of Object.entries(it.totals) as [StatKey, number][]) itemFlat[k] = (itemFlat[k] ?? 0) + v;
    const rule = ITEM_RULES[it.id];
    if (!rule || seen.has(it.id)) continue;
    seen.add(it.id);
    effects.push(...(rule.effects?.(it) ?? []));
    if (!rule.apply(plain(input.itemText.get(it.id) ?? ""), ctx, g, it)) unread.push({ source: "item", ref: it.id });
  }
  const itemGains = { ...g.flat };
  g.flat = {};
  // Runes.
  for (const id of input.perks) {
    const rule = RUNE_RULES[id];
    if (!rule) continue;
    effects.push(...(rule.effects?.(id) ?? []));
    if (!rule.apply(plain(input.perkText.get(id) ?? ""), ctx, g, id)) unread.push({ source: "rune", ref: String(id) });
  }
  // Jack of All Trades: one stack per different stat from items.
  if (input.perks.includes(8316)) {
    const t = plain(input.perkText.get(8316) ?? "");
    const ah = t.match(/Each stack grants you (\d+) Ability Haste/i);
    const bonus = t.match(/Gain (\d+) or (\d+) bonus Adaptive Force at (\d+) and (\d+) stacks/i);
    const stacks = Object.values(itemFlat).filter((v) => v).length;
    if (ah) add(g, "ah", n(ah[1]) * stacks);
    if (bonus) g.adaptive += stacks >= n(bonus[4]) ? n(bonus[2]) : stacks >= n(bonus[3]) ? n(bonus[1]) : 0;
    if (!ah || !bonus) unread.push({ source: "rune", ref: "8316" });
  }
  const runeGains = { ...g.flat };
  g.flat = {};

  // Champion stacks (formula counters and stat-per-stack passives).
  const base = baseStats(bin.stats, level);
  const calcSeed: CalcStats = {
    level,
    ap: 0,
    ad: base.ad,
    baseAd: base.ad,
    armor: base.armor,
    baseArmor: base.armor,
    mr: base.mr,
    baseMr: base.mr,
    hp: base.hp,
    baseHp: base.hp,
    mana: base.mana,
    baseMana: base.mana,
    attackSpeed: bin.stats.attackSpeed,
    bonusAttackSpeed: 0,
    moveSpeed: bin.stats.moveSpeed,
    critChance: 0,
    critDamage: 1.75,
    lethality: 0,
    range: bin.stats.range,
  };
  const champStacks = championStacks(bin, calcSeed);
  for (const cs of champStacks) {
    const k = input.stacks[cs.buff] ?? 0;
    for (const [stat, per] of Object.entries(cs.perStack) as [StatKey, number][]) add(g, stat, per * k);
  }
  for (const c of input.custom) add(g, c.stat, c.value);
  let augBonusHpMult = 1;
  let augHpMult = 1;
  let augBonusAdMult = 1;
  let augAdMult = 1;
  let augBonusArmorMult = 1;
  let augArmorMult = 1;
  let augBonusMrMult = 1;
  let augMrMult = 1;
  let augTotalAsMult = 1;
  let augAdaptiveAmp = 0;
  for (const a of input.augments ?? []) {
    if (a.amp) {
      if (a.stat === "ap") g.apMult *= 1 + a.value;
      else if (a.stat === "ad") {
        if (a.bonusOnly) augBonusAdMult *= 1 + a.value;
        else augAdMult *= 1 + a.value;
      } else if (a.stat === "hp") {
        if (a.bonusOnly) augBonusHpMult *= 1 + a.value;
        else augHpMult *= 1 + a.value;
      } else if (a.stat === "armor") {
        if (a.bonusOnly) augBonusArmorMult *= 1 + a.value;
        else augArmorMult *= 1 + a.value;
      } else if (a.stat === "mr") {
        if (a.bonusOnly) augBonusMrMult *= 1 + a.value;
        else augMrMult *= 1 + a.value;
      } else if (a.stat === "as") {
        augTotalAsMult *= 1 + a.value;
      } else if (a.stat === "adaptive") {
        augAdaptiveAmp += a.value;
      }
    } else if (a.stat === "adaptive") {
      g.adaptive += a.value;
    } else {
      add(g, a.stat, a.value);
    }
  }
  const augIds = new Set(input.augmentIds ?? []);
  const slotAh: Partial<Record<"Q" | "W" | "E" | "R", number>> = {};
  if (augIds.has("bread_and_butter")) slotAh.Q = (slotAh.Q ?? 0) + 100;
  if (augIds.has("bread_and_jam")) slotAh.W = (slotAh.W ?? 0) + 100;
  if (augIds.has("bread_and_cheese")) slotAh.E = (slotAh.E ?? 0) + 100;
  if (augIds.has("ultimate_recursion")) slotAh.R = (slotAh.R ?? 0) + 50;
  if (augIds.has("ultimate_awakening")) slotAh.R = (slotAh.R ?? 0) + 30;
  if (augIds.has("back_to_basics")) g.abilityAmp += 0.35;
  if (augIds.has("celestial_body")) g.amp -= 0.1;
  // Draw Your Sword (ranged only): +30% bonus AD, +25% bonus AS, +30% bonus HP, +25% bonus MS, +20% Life Steal.
  const drawSword = augIds.has("draw_your_sword") && ranged;
  if (drawSword) {
    augBonusAdMult *= 1.3;
    augBonusHpMult *= 1.3;
    add(g, "as", 25);
    add(g, "msPct", 25);
    add(g, "lifesteal", 20);
  }
  // Champion-specific passives, rank bonuses, active steroids, forms & target shreds.
  const ranks = input.ranks ?? autoRanks(level, "QWE");
  const cm = evaluateChampionMechanics(input.alias, level, ranks, value);
  for (const ef of cm.effects) {
    effects.push({
      id: ef.id,
      source: "champion",
      ref: ef.slot,
      label: ef.label,
      kind: ef.kind,
      max: ef.max ?? 1,
      initial: ef.default,
    });
  }
  for (const [k, v] of Object.entries(cm.flat) as [StatKey, number][]) add(g, k, v);
  g.apMult *= cm.apMult;
  g.armorShred = Math.max(g.armorShred, cm.armorShred);
  g.mrShred = Math.max(g.mrShred, cm.mrShred);
  g.amp += cm.amp;
  g.abilityAmp += cm.abilityAmp;
  g.onHitMagic += cm.onHitMagic;
  const otherGains = { ...g.flat };

  const sum = (k: StatKey) => (itemFlat[k] ?? 0) + (itemGains[k] ?? 0) + (runeGains[k] ?? 0) + (otherGains[k] ?? 0);

  // Health and mana, with item-health and conversions.
  let mana = base.mana + sum("mana");
  const itemHp = (itemFlat.hp ?? 0) * g.itemHealthMult;
  let bonusHp = (itemHp + (itemGains.hp ?? 0) + (runeGains.hp ?? 0) + (otherGains.hp ?? 0)) * cm.bonusHpMult * cm.ornnMasterworkMult * augBonusHpMult;
  // Mind to Matter: bonus HP equal to 50% maximum mana.
  if (augIds.has("mind_to_matter") && mana > 0) bonusHp += mana * 0.5;
  let hp = (base.hp + bonusHp) * cm.hpMult * augHpMult;
  const manaRegenPct = sum("manaRegen");
  const conv = (to: StatKey) =>
    g.conversions
      .filter((c) => c.to === to)
      .reduce((s, c) => s + c.ratio * (c.from === "bonusHp" ? bonusHp : c.from === "bonusMana" ? mana - base.mana : c.from === "maxMana" ? mana : manaRegenPct), 0);

  let bonusAd = sum("ad") + conv("ad");
  let ap = sum("ap") + conv("ap");

  // Pyke P: all bonus HP converts to bonus AD (1 AD per 14 HP); bonus HP becomes 0.
  if (cm.pykeHpToAd && bonusHp > 0) {
    bonusAd += bonusHp / 14;
    bonusHp = 0;
    hp = base.hp;
  }
  // Vladimir P: simultaneous non-recursive bonus HP <-> AP conversion.
  if (cm.vladimirPact) {
    const apFromHp = bonusHp / 30;
    const hpFromAp = ap * 1.6;
    ap += apFromHp;
    bonusHp += hpFromAp;
    hp = base.hp + bonusHp;
  }

  // Augment conversions: ADAPt (bonus AD -> AP) and escAPADe (AP -> bonus AD).
  if (augIds.has("adapt") && !augIds.has("escapade") && bonusAd > 0) {
    ap += bonusAd / 0.6;
    bonusAd = 0;
  } else if (augIds.has("escapade") && !augIds.has("adapt") && ap > 0) {
    bonusAd += ap / 1.66;
    ap = 0;
  }

  // Adaptive force: AD (×0.6) when bonus AD is higher than AP, else AP.
  const toAd = bonusAd > ap || (bonusAd === ap && bin.stats.adaptiveToAp < 0.5);
  const adaptive = g.adaptive + sum("adaptive");
  if (toAd) bonusAd += adaptive * 0.6;
  else ap += adaptive;
  if (augAdaptiveAmp > 0) {
    if (toAd) augAdMult *= 1 + augAdaptiveAmp;
    else g.apMult *= 1 + augAdaptiveAmp;
  }
  ap *= g.apMult;

  // Ryze P: +10% Max Mana per 100 AP.
  if (cm.ryzeArcaneMastery && ap > 0) {
    const oldMana = mana;
    mana *= 1 + (ap / 100) * 0.1;
    if (augIds.has("mind_to_matter")) {
      bonusHp += (mana - oldMana) * 0.5;
      hp = (base.hp + bonusHp) * cm.hpMult * augHpMult;
    }
  }
  // Glass Cannon: max health capped at 70%.
  if (augIds.has("glass_cannon")) {
    hp *= 0.7;
  }

  let bonusArmor = sum("armor") * g.bonusResistMult * cm.bonusArmorMult * cm.ornnMasterworkMult * augBonusArmorMult;
  let bonusMr = sum("mr") * g.bonusResistMult * cm.bonusMrMult * cm.ornnMasterworkMult * augBonusMrMult;
  let totalArmor = (base.armor + bonusArmor) * cm.armorMult * augArmorMult;
  let totalMr = (base.mr + bonusMr) * cm.mrMult * augMrMult;
  if (cm.malphiteArmorBonus > 0) {
    totalArmor *= 1 + cm.malphiteArmorBonus;
    bonusArmor = totalArmor - base.armor;
  }
  // K'Sante R (All Out): sacrifices 85% bonus resists for AD.
  if (cm.ksanteAllOut) {
    const lostA = bonusArmor * 0.85;
    const lostM = bonusMr * 0.85;
    bonusArmor -= lostA;
    bonusMr -= lostM;
    totalArmor = base.armor + bonusArmor;
    totalMr = base.mr + bonusMr;
    bonusAd += (lostA + lostM) * 0.325;
  }

  const alias = input.alias.toLowerCase();
  let rawCrit = sum("crit");
  if (augIds.has("jeweled_gauntlet") && ap > 0) rawCrit += (ap / 100) * 4.5;
  if (augIds.has("zealot") && ap > 0) rawCrit += (ap / 100) * 5;
  if (DOUBLE_CRIT.has(alias) || cm.doubleCrit) rawCrit *= 2;
  if (cm.excessCritToAd && rawCrit > 100) bonusAd += (rawCrit - 100) * 0.4;
  const crit = Math.min(100, rawCrit);

  // Ability Haste (including Eureka 30% AP and Purist - Caster bonus AS -> AH).
  let bonusAsFromGear = sum("as") + (augIds.has("zealot") && ap > 0 ? (ap / 100) * 5 : 0);
  let ah = sum("ah") + (augIds.has("eureka") ? ap * 0.3 : 0);
  if (augIds.has("purist___caster") && bonusAsFromGear > 0) {
    ah += bonusAsFromGear * 0.65;
    bonusAsFromGear = 0;
  }

  // Move Speed (including With Haste: +100% AH as bonus MS).
  const msFlat = bin.stats.moveSpeed + sum("ms") + (augIds.has("with_haste") ? ah : 0);
  let ms = msFlat * (1 + sum("msPct") / 100);
  // Move speed soft caps.
  if (ms > 490) ms = ms * 0.5 + 230;
  else if (ms > 415) ms = ms * 0.8 + 83;
  else if (ms < 220) ms = ms * 0.5 + 110;

  // Attack Speed (including Tap Dancer: +10% total MS as bonus AS, Dual Wield: +20% total AS).
  const bonusAs = base.asGrowth + bonusAsFromGear + (augIds.has("tap_dancer") ? ms * 0.1 : 0);
  const asCap = cm.uncappedAs ? 10 : cm.zeriAsConversion ? 1.5 : 3.0;
  const rawAs = (bin.stats.attackSpeed + bin.stats.attackSpeedRatio * (bonusAs / 100)) * augTotalAsMult;
  if (cm.zeriAsConversion && rawAs > 1.5) {
    const excessPct = ((rawAs - 1.5) / bin.stats.attackSpeedRatio) * 100;
    bonusAd += excessPct * 0.7;
  }
  const attackSpeed = cm.jhinWhisper ? 0.625 + 0.03 * (level - 1) : Math.min(asCap, rawAs);

  // Hecarim P (Warpath): 12%–24% (by level) of bonus Move Speed converts to Bonus AD.
  if (cm.hecarimWarpath && ms > bin.stats.moveSpeed) {
    const ratio = 0.12 + (0.12 * (level - 1)) / 17;
    bonusAd += (ms - bin.stats.moveSpeed) * ratio;
  }

  // Champion & Augment Bonus AD / Total AD multipliers.
  bonusAd *= cm.bonusAdMult * augBonusAdMult;
  let totalAd = (base.ad + bonusAd) * cm.adMult * augAdMult;
  if (cm.jhinWhisper) {
    const levelBonus = 0.04 + (0.4 * (level - 1)) / 17;
    totalAd *= 1 + levelBonus + crit * 0.003 + Math.max(0, bonusAs) * 0.0025;
  }
  bonusAd = totalAd - base.ad;

  // Nilah Q passive: +33% of Crit Chance as % Armor Penetration.
  const armorPen = sum("armorPen") + (cm.nilahCritArmorPen ? crit * 0.33 : 0);

  // Heal & Shield Power (including Protein Shake & Overflow).
  let hsp = sum("hsp");
  if (augIds.has("protein_shake")) {
    hsp += (Math.max(0, bonusArmor) / 100) * 35 + (Math.max(0, bonusMr) / 100) * 35;
  }
  if (augIds.has("overflow")) {
    const ov = 10 + (mana / 100) * 0.5;
    hsp += ov;
    g.abilityAmp += ov / 100;
  }

  // Attack Range (including Scoped / Scopier / Scopiest Weapons & Draw Your Sword).
  let augRangeBonus = 0;
  if (augIds.has("scoped_weapons")) augRangeBonus += ranged ? 50 : 75;
  if (augIds.has("scopier_weapons")) augRangeBonus += ranged ? 100 : 200;
  if (augIds.has("scopiest_weapons")) augRangeBonus += ranged ? 150 : 250;
  const finalRange = drawSword ? 200 : Math.round(bin.stats.range + cm.rangeBonus + augRangeBonus);

  const stats: FinalStats = {
    level,
    hp,
    baseHp: base.hp,
    mana,
    baseMana: base.mana,
    ad: totalAd,
    baseAd: base.ad,
    bonusAd,
    ap,
    armor: totalArmor,
    baseArmor: base.armor,
    mr: totalMr,
    baseMr: base.mr,
    attackSpeed,
    bonusAs,
    crit,
    critDamage: 1.75 + sum("critDmg") / 100,
    ah,
    ms,
    lethality: sum("lethality"),
    armorPen,
    magicPen: sum("magicPen"),
    magicPenFlat: sum("magicPenFlat"),
    lifesteal: sum("lifesteal"),
    omnivamp: sum("omnivamp"),
    hsp,
    tenacity: sum("tenacity"),
    range: finalRange,
    hpRegen: sum("hpRegenFlat"),
    manaRegen: manaRegenPct,
    parts: {
      hp: { base: base.hp, items: itemHp + (itemGains.hp ?? 0), runes: runeGains.hp ?? 0, other: Math.max(0, hp - base.hp - (itemHp + (itemGains.hp ?? 0)) - (runeGains.hp ?? 0)) },
      ad: { base: base.ad, items: (itemFlat.ad ?? 0) + (itemGains.ad ?? 0) + conv("ad"), runes: (runeGains.ad ?? 0) + (toAd ? adaptive * 0.6 : 0), other: Math.max(0, bonusAd - ((itemFlat.ad ?? 0) + (itemGains.ad ?? 0) + conv("ad")) - ((runeGains.ad ?? 0) + (toAd ? adaptive * 0.6 : 0))) },
      ap: { base: 0, items: Math.max(0, ap - (runeGains.ap ?? 0) - (otherGains.ap ?? 0) - (toAd ? 0 : adaptive)), runes: (runeGains.ap ?? 0) + (toAd ? 0 : adaptive), other: otherGains.ap ?? 0 },
      armor: { base: base.armor, items: Math.max(0, (itemFlat.armor ?? 0) + (itemGains.armor ?? 0)), runes: runeGains.armor ?? 0, other: Math.max(0, totalArmor - base.armor - ((itemFlat.armor ?? 0) + (itemGains.armor ?? 0)) - (runeGains.armor ?? 0)) },
      mr: { base: base.mr, items: Math.max(0, (itemFlat.mr ?? 0) + (itemGains.mr ?? 0)), runes: runeGains.mr ?? 0, other: Math.max(0, totalMr - base.mr - ((itemFlat.mr ?? 0) + (itemGains.mr ?? 0)) - (runeGains.mr ?? 0)) },
    },
  };

  // Target.
  const tb = input.target.bin ? baseStats(input.target.bin.stats, input.target.level) : { hp: 0, armor: 0, mr: 0 };
  const thp = tb.hp + input.target.hp;
  const tarmor = tb.armor + input.target.armor;
  const tmr = tb.mr + input.target.mr;
  const shredArmor = tarmor * (1 - Math.min(1, g.armorShred));
  const shredMr = tmr * (1 - Math.min(1, g.mrShred));
  const target: TargetStats = {
    hp: thp,
    armor: tarmor,
    mr: tmr,
    effArmor: shredArmor > 0 ? shredArmor * (1 - stats.armorPen / 100) - stats.lethality : shredArmor,
    effMr: shredMr > 0 ? shredMr * (1 - stats.magicPen / 100) - stats.magicPenFlat : shredMr,
  };

  const calc: CalcStats = {
    level,
    ap: stats.ap,
    ad: stats.ad,
    baseAd: stats.baseAd,
    armor: stats.armor,
    baseArmor: stats.baseArmor,
    mr: stats.mr,
    baseMr: stats.baseMr,
    hp: stats.hp,
    baseHp: stats.baseHp,
    mana: stats.mana,
    baseMana: stats.baseMana,
    attackSpeed: stats.attackSpeed,
    bonusAttackSpeed: stats.bonusAs / 100,
    moveSpeed: stats.ms,
    critChance: stats.crit / 100,
    critDamage: stats.critDamage,
    lethality: stats.lethality,
    range: stats.range,
  };

  return { stats, target, effects, unread, procs: g.procs, amp: g.amp, abilityAmp: g.abilityAmp, onHitMagic: g.onHitMagic, calc, champStacks, slotAh };
}

/** Damage after resistances: 100 / (100 + R), or 2 − 100 / (100 − R) for negative R. */
export function mitigation(resist: number): number {
  return resist >= 0 ? 100 / (100 + resist) : 2 - 100 / (100 - resist);
}

export function afterResist(raw: number, type: DamageType, t: TargetStats): number {
  if (type === "true") return raw;
  return raw * mitigation(type === "physical" ? t.effArmor : t.effMr);
}

/* ------------------------------------------------------------------ */
/* Abilities                                                           */
/* ------------------------------------------------------------------ */

export type Slot = "Q" | "W" | "E" | "R" | "P";

/** Ranks at a level for a max order like "QWE" (R at 6/11/16, one point in each basic first). */
/** Ranks at a level when skills are levelled in an order preset ("QWE"). */
export function autoRanks(level: number, order: string): Record<"Q" | "W" | "E" | "R", number> {
  return ranksAt(orderSequence(order), level);
}

export type LevelUpSlot = "Q" | "W" | "E" | "R";

/**
 * The 18 level-ups an order preset gives: the ultimate at 6, 11 and 16, one
 * point in each basic ability first, then the first ability in the order the
 * game lets you rank up (rank N needs level 2N − 1).
 */
export function orderSequence(order: string): LevelUpSlot[] {
  const keys = order.split("").filter((k): k is "Q" | "W" | "E" => k === "Q" || k === "W" || k === "E");
  const ranks = { Q: 0, W: 0, E: 0, R: 0 };
  const out: LevelUpSlot[] = [];
  for (let level = 1; level <= 18; level++) {
    let pick: LevelUpSlot | undefined;
    if (level === 6 || level === 11 || level === 16) pick = "R";
    else pick = keys.find((k) => ranks[k] === 0) ?? keys.find((k) => ranks[k] < 5 && ranks[k] + 1 <= Math.ceil(level / 2)) ?? keys.find((k) => ranks[k] < 5);
    pick ??= "Q";
    ranks[pick]++;
    out.push(pick);
  }
  return out;
}

/** Ranks after the level-ups up to `level`. */
export function ranksAt(levelUps: LevelUpSlot[], level: number): Record<LevelUpSlot, number> {
  const ranks = { Q: 0, W: 0, E: 0, R: 0 };
  for (const s of levelUps.slice(0, level)) ranks[s]++;
  return ranks;
}

const rCap = (level: number) => (level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0);
/** Whether one more point in `slot` at `level` is allowed with these ranks. */
const allowed = (ranks: Record<LevelUpSlot, number>, slot: LevelUpSlot, level: number) =>
  slot === "R" ? ranks.R + 1 <= rCap(level) : ranks[slot] + 1 <= Math.min(5, Math.ceil(level / 2));

/**
 * Whether a level-up order follows the game's rules: the ultimate at 6, 11
 * and 16 at the earliest, a basic ability at most rank (level + 1) / 2 and 5.
 */
export function validLevelUps(levelUps: LevelUpSlot[]): boolean {
  const ranks = { Q: 0, W: 0, E: 0, R: 0 };
  return levelUps.every((s, i) => {
    const ok = allowed(ranks, s, i + 1);
    ranks[s]++;
    return ok;
  });
}

/**
 * The order with `slot` at `level` (1–18), or null when the game wouldn't
 * allow that point there. Later levels keep their picks where they still fit;
 * the others go to the first ability the preset order allows.
 */
export function setLevelUp(levelUps: LevelUpSlot[], level: number, slot: LevelUpSlot, order = "QWE"): LevelUpSlot[] | null {
  const prefix = [...levelUps.slice(0, level - 1), slot];
  if (!validLevelUps(prefix)) return null;
  const ranks = ranksAt(prefix, level);
  const keys = order.split("") as LevelUpSlot[];
  const out = [...prefix];
  for (let l = level + 1; l <= levelUps.length; l++) {
    const want = levelUps[l - 1]!;
    const pick = allowed(ranks, want, l)
      ? want
      : ((["R", ...keys] as LevelUpSlot[]).find((k) => allowed(ranks, k, l) && (k !== "R" || l === 6 || l === 11 || l === 16)) ?? (["R", ...keys] as LevelUpSlot[]).find((k) => allowed(ranks, k, l)) ?? want);
    ranks[pick]++;
    out.push(pick);
  }
  return out;
}

export interface AbilityRow {
  slot: Slot;
  /** "spellPath|calcName" */
  key: string;
  calc: string;
  raw: number;
  partial: boolean;
  buffs: string[];
}

/** Every damage calculation of every ability at its rank. */
export function abilityRows(bin: ChampionBin, ranks: Record<string, number>, calc: CalcStats, stacks: Record<string, number>): AbilityRow[] {
  const rows: AbilityRow[] = [];
  for (const a of bin.abilities) {
    // Passives scale with level; spell values use rank 1.
    const rank = a.slot === "P" ? 1 : (ranks[a.slot] ?? 0);
    if (rank <= 0) continue;
    const names = new Set<string>();
    for (const sp of a.spells)
      for (const name of damageCalcs(sp)) {
        if (names.has(name)) continue;
        names.add(name);
        const r = evaluate(name, { spell: sp, rank, stats: calc, stacks });
        if (r.value <= 0) continue;
        rows.push({ slot: a.slot, key: `${sp.path}|${name}`, calc: name, raw: r.value, partial: r.partial, buffs: r.buffs });
      }
  }
  return rows;
}

/** Cooldown at a rank with ability haste. */
export function cooldownAt(bin: ChampionBin, slot: Slot, rank: number, ah: number): number | null {
  const a = bin.abilities.find((x) => x.slot === slot);
  const cds = a?.spells.map((s) => s.cooldown[Math.min(rank, s.cooldown.length - 1)] ?? 0).filter((v) => v > 0.5) ?? [];
  if (!cds.length) return null;
  return Math.max(...cds) * (100 / (100 + ah));
}

/** Expected auto attack damage with crits (before resistances). */
export const autoAttack = (s: FinalStats) => s.ad * (1 + (s.crit / 100) * (s.critDamage - 1));
