// A champion's live game data from CommunityDragon's export of the game files
// (characters/{alias}/{alias}.bin.json, updated every patch): base stats and
// each ability's spell calculations, the formulas the game's own tooltips
// use. Meraki's data (abilityData.ts) stopped at patch 14.23, so numbers for
// the Scenario builder come from here.
//
// A calculation is a list of formula parts. Supported parts are evaluated
// for a given rank, level and stats; anything else is reported as
// "partial" so the UI can say a number may be low.
// Checked on patch 26.23 (Azir, Talon, Garen, Nasus, Veigar).

export interface BinStats {
  hp: number;
  hpPerLevel: number;
  mana: number;
  manaPerLevel: number;
  ad: number;
  adPerLevel: number;
  armor: number;
  armorPerLevel: number;
  mr: number;
  mrPerLevel: number;
  attackSpeed: number;
  attackSpeedRatio: number;
  attackSpeedPerLevel: number;
  range: number;
  moveSpeed: number;
  /** 1 = adaptive force goes to AP by default. */
  adaptiveToAp: number;
}

export type Part = Record<string, unknown> & { __type?: string };
export interface Calc extends Part {
  mFormulaParts?: Part[];
  mMultiplier?: Part;
  mModifiedGameCalculation?: string;
  mDisplayAsPercent?: boolean;
}

export interface BinSpell {
  /** Spell object path, e.g. Characters/Azir/Spells/AzirWAbility/AzirW */
  path: string;
  dataValues: Record<string, number[]>;
  effects: number[][];
  calcs: Record<string, Calc>;
  cooldown: number[];
  cost: number[];
}

export interface BinAbility {
  slot: "Q" | "W" | "E" | "R" | "P";
  spells: BinSpell[];
}

export interface ChampionBin {
  stats: BinStats;
  abilities: BinAbility[];
}

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
/** Stats are numbers or { baseValue } (ModifiableFloat), depending on the field. */
const mod = (v: unknown) => (typeof v === "number" ? num(v) : num((v as { baseValue?: number } | undefined)?.baseValue));

const cache = new Map<string, Promise<ChampionBin>>();

/** alias as in Data Dragon ("MonkeyKing"); the export uses it lowercased. */
export function loadChampionBin(alias: string): Promise<ChampionBin> {
  const a = alias.toLowerCase();
  let p = cache.get(a);
  if (!p) {
    p = fetch(`https://raw.communitydragon.org/latest/game/data/characters/${a}/${a}.bin.json`).then(async (r) => {
      if (!r.ok) throw new Error(`CommunityDragon: HTTP ${r.status}`);
      return parseBin((await r.json()) as Record<string, Part>);
    });
    p.catch(() => cache.delete(a));
    cache.set(a, p);
  }
  return p;
}

