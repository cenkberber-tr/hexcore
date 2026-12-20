// Item and rune damage in the Scenario builder's combo, and how many times it
// goes off. Item numbers come from the game's item formulas (items.bin, the
// same data as the item texts), so they follow level and stats. How often an
// effect fires is worked out from the combo: on-hit effects with every
// attack, spellblade after each ability, Press the Attack after 3 attacks…
import { evaluate, type BinSpell, type CalcStats, type Calc } from "./championBin";
import type { ItemGameData } from "./itemTooltips";
import type { DamageType } from "./scenario";
import { t } from "@/i18n";

export type Trigger =
  | { kind: "onhit" }
  | { kind: "every"; n: number }
  | { kind: "energized"; per: number }
  | { kind: "spellblade" }
  | { kind: "hits"; n: number }
  | { kind: "attacks"; n: number }
  | { kind: "ability" }
  | { kind: "attack" }
  | { kind: "once" }
  | { kind: "active" };

/** What the combo has, for counting. */
export interface ComboShape {
  attacks: number;
  /** Ability casts (Q, W, E, R). */
  abilities: number;
}

/** How many times an effect goes off in a combo. */
export function autoCount(t: Trigger, c: ComboShape): number {
  switch (t.kind) {
    case "onhit":
      return c.attacks;
    case "every":
      return Math.floor(c.attacks / t.n);
    case "energized":
      // Charged at the start, then again after enough attacks.
      return c.attacks > 0 ? 1 + Math.floor((c.attacks - 1) / t.per) : 0;
    case "spellblade":
      // The attack after each ability (one at a time; 1.5 s cooldown).
      return Math.min(c.attacks, c.abilities);
    case "hits":
      return c.attacks + c.abilities >= t.n ? 1 : 0;
    case "attacks":
      return c.attacks >= t.n ? 1 : 0;
    case "ability":
      return c.abilities > 0 ? 1 : 0;
    case "attack":
      return c.attacks > 0 ? 1 : 0;
    case "once":
    case "active":
      return 1;
  }
}

/** The rule in words (tooltip on the count). */
export function triggerText(rule: Trigger): string {
  switch (rule.kind) {
    case "onhit":
      return t("Every basic attack");
    case "every":
      return t("Once every {n} basic attacks", { n: rule.n });
    case "energized":
      return t("First attack, then again after about {n} attacks", { n: rule.per });
    case "spellblade":
      return t("The attack after each ability");
    case "hits":
      return rule.n === 1 ? t("Once, with the first hit") : t("Once {n} separate attacks or abilities hit", { n: rule.n });
    case "attacks":
      return t("Once {n} attacks hit", { n: rule.n });
    case "ability":
      return t("Once, with the first ability");
    case "attack":
      return t("Once, with the first attack");
    case "once":
      return t("Once per combo");
    case "active":
      return t("Active: set how many times you use it");
  }
}

/** Keystones that deal damage (scenario.ts adds them as procs), by rune id. */
export const RUNE_TRIGGERS: Record<string, Trigger> = {
  "8005": { kind: "attacks", n: 3 }, // Press the Attack
  "8112": { kind: "hits", n: 3 }, // Electrocute
  "8229": { kind: "ability" }, // Arcane Comet
  "8214": { kind: "hits", n: 1 }, // Summon Aery
  "8128": { kind: "once" }, // Dark Harvest
  "8437": { kind: "attack" }, // Grasp of the Undying
};

interface ItemRule {
  type: DamageType;
  trigger: Trigger;
  /** An item calculation, or a custom amount from the item's values. */
  calc?: string;
  amount?: (v: Record<string, number>, hp: number, ranged: boolean, calc: (name: string) => number) => number;
  /** Spellblade items don't stack: only the strongest counts. */
  spellblade?: boolean;
}

