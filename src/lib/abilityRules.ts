// Abilities whose damage depends on how the combo goes: several hits per cast
// with a stronger last one (Jhin's R), or more damage the more health the
// target is missing (Jhin's, Veigar's and Kog'Maw's R). The game data says
// much of it on its own: a calculation such as
//   MaxIncreaseCalc = DamageCalc × (1 + PercentMissingAmp)
// means "+PercentMissingAmp × missing health". What the data leaves out (the
// number of shots, where a ramp stops) is written in RULES below; add a
// champion there when its ability needs it.
import type { BinSpell, Part } from "./championBin";
import { tk } from "@/i18n";

export interface HitPlan {
  /** Hits per cast (each one is the row's damage). */
  hits: number;
  /** Multiplier of each hit (length `hits`). */
  hitMult: number[];
  /** Damage multiplier against a target missing `m` (0–1) of its health; null when it doesn't matter. */
  missing: ((m: number) => number) | null;
  /** What makes it special, for the combo's tooltip (i18n keys and their values). */
  notes: { text: string; vars?: Record<string, number> }[];
}

interface Rule {
  spell: RegExp;
  calc: RegExp;
  plan: (dv: (name: string) => number) => Partial<HitPlan>;
}

const RULES: Rule[] = [
  // Four shots; the fourth deals FourthShotMultiplier (a critical strike).
  {
    spell: /\/JhinR$/,
    calc: /^DamageCalc$/,
    plan: (dv) => ({ hits: 4, hitMult: [1, 1, 1, dv("FourthShotMultiplier") || 2], notes: [{ text: tk("4 shots, the last one deals ×{n}"), vars: { n: dv("FourthShotMultiplier") || 2 } }] }),
  },
  // +1.5% per 1% missing health, up to ×MaxExecuteMult at 66.7% missing.
  {
    spell: /\/VeigarR$/,
    calc: /^MinDamage$/,
    plan: (dv) => {
      const max = dv("MaxExecuteMult") || 2;
      return { missing: (m) => 1 + (max - 1) * Math.min(1, m / (2 / 3)) };
    },
  },
  // +0.833% per 1% missing health; ×FinalDamageMult below 40% health.
  {
    spell: /\/KogMawLivingArtillery$/,
    calc: /^BaseDamageCalc$/,
    plan: (dv) => {
      const per = dv("TooltipMissingHealthDamageAmp") || 0.8333;
      const final = dv("FinalDamageMult") || 2;
      return { missing: (m) => (m > 0.6 ? final : 1 + per * m) };
    },
  },
  // Evelynn R: deals 2.4× damage to targets below 30% health.
  {
    spell: /\/EvelynnR$/,
    calc: /Damage/i,
    plan: (dv) => {
      const mult = dv("CritMultiplier") || 2.4;
      return { missing: (m) => (m >= 0.7 ? mult : 1), notes: [{ text: tk("Deals ×{n} damage below 30% health"), vars: { n: mult } }] };
    },
  },
  // Akali R2: up to +200% damage based on missing health (caps at 30% HP).
  {
    spell: /\/AkaliRb$/i,
    calc: /Damage/i,
    plan: () => ({ missing: (m) => 1 + 2 * Math.min(1, m / 0.7) }),
  },
  // Riven R2 (Wind Slash): up to 3× damage based on missing health (caps at 25% HP).
  {
    spell: /\/RivenIzunaBlade$/i,
    calc: /MinDamage|Damage/i,
    plan: () => ({ missing: (m) => 1 + 2 * Math.min(1, m / 0.75) }),
  },
  // Pantheon Q: crits for +100% base damage below 20% health.
  {
    spell: /\/PantheonQ$/i,
    calc: /TapDamage|Damage/i,
    plan: () => ({ missing: (m) => (m >= 0.8 ? 1.5 : 1), notes: [{ text: tk("Critical execute damage below 20% health") }] }),
  },
  // Morgana W: up to +170% damage based on target missing health.
  {
    spell: /\/MorganaW$/i,
    calc: /Damage/i,
    plan: () => ({ missing: (m) => 1 + 1.7 * m }),
  },
  // Miss Fortune R: fires multiple waves (12 / 14 / 16 waves by rank).
  {
    spell: /\/MissFortuneBulletTime$/i,
    calc: /DamagePerWave|WaveDamage/i,
    plan: (dv) => {
      const waves = Math.round(dv("Waves") || 12);
      return { hits: waves, notes: [{ text: tk("{n} waves"), vars: { n: waves } }] };
    },
  },
];

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * From the data: another calculation of the same spell that is this one × (1 +
 * a value named "…Missing…"), as Jhin's R has. The value is the extra damage
 * at 100% missing health.
 */