export function parseBin(bin: Record<string, Part>): ChampionBin {
  const rootKey = Object.keys(bin).find((k) => /\/CharacterRecords\/Root$/i.test(k));
  const root = (rootKey ? bin[rootKey] : {}) as Record<string, unknown>;
  const res = (root.primaryAbilityResource ?? {}) as Record<string, unknown>;
  // The resource's fields have hashed names in the export: {726ee5cd} is the
  // base amount and {6216bf7b} the growth per level (checked on Talon, Azir).
  const stats: BinStats = {
    hp: mod(root.baseHPModifiable),
    hpPerLevel: mod(root.hpPerLevelModifiable),
    mana: mod(res["{726ee5cd}"]),
    manaPerLevel: mod(res["{6216bf7b}"]),
    ad: mod(root.baseDamageModifiable),
    adPerLevel: mod(root.damagePerLevelModifiable),
    armor: mod(root.baseArmorModifiable),
    armorPerLevel: mod(root.armorPerLevelModifiable),
    mr: mod(root.baseMR),
    mrPerLevel: mod(root.mrPerLevel),
    attackSpeed: mod(root.attackSpeedModifiable) || 0.625,
    attackSpeedRatio: mod(root.attackSpeedRatioModifiable) || mod(root.attackSpeedModifiable) || 0.625,
    attackSpeedPerLevel: mod(root.attackSpeedPerLevelModifiable),
    range: mod(root.attackRangeModifiable),
    moveSpeed: mod(root.baseMoveSpeedModifiable),
    adaptiveToAp: num(root.mAdaptiveForceToAbilityPowerWeight, 0),
  };
  // mAbilities isn't in Q/W/E/R order (Talon lists R first); spellNames is.
  const abilityPaths = (Array.isArray(root.mAbilities) ? root.mAbilities : []) as string[];
  const spellNames = (Array.isArray(root.spellNames) ? root.spellNames : []) as string[];
  const spellsDir = rootKey ? rootKey.replace(/\/CharacterRecords\/Root$/i, "/Spells") : "";
  const pathFor = (name: string | undefined) => {
    if (!name) return undefined;
    if (name.includes("/")) return `${spellsDir}/${name.split("/")[0]}`;
    return abilityPaths.find((p) => Object.keys(bin).some((k) => k === `${p}/${name}`));
  };
  const passive = typeof root.mCharacterPassiveSpell === "string" ? root.mCharacterPassiveSpell.replace(/\/[^/]+$/, "") : undefined;
  const slots: BinAbility["slot"][] = ["Q", "W", "E", "R"];
  const paths: [BinAbility["slot"], string | undefined][] = [...slots.map((slot, i) => [slot, pathFor(spellNames[i])] as [BinAbility["slot"], string | undefined]), ["P", passive]];
  const abilities: BinAbility[] = paths.map(([slot, path]) => ({
    slot,
    spells: path
      ? Object.entries(bin)
          .filter(([k, v]) => k.startsWith(`${path}/`) && (v as { mSpell?: unknown }).mSpell)
          .map(([k, v]) => toSpell(k, (v as { mSpell: Record<string, unknown> }).mSpell))
      : [],
  }));
  return { stats, abilities };
}

function toSpell(path: string, s: Record<string, unknown>): BinSpell {
  const dataValues: Record<string, number[]> = {};
  for (const dv of (s.DataValues ?? s.mDataValues ?? []) as { name?: string; mName?: string; values?: number[]; mValues?: number[] }[]) {
    const name = dv.name ?? dv.mName;
    if (name) dataValues[name] = dv.values ?? dv.mValues ?? [];
  }
  const effects = ((s.mEffectAmount ?? []) as { value?: number[] }[]).map((e) => e.value ?? []);
  return {
    path,
    dataValues,
    effects,
    calcs: (s.mSpellCalculations ?? {}) as Record<string, Calc>,
    cooldown: (s.cooldownTime as number[] | undefined) ?? [],
    cost: (s.mana as number[] | undefined) ?? [],
  };
}

/* ------------------------------------------------------------------ */
/* Evaluating calculations                                             */
/* ------------------------------------------------------------------ */

/** Stats a formula can read. Base/bonus split is kept for AD, HP, armor, MR. */
export interface CalcStats {
  level: number;
  ap: number;
  ad: number;
  baseAd: number;
  armor: number;
  baseArmor: number;
  mr: number;
  baseMr: number;
  hp: number;
  baseHp: number;
  mana: number;
  baseMana: number;
  attackSpeed: number;
  bonusAttackSpeed: number;
  moveSpeed: number;
  critChance: number;
  critDamage: number;
  lethality: number;
  range: number;
}

/**
 * The game's stat ids in calculations (mStat; 0 when missing), read off how
 * champions use them (2026-12-03): 0 AP, 1 armor, 2 AD, 4 attack speed,
 * 6 magic resist, 8 crit chance, 9 crit damage, 11/12 health. Others are
 * reported as partial.
 */
function statValue(s: CalcStats, id: number, formula: number): number | null {
  // mStatFormula: missing = total, 1 = base, 2 = bonus.
  const pick = (total: number, base: number) => (formula === 1 ? base : formula === 2 ? total - base : total);
  switch (id) {
    case 0:
      return formula === 1 ? 0 : s.ap;
    case 1:
      return pick(s.armor, s.baseArmor);
    case 2:
      return pick(s.ad, s.baseAd);
    case 4:
      return formula === 2 ? s.bonusAttackSpeed : s.attackSpeed;
    case 6:
      return pick(s.mr, s.baseMr);
    case 8:
      return s.critChance;
    case 9:
      // Bonus crit damage is what items add on top of the base 175%.
      return formula === 2 ? s.critDamage - 1.75 : s.critDamage;
    case 11:
    case 12:
      return pick(s.hp, s.baseHp);
    default:
      return null;
  }
}

