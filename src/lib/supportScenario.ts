// Support, healing, shielding and survivability calculator for Scenario Studio.
// Evaluates heal/shield calculations from champion .bin.json files, applies
// Heal & Shield Power (including Dawncore, Revitalize, Spirit Visage, Grievous Wounds),
// and estimates support item/rune contributions and team buffs.
import { evaluate, healCalcs, shieldCalcs, type ChampionBin } from "./championBin";
import { cooldownAt, type ScenarioResult, type Slot } from "./scenario";
import { tk } from "@/i18n";

export type SupportKind = "heal" | "shield";

export interface SupportRow {
  slot: Slot;
  calc: string;
  kind: SupportKind;
  raw: number;
  effective: number;
  cd: number | null;
  perSec: number | null;
  partial: boolean;
}

export interface SupportProc {
  id: string;
  source: "item" | "rune";
  kind: SupportKind;
  raw: number;
  effective: number;
  note?: string;
}

export interface TeamBuff {
  itemId: string;
  summary: string;
}

export interface SupportOptions {
  /** Target is the champion itself (enables Spirit Visage +25% bonus). */
  selfTarget: boolean;
  /** Target current health percentage (1-100); < 40% triggers Revitalize bonus. */
  targetHpPct: number;
  /** Grievous Wounds (-40% healing). */
  grievousWounds: boolean;
}

export interface SupportResult {
  effectiveHsp: number;
  healMult: number;
  shieldMult: number;
  rows: SupportRow[];
  procs: SupportProc[];
  buffs: TeamBuff[];
  totalHeal: number;
  totalShield: number;
  totalSupport: number;
  hps: number;
  sps: number;
  /** Champion's own effective HP including one rotation of self-heals & shields. */
  selfPhysEhp: number;
  selfMagicEhp: number;
}

const SLOTS: Slot[] = ["P", "Q", "W", "E", "R"];

/** Match base 4-digit item ID across SR, Arena (22xxxx) and ARAM (32xxxx). */
function hasItem(itemIds: string[], baseId: string): string | null {
  for (const id of itemIds) {
    if (id === baseId) return id;
    if (id.length === 6 && String(Number(id) % 10000) === baseId) return id;
  }
  return null;
}