function missingFromData(spell: BinSpell, calc: string, dv: (name: string) => number): ((m: number) => number) | null {
  for (const c of Object.values(spell.calcs)) {
    if (c.__type !== "GameCalculationModified" || c.mModifiedGameCalculation !== calc) continue;
    const m = c.mMultiplier as Part | undefined;
    if (m?.__type !== "SumOfSubPartsCalculationPart") continue;
    const parts = (m.mSubparts ?? []) as Part[];
    const one = parts.find((p) => p.__type === "NumberCalculationPart" && num(p.mNumber) === 1);
    const named = parts.find((p) => p.__type === "NamedDataValueCalculationPart" && /missing/i.test(String(p.mDataValue)));
    if (parts.length !== 2 || !one || !named) continue;
    const amp = dv(String(named.mDataValue));
    if (amp > 0) return (x) => 1 + amp * x;
  }
  return null;
}

/** How one damage row behaves in a combo, or null when every hit is the same. */
export function hitPlan(spell: BinSpell, calc: string, rank: number): HitPlan | null {
  const dv = (name: string) => {
    const values = spell.dataValues[name];
    return values?.length ? num(values[Math.min(rank, values.length - 1)]) : 0;
  };
  const rule = RULES.find((r) => r.spell.test(spell.path) && r.calc.test(calc));
  const fromRule = rule?.plan(dv) ?? {};
  const missing = fromRule.missing ?? missingFromData(spell, calc, dv);
  const hits = fromRule.hits ?? 1;
  if (hits <= 1 && !missing) return null;
  const notes = [...(fromRule.notes ?? [])];
  if (missing) notes.push({ text: tk("More damage the more health the target is missing (counted last, as a finisher)") });
  return { hits, hitMult: fromRule.hitMult ?? Array.from({ length: hits }, () => 1), missing, notes };
}

export interface SimPart {
  /** Damage of one hit (after resistances). */
  per: number;
  /** Casts. */
  count: number;
  plan?: HitPlan | null;
}

/**
 * Damage of each part over the combo against a target with `hp` health that
 * starts with `startMissing` (0–1) of it gone. Parts that don't care about the
 * target's health go first (their order doesn't matter); the ones that scale
 * with missing health follow in the given order, as finishers, each hit seeing
 * the health the earlier hits left.
 */
export function simulateCombo(parts: SimPart[], hp: number, startMissing = 0): { totals: number[]; hits: number[][] } {
  const totals = parts.map(() => 0);
  const hits: number[][] = parts.map(() => []);
  let dealt = hp * Math.min(1, Math.max(0, startMissing));
  const order = [...parts.keys()].sort((a, b) => Number(!!parts[a]!.plan?.missing) - Number(!!parts[b]!.plan?.missing));
  for (const k of order) {
    const p = parts[k]!;
    const plan = p.plan;
    for (let c = 0; c < p.count; c++) {
      const mults = plan?.hitMult ?? [1];
      for (const mult of mults) {
        const missing = hp > 0 ? Math.min(1, dealt / hp) : 0;
        const d = p.per * mult * (plan?.missing ? plan.missing(missing) : 1);
        dealt += d;
        totals[k]! += d;
        // The first cast's hits, for the tooltip.
        if (c === 0) hits[k]!.push(d);
      }
    }
  }
  return { totals, hits };
}