export interface EvalContext {
  spell: BinSpell;
  rank: number;
  stats: CalcStats;
  /** Stack counts by buff name (BuffCounter parts); 0 when not set. */
  stacks: Record<string, number>;
}

export interface EvalResult {
  value: number;
  /** Some part could not be evaluated (its value counts as 0). */
  partial: boolean;
  /** Buff counters the formula reads (for stack inputs). */
  buffs: string[];
}

function dv(ctx: EvalContext, name: unknown): number {
  const values = ctx.spell.dataValues[String(name)];
  if (!values?.length) return 0;
  return num(values[Math.min(ctx.rank, values.length - 1)]);
}

function lerpLevel(start: number, end: number, level: number) {
  return start + ((end - start) * (Math.min(18, Math.max(1, level)) - 1)) / 17;
}

export function breakpoints(p: Part, level: number): number {
  let v = num(p.mLevel1Value);
  // From level 2 until the first breakpoint, mInitialBonusPerLevel applies.
  const initial = num(p.mInitialBonusPerLevel);
  const bps = ((p.mBreakpoints ?? []) as Part[]).map((b) => ({ level: num(b.mLevel, 1), per: num(b.mBonusPerLevelAtAndAfter), at: num(b.mAdditionalBonusAtThisLevel) })).sort((a, b) => a.level - b.level);
  for (let lvl = 2; lvl <= level; lvl++) {
    const bp = [...bps].reverse().find((b) => b.level <= lvl);
    v += bp ? bp.per : initial;
    for (const b of bps) if (b.level === lvl) v += b.at;
  }
  return v;
}

function evalPart(p: Part | undefined, ctx: EvalContext, out: EvalResult): number {
  if (!p) return 0;
  const st = ctx.stats;
  switch (p.__type) {
    case "NamedDataValueCalculationPart":
      return dv(ctx, p.mDataValue);
    case "NumberCalculationPart":
      return num(p.mNumber);
    case "EffectValueCalculationPart": {
      const e = ctx.spell.effects[num(p.mEffectIndex, 1) - 1] ?? [];
      return num(e[Math.min(ctx.rank, e.length - 1)]);
    }
    case "StatByCoefficientCalculationPart":
    case "StatByNamedDataValueCalculationPart": {
      const v = statValue(st, num(p.mStat), num(p.mStatFormula));
      if (v === null) {
        out.partial = true;
        return 0;
      }
      const coef = p.__type === "StatByCoefficientCalculationPart" ? num(p.mCoefficient) : dv(ctx, p.mDataValue);
      return v * coef;
    }
    case "StatBySubPartCalculationPart": {
      const v = statValue(st, num(p.mStat), num(p.mStatFormula));
      if (v === null) {
        out.partial = true;
        return 0;
      }
      return v * evalPart(p.mSubpart as Part, ctx, out);
    }
    case "AbilityResourceByCoefficientCalculationPart":
      return (num(p.mStatFormula) === 2 ? st.mana - st.baseMana : num(p.mStatFormula) === 1 ? st.baseMana : st.mana) * num(p.mCoefficient);
    case "ByCharLevelInterpolationCalculationPart":
      return lerpLevel(num(p.mStartValue), num(p.mEndValue), st.level);
    case "ByCharLevelBreakpointsCalculationPart":
      return breakpoints(p, st.level);
    case "ByCharLevelFormulaCalculationPart": {
      const values = (p.mValues ?? []) as number[];
      return num(values[Math.min(values.length - 1, st.level)]) || num(values[st.level - 1]);
    }
    case "SumOfSubPartsCalculationPart":
      return ((p.mSubparts ?? []) as Part[]).reduce((n, sp) => n + evalPart(sp, ctx, out), 0);
    case "ProductOfSubPartsCalculationPart":
      return evalPart(p.mPart1 as Part, ctx, out) * evalPart(p.mPart2 as Part, ctx, out);
    case "BuffCounterByCoefficientCalculationPart":
    case "BuffCounterByNamedDataValueCalculationPart": {
      const name = String(p.mBuffName ?? "");
      if (!out.buffs.includes(name)) out.buffs.push(name);
      const coef = p.__type === "BuffCounterByCoefficientCalculationPart" ? num(p.mCoefficient) : dv(ctx, p.mDataValue);
      return (ctx.stacks[name] ?? 0) * coef;
    }
    default:
      out.partial = true;
      return 0;
  }
}