export function computeSupport(
  bin: ChampionBin,
  base: ScenarioResult,
  ranks: Record<"Q" | "W" | "E" | "R", number>,
  itemIds: string[],
  perks: number[],
  stacks: Record<string, number>,
  opts: SupportOptions,
): SupportResult {
  const { stats, calc } = base;
  const level = calc.level;

  // Dawncore (6621): +2% Heal & Shield Power per 100% base mana regen.
  const dawncoreBonus = hasItem(itemIds, "6621") ? Math.floor(stats.manaRegen / 100) * 2 : 0;
  const effectiveHsp = stats.hsp + dawncoreBonus;

  const hspMult = 1 + effectiveHsp / 100;
  // Revitalize (8453) gives an extra multiplicative +10% on targets below 40% HP.
  const revitalizeLow = perks.includes(8453) && opts.targetHpPct < 40 ? 1.1 : 1;
  // Spirit Visage (3065) boosts healing & shielding received by +25% on self.
  const visageMult = opts.selfTarget && hasItem(itemIds, "3065") ? 1.25 : 1;
  // Grievous Wounds reduces healing by 40% (does not affect shields).
  const gwMult = opts.grievousWounds ? 0.6 : 1;

  const healMult = hspMult * revitalizeLow * visageMult * gwMult;
  const shieldMult = hspMult * revitalizeLow * visageMult;

  const rows: SupportRow[] = [];
  for (const ab of bin.abilities) {
    const slot = ab.slot as Slot;
    if (!SLOTS.includes(slot)) continue;
    const rank = slot === "P" ? 1 : ranks[slot];
    if (slot !== "P" && rank <= 0) continue;
    const cd = slot === "P" ? null : cooldownAt(bin, slot, rank, stats.ah + (base.slotAh?.[slot] ?? 0));
    const seen = new Set<string>();

    for (const sp of ab.spells) {
      for (const [kind, names] of [
        ["heal", healCalcs(sp)] as const,
        ["shield", shieldCalcs(sp)] as const,
      ]) {
        for (const name of names) {
          if (seen.has(`${kind}:${name}`)) continue;
          const ev = evaluate(name, { spell: sp, rank, stats: calc, stacks });
          if (!Number.isFinite(ev.value) || ev.value <= 0) continue;
          seen.add(`${kind}:${name}`);
          const effective = ev.value * (kind === "heal" ? healMult : shieldMult);
          rows.push({
            slot,
            calc: name,
            kind,
            raw: ev.value,
            effective,
            cd,
            perSec: cd && cd > 0 ? effective / cd : null,
            partial: ev.partial,
          });
        }
      }
    }
  }

  // Support item & rune heals/shields.
  const procs: SupportProc[] = [];
  const redemptionId = hasItem(itemIds, "3107");
  if (redemptionId) {
    const raw = 200 + 20 * (level - 1);
    // Redemption scales with 3x Heal & Shield Power.
    const eff = raw * (1 + (effectiveHsp * 3) / 100) * revitalizeLow * visageMult * gwMult;
    procs.push({ id: redemptionId, source: "item", kind: "heal", raw, effective: eff, note: tk("Scales with 3× Heal & Shield Power") });
  }
  const locketId = hasItem(itemIds, "3190");
  if (locketId) {
    const raw = 200 + (160 * (level - 1)) / 17;
    procs.push({ id: locketId, source: "item", kind: "shield", raw, effective: raw * shieldMult });
  }
  if (perks.includes(8214)) {
    // Summon Aery ally shield.
    const bonusAd = Math.max(0, stats.ad - stats.baseAd);
    const raw = 30 + (70 * (level - 1)) / 17 + 0.25 * stats.ap + 0.4 * bonusAd;
    procs.push({ id: "8214", source: "rune", kind: "shield", raw, effective: raw * shieldMult });
  }
  if (perks.includes(8465)) {
    // Guardian shield.
    const bonusHp = Math.max(0, stats.hp - stats.baseHp);
    const raw = 45 + (105 * (level - 1)) / 17 + 0.15 * stats.ap + 0.05 * bonusHp;
    procs.push({ id: "8465", source: "rune", kind: "shield", raw, effective: raw * shieldMult });
  }

  // Team buffs from support items.
  const buffs: TeamBuff[] = [];
  const ardent = hasItem(itemIds, "3504");
  if (ardent) buffs.push({ itemId: ardent, summary: tk("+25% Attack Speed, +20 magic on-hit (4 s)") });
  const sofw = hasItem(itemIds, "6616");
  if (sofw) buffs.push({ itemId: sofw, summary: tk("+45 Ability Power (4 s)") });
  const shurelya = hasItem(itemIds, "2065");
  if (shurelya) buffs.push({ itemId: shurelya, summary: tk("+30% Move Speed (4 s)") });
  const moonstone = hasItem(itemIds, "6617");
  if (moonstone) buffs.push({ itemId: moonstone, summary: tk("+30% chain heal / +35% chain shield") });

  // Pick the largest heal and shield per slot to avoid double-counting sub-calculations in totals.
  const bestBySlot = (kind: SupportKind) => {
    let sum = 0;
    let rate = 0;
    for (const slot of SLOTS) {
      const candidates = rows.filter((r) => r.slot === slot && r.kind === kind);
      if (!candidates.length) continue;
      const top = candidates.reduce((a, b) => (b.effective > a.effective ? b : a));
      sum += top.effective;
      if (top.perSec) rate += top.perSec;
    }
    return { sum, rate };
  };

  const abHeal = bestBySlot("heal");
  const abShield = bestBySlot("shield");
  const procHeal = procs.filter((p) => p.kind === "heal").reduce((n, p) => n + p.effective, 0);
  const procShield = procs.filter((p) => p.kind === "shield").reduce((n, p) => n + p.effective, 0);

  const totalHeal = abHeal.sum + procHeal;
  const totalShield = abShield.sum + procShield;
  const totalSupport = totalHeal + totalShield;

  const totalPool = stats.hp + totalSupport;
  const selfPhysEhp = totalPool * (1 + Math.max(0, stats.armor) / 100);
  const selfMagicEhp = totalPool * (1 + Math.max(0, stats.mr) / 100);

  return {
    effectiveHsp,
    healMult,
    shieldMult,
    rows,
    procs,
    buffs,
    totalHeal,
    totalShield,
    totalSupport,
    hps: abHeal.rate,
    sps: abShield.rate,
    selfPhysEhp,
    selfMagicEhp,
  };
}