// Checked against items.cdtb.bin.json, patch 26.23 (2026-12-03).
const ITEM_RULES: Record<string, ItemRule> = {
  "3115": { type: "magic", trigger: { kind: "onhit" }, calc: "TotalOnHitDamage" }, // Nashor's Tooth
  "3091": { type: "magic", trigger: { kind: "onhit" }, calc: "OnHitDamage" }, // Wit's End
  "3302": { type: "magic", trigger: { kind: "onhit" }, calc: "OnHitDamage" }, // Terminus
  "3748": { type: "physical", trigger: { kind: "onhit" }, calc: "OnHitDamageCalc" }, // Titanic Hydra
  // Blade of the Ruined King: % of the target's current health (full health here).
  "3153": { type: "physical", trigger: { kind: "onhit" }, amount: (v, hp, ranged) => hp * (ranged ? (v.RangedValue ?? 0.06) : (v.MeleeValue ?? 0.09)) },
  "6672": { type: "physical", trigger: { kind: "every", n: 3 }, calc: "DamageAmount" }, // Kraken Slayer
  "3087": { type: "magic", trigger: { kind: "energized", per: 11 }, amount: (v) => v.ChainDamage ?? 0 }, // Statikk Shiv
  "3095": { type: "magic", trigger: { kind: "attack" }, calc: "TotalProcDamage" }, // Stormrazor
  "3084": { type: "physical", trigger: { kind: "attack" }, calc: "DamageProcCalc" }, // Heartsteel
  "3742": { type: "physical", trigger: { kind: "attack" }, calc: "MaxDamageCalc" }, // Dead Man's Plate
  // Spellblade
  "3057": { type: "physical", trigger: { kind: "spellblade" }, calc: "SpellbladeDamage", spellblade: true }, // Sheen
  "3078": { type: "physical", trigger: { kind: "spellblade" }, calc: "SpellbladeDamage", spellblade: true }, // Trinity Force
  "3100": { type: "magic", trigger: { kind: "spellblade" }, calc: "SpellbladeDamage", spellblade: true }, // Lich Bane
  "6662": { type: "physical", trigger: { kind: "spellblade" }, calc: "SpellbladeDamage", spellblade: true }, // Iceborn Gauntlet
  "3508": { type: "physical", trigger: { kind: "spellblade" }, calc: "SpellbladeDamage", spellblade: true }, // Essence Reaver
  "3877": { type: "physical", trigger: { kind: "spellblade" }, calc: "SpellbladeDamage", spellblade: true }, // Bloodsong
  "2510": { type: "magic", trigger: { kind: "spellblade" }, calc: "SpellbladeDamage", spellblade: true }, // Dusk and Dawn
  // On ability damage
  "6655": { type: "magic", trigger: { kind: "ability" }, calc: "Damage" }, // Luden's Echo
  "4646": { type: "magic", trigger: { kind: "ability" }, calc: "SquallDamage" }, // Stormsurge
  "2503": { type: "magic", trigger: { kind: "ability" }, amount: (v, _hp, _r, calc) => calc("BurnDamagePerSecondCalc") * (v.BurnDuration ?? 3) }, // Blackfire Torch
  "6653": { type: "magic", trigger: { kind: "ability" }, amount: (v, hp) => hp * (v.BurnPercentHealthDamage ?? 0.02) * (v.BurnDuration ?? 3) }, // Liandry's Torment
  // Eclipse: two separate hits within 2 seconds.
  "6692": { type: "physical", trigger: { kind: "hits", n: 2 }, amount: (v, hp, ranged) => hp * (v.MeleePercMaxHP ?? 0.08) * (ranged ? (v.RangedPercMaxHPMult ?? 0.625) : 1) },
  // Actives
  "3146": { type: "magic", trigger: { kind: "active" }, calc: "ActiveDamage" }, // Hextech Gunblade
  "3152": { type: "magic", trigger: { kind: "active" }, calc: "FireboltDamage" }, // Hextech Rocketbelt
  "3074": { type: "physical", trigger: { kind: "active" }, calc: "PrimaryDamage" }, // Ravenous Hydra
  "3077": { type: "physical", trigger: { kind: "active" }, calc: "PrimaryDamage" }, // Tiamat
  "6698": { type: "physical", trigger: { kind: "active" }, calc: "SlashDamageBase" }, // Profane Hydra
  "6631": { type: "physical", trigger: { kind: "active" }, calc: "SlashDamage" }, // Stridebreaker
};

export interface ItemProc {
  id: string;
  itemId: string;
  type: DamageType;
  trigger: Trigger;
  /** Damage of one hit before resistances. */
  amount: (stats: CalcStats, targetHp: number) => number;
}

/** Evaluates an item calculation with the champion's stats (ranged copies scaled down). */
function itemCalc(d: ItemGameData, name: string, stats: CalcStats, ranged: boolean): number {
  const calc = d.calcs[name] as (Calc & { mRangedMultiplier?: Calc }) | undefined;
  if (!calc) return 0;
  const calcs: Record<string, Calc> = { ...(d.calcs as Record<string, Calc>) };
  if (calc.mRangedMultiplier) calcs.__ranged = { mFormulaParts: [calc.mRangedMultiplier] };
  const spell: BinSpell = { path: "", dataValues: Object.fromEntries(Object.entries(d.values).map(([k, v]) => [k, [v]])), effects: [], calcs, cooldown: [], cost: [] };
  const ctx = { spell, rank: 0, stats, stacks: {} };
  const v = evaluate(name, ctx).value;
  return ranged && calc.mRangedMultiplier ? v * evaluate("__ranged", ctx).value : v;
}

/** Damage effects of the items in a build (spellblade: only the strongest). */
export function itemProcs(itemIds: string[], items: Record<string, ItemGameData>, ranged: boolean, stats: CalcStats, targetHp: number): ItemProc[] {
  const out: ItemProc[] = [];
  let blade: { proc: ItemProc; v: number } | null = null;
  for (const id of new Set(itemIds)) {
    const rule = ITEM_RULES[id];
    const d = items[id];
    if (!rule || !d) continue;
    const amount = (s: CalcStats, hp: number) =>
      rule.amount ? rule.amount(d.values, hp, ranged, (name) => itemCalc(d, name, s, ranged)) : rule.calc ? itemCalc(d, rule.calc, s, ranged) : 0;
    const proc: ItemProc = { id: `item:${id}`, itemId: id, type: rule.type, trigger: rule.trigger, amount };
    if (rule.spellblade) {
      const v = amount(stats, targetHp);
      if (!blade || v > blade.v) blade = { proc, v };
    } else out.push(proc);
  }
  if (blade) out.push(blade.proc);
  return out;
}