export function evaluate(name: string, ctx: EvalContext, depth = 0): EvalResult {
  const out: EvalResult = { value: 0, partial: false, buffs: [] };
  const calc = ctx.spell.calcs[name];
  if (!calc || depth > 5) return { ...out, partial: true };
  if (calc.__type === "GameCalculationModified") {
    const base = evaluate(String(calc.mModifiedGameCalculation), ctx, depth + 1);
    out.partial = base.partial;
    out.buffs.push(...base.buffs);
    out.value = base.value * (calc.mMultiplier ? evalPart(calc.mMultiplier, ctx, out) : 1);
    return out;
  }
  out.value = (calc.mFormulaParts ?? []).reduce((n, p) => n + evalPart(p, ctx, out), 0);
  if (calc.mMultiplier) out.value *= evalPart(calc.mMultiplier, ctx, out);
  return out;
}

const EXCLUDE_CALC =
  /(?:mod|ratio|percent|perc|pct|reduction|amp|mult|multiplier|threshold|cap|duration|cooldown|timer|scaling|cost|decay|storage|upgrade|increase)(?:tooltip|calc|calculated|tt|only|modified)*$/i;

/** Calculations that read as damage (not ratios, percentages, shields, costs or cooldowns). */
export function damageCalcs(spell: BinSpell): string[] {
  return Object.entries(spell.calcs)
    .filter(([name, c]) => /(?:damage|dmg)/i.test(name) && !EXCLUDE_CALC.test(name) && !/percent|perc|pct|ratio|reduction|increase|upgrade|storage|mult/i.test(name) && !c.mDisplayAsPercent)
    .map(([name]) => name);
}

/** Calculations that read as healing (not health pools, mana/energy restores, costs, cooldowns or percentages). */
export function healCalcs(spell: BinSpell): string[] {
  return Object.entries(spell.calcs)
    .filter(
      ([name, c]) =>
        /(?:heal(?!th)|regen|restore)/i.test(name) &&
        !/damage|dmg|shield|barrier|mana|energy|cost|decay|cooldown|timer|threshold|perc|percent|pct/i.test(name) &&
        !EXCLUDE_CALC.test(name) &&
        !c.mDisplayAsPercent,
    )
    .map(([name]) => name);
}

/** Calculations that read as shields (not cooldowns, ratios, scaling or damage). */
export function shieldCalcs(spell: BinSpell): string[] {
  return Object.entries(spell.calcs)
    .filter(
      ([name, c]) =>
        /(?:shield|barrier)/i.test(name) &&
        !/damage|dmg|break|shred|cooldown|timer|ratio|scaling|perc|percent|pct/i.test(name) &&
        !EXCLUDE_CALC.test(name) &&
        !c.mDisplayAsPercent,
    )
    .map(([name]) => name);
}

/** "TotalDamage" → "Total Damage". */
export const splitName = (name: string) =>
  name
    .replace(/^\{.*\}$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    // "PAttack" -> "P Attack" (a one-letter prefix such as P for passive)
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/_/g, " ")
    .trim();

/* ------------------------------------------------------------------ */
/* Champion stats                                                      */
/* ------------------------------------------------------------------ */

/** League's stat growth: base + growth × (lvl − 1) × (0.7025 + 0.0175 × (lvl − 1)). */
export const growth = (level: number) => (level - 1) * (0.7025 + 0.0175 * (level - 1));
