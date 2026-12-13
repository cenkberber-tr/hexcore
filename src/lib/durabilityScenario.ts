// Durability, tankiness, defensive item/ability reflection & scenario combination
// calculator for Scenario Studio.
//
// Computes incoming damage mitigation against customizable attacker profiles
// (physical/magic/true mix, armor/magic pen, lethality, crit chance, attack speed),
// defensive item passives (Thornmail/Bramble reflect, Steelcaps, Randuin's,
// Frozen Heart, Death's Dance, Force of Nature, Spirit Visage, Sterak's, Maw,
// Shieldbow, Seraph's, Kaenic Rookern, Fimbulwinter, Locket, Sunfire/Hollow Radiance),
// defensive runes (Bone Plating, Second Wind, Revitalize), champion defensive
// abilities, and all 2^k event combinations + attacker-archetype comparisons.
import { evaluate, healCalcs, shieldCalcs, type ChampionBin } from "./championBin";
import { cooldownAt, mitigation, type ScenarioResult, type Slot } from "./scenario";
import { tk } from "@/i18n";

export type AttackerPresetId = "adc" | "assassin" | "mage" | "bruiser" | "mixed";

export interface AttackerProfile {
  preset: AttackerPresetId;
  /** Incoming raw DPS before your armor/MR/reductions. */
  rawDps: number;
  /** Incoming basic attacks per second (used for Thornmail, Steelcaps, Randuin's, Frozen Heart, Bone Plating). */
  attackSpeed: number;
  /** Share of incoming DPS that is basic attacks (0-100). */
  aaSharePct: number;
  /** Physical / Magic / True damage split (normalized to sum to 100%). */
  physPct: number;
  magicPct: number;
  truePct: number;
  /** Attacker critical strike chance (0-100) and crit damage multiplier (1.75 or 2.15 w/ IE). */
  critChance: number;
  critDamage: number;
  /** Attacker penetrations. */
  lethality: number;
  armorPenPct: number;
  magicPenFlat: number;
  magicPenPct: number;
  /** Fight window in seconds for sustained healing, Death's Dance bleed, Sunfire & Thornmail totals. */
  fightDuration: number;
  /** Whether the attacker applies Grievous Wounds (-40% healing). */
  grievousWounds: boolean;
  /** Whether champion defensive abilities (e.g. Alistar R, Garen W, Rammus W) are toggled active. */
  defensiveAbilityActive: boolean;
  /** Attacker MR (for calculating net Thornmail/Sunfire/Rammus W reflected magic damage). */
  attackerMr: number;
}

export const ATTACKER_PRESETS: Record<AttackerPresetId, { label: string; profile: Omit<AttackerProfile, "preset" | "fightDuration" | "grievousWounds" | "defensiveAbilityActive" | "attackerMr"> }> = {
  adc: {
    label: tk("Marksman (Crit)"),
    profile: { rawDps: 850, attackSpeed: 1.85, aaSharePct: 85, physPct: 88, magicPct: 7, truePct: 5, critChance: 75, critDamage: 2.15, lethality: 0, armorPenPct: 35, magicPenFlat: 0, magicPenPct: 0 },
  },
  assassin: {
    label: tk("Assassin (Lethality)"),
    profile: { rawDps: 950, attackSpeed: 1.0, aaSharePct: 30, physPct: 92, magicPct: 5, truePct: 3, critChance: 0, critDamage: 1.75, lethality: 54, armorPenPct: 30, magicPenFlat: 0, magicPenPct: 0 },
  },
  mage: {
    label: tk("Mage (Burst)"),
    profile: { rawDps: 900, attackSpeed: 0.75, aaSharePct: 8, physPct: 5, magicPct: 90, truePct: 5, critChance: 0, critDamage: 1.75, lethality: 0, armorPenPct: 0, magicPenFlat: 18, magicPenPct: 40 },
  },
  bruiser: {
    label: tk("Fighter (Mixed)"),
    profile: { rawDps: 720, attackSpeed: 1.35, aaSharePct: 55, physPct: 65, magicPct: 15, truePct: 20, critChance: 0, critDamage: 1.75, lethality: 0, armorPenPct: 24, magicPenFlat: 0, magicPenPct: 0 },
  },
  mixed: {
    label: tk("Mixed Team"),
    profile: { rawDps: 1000, attackSpeed: 1.4, aaSharePct: 45, physPct: 50, magicPct: 40, truePct: 10, critChance: 25, critDamage: 1.75, lethality: 15, armorPenPct: 20, magicPenFlat: 12, magicPenPct: 20 },
  },
};

export function defaultAttackerProfile(preset: AttackerPresetId = "adc"): AttackerProfile {
  return {
    preset,
    ...ATTACKER_PRESETS[preset].profile,
    fightDuration: 10,
    grievousWounds: false,
    defensiveAbilityActive: true,
    attackerMr: 50,
  };
}

export interface DefenseLayer {
  id: string;
  source: "item" | "rune" | "champion";
  ref: string;
  nameKey: string;
  category: "mitigation" | "shield" | "heal" | "reflect";
  summaryKey: string;
  summaryParams?: Record<string, string | number>;
  /** Numeric shield / heal / reflect / damage blocked contribution (for sorting/display). */
  value: number;
  unit: "shield" | "magicShield" | "heal" | "pct" | "flat" | "dmg";
}

export interface ReflectionBreakdown {
  /** Reflected magic damage per incoming basic attack (pre-mitigation / after attacker MR). */
  perHitRaw: number;
  perHitNet: number;
  /** Passive AoE / burn magic DPS (Sunfire / Hollow Radiance). */
  burnDpsRaw: number;
  burnDpsNet: number;
  /** Total reflected + passive damage dealt back to the attacker during your survival time. */
  totalReturnNet: number;
  /** Effective incoming attacks per second (after Frozen Heart slow). */
  effectiveAttacksPerSec: number;
  /** Total incoming attacks survived. */
  hitsTaken: number;
  /** Individual sources (Thornmail, Bramble, Rammus W, Sunfire, Hollow Radiance). */
  sources: { id: string; source: "item" | "champion"; ref: string; labelKey: string; perHitRaw: number; dpsRaw: number }[];
}

export interface CombinationRow {
  id: string;
  /** Human-readable active flags for this scenario permutation. */
  shieldsOn: boolean;
  abilityOn: boolean;
  healingOn: boolean;
  penOn: boolean;
  effectiveHp: number;
  survivalSec: number;
  hitsSurvived: number;
  totalReturnDmg: number;
  /** True if this row matches the user's current active configuration. */
  isCurrent: boolean;
}

export interface ArchetypeComparison {
  preset: AttackerPresetId;
  labelKey: string;
  mitigationPct: number;
  effectiveHp: number;
  survivalSec: number;
  hitsSurvived: number;
  totalReturnDmg: number;
}

export interface DurabilityResult {
  /** Effective Armor & MR after attacker penetrations (plus Force of Nature if equipped). */
  effArmor: number;
  effMr: number;
  /** Blended incoming damage multiplier (0..1; lower = tankier). */
  blendedTakenMult: number;
  /** Overall damage reduction percentage (0..100). */
  mitigationPct: number;
  /** Base HP + effective shields (physical/all + applicable magic shield) + Death's Dance stagger buffer. */
  totalShields: number;
  magicOnlyShields: number;
  /** Self-healing over the fight duration (champion abilities + runes + Spirit Visage / GW). */
  sustainedSelfHeal: number;
  /** Effective raw damage you can absorb before dying (HP + shields + sustained self-healing / blendedTakenMult). */
  totalEffectiveHp: number;
  /** Pure physical / pure magic EHP including shields. */
  physEhp: number;
  magicEhp: number;
  /** Net incoming DPS after all reductions (armor, MR, Steelcaps, Randuin's, Frozen Heart, champ DR, flat DR). */
  netIncomingDps: number;
  /** Estimated survival time in seconds against the configured attacker. */
  survivalSec: number;
  /** Death's Dance staggered bleed damage per second (0 if not equipped). */
  deathsDanceStaggerPct: number;
  /** Champion defensive ability description (if champion has a built-in DR/reflect ability). */
  champDefenseNote: { slot: Slot; labelKey: string; drPct: number; flatDr: number; magicOnly?: boolean; physOnly?: boolean } | null;
  /** Every active defensive layer (items, runes, champion abilities). */
  layers: DefenseLayer[];
  /** Thornmail / Bramble / Rammus W / Sunfire reflection & return damage breakdown. */
  reflection: ReflectionBreakdown;
  /** All 2^k combinations of active defensive events (shields × ability × healing × enemy pen). */
  combinations: CombinationRow[];
  /** Performance of this build across all 5 attacker archetypes. */
  archetypes: ArchetypeComparison[];
}

/** Matches either 4-digit SR ID or 6-digit Arena/Mayhem variant (same last 4 digits). */
function findItemId(itemIds: string[], base4: string): string | null {
  return itemIds.find((id) => id === base4 || (id.length === 6 && id.endsWith(base4))) ?? null;
}

interface ChampDefenseRule {
  slot: Slot;
  labelKey: string;
  /** General damage reduction fraction (0..1) by ability rank (1-based) or flat. */
  dr?: (rank: number) => number;
  /** Physical-only damage reduction fraction. */
  physDr?: (rank: number) => number;
  /** Magic-only damage reduction fraction. */
  magicDr?: (rank: number) => number;
  /** Flat pre-mitigation damage reduction per hit (Amumu E, Fizz P, Leona W). */
  flatDr?: (rank: number, bonusArmor: number, bonusMr: number, ap: number) => number;
  /** Bonus magic damage reflected per incoming basic attack (Rammus W). */
  reflectPerHit?: (rank: number, totalArmor: number, totalMr: number) => number;
  /** Self-heal multiplier (e.g. Aatrox R). */
  selfHealMult?: (rank: number) => number;
  /** Extra max-HP shield when champion bin doesn't expose it cleanly (Malphite P, Mordekaiser W). */
  extraShield?: (maxHp: number, rank: number) => number;
}

const CHAMP_DEFENSE: Record<string, ChampDefenseRule> = {
  alistar: { slot: "R", labelKey: tk("Unbreakable Will damage reduction"), dr: (r) => [0.55, 0.55, 0.65, 0.75][Math.min(3, r)] ?? 0.55 },
  amumu: {
    slot: "E",
    labelKey: tk("Tantrum flat physical reduction"),
    flatDr: (r, ba, bmr) => ([5, 5, 7, 9, 11, 13][Math.min(5, r)] ?? 5) + 0.03 * ba + 0.03 * bmr,
  },
  belveth: { slot: "E", labelKey: tk("Royal Maelstrom damage reduction"), dr: (r) => [0.35, 0.35, 0.4, 0.45, 0.5, 0.55][Math.min(5, r)] ?? 0.35 },
  braum: { slot: "E", labelKey: tk("Unbreakable shield damage reduction"), dr: (r) => [0.35, 0.35, 0.4, 0.45, 0.5, 0.55][Math.min(5, r)] ?? 0.35 },
  briar: { slot: "E", labelKey: tk("Chilling Scream damage reduction"), dr: () => 0.35 },
  fizz: { slot: "P", labelKey: tk("Nimble Fighter flat damage reduction"), flatDr: (_r, _ba, _bmr, ap) => 4 + 0.01 * ap },
  galio: {
    slot: "W",
    labelKey: tk("Shield of Durand magic & physical reduction"),
    magicDr: (r) => [0.25, 0.25, 0.3, 0.35, 0.4, 0.45][Math.min(5, r)] ?? 0.25,
    physDr: (r) => ([0.25, 0.25, 0.3, 0.35, 0.4, 0.45][Math.min(5, r)] ?? 0.25) * 0.5,
  },
  garen: { slot: "W", labelKey: tk("Courage damage reduction"), dr: () => 0.3 },
  gragas: { slot: "W", labelKey: tk("Drunken Rage damage reduction"), dr: (r) => [0.1, 0.1, 0.12, 0.14, 0.16, 0.18][Math.min(5, r)] ?? 0.1 },
  irelia: { slot: "W", labelKey: tk("Defiant Dance damage reduction"), physDr: () => 0.4, magicDr: () => 0.2 },
  kassadin: { slot: "P", labelKey: tk("Void Stone magic damage reduction"), magicDr: () => 0.1 },
  ksante: { slot: "W", labelKey: tk("Path Maker damage reduction"), dr: () => 0.3 },
  leona: { slot: "W", labelKey: tk("Eclipse flat damage reduction"), flatDr: (r) => [8, 8, 12, 16, 20, 24][Math.min(5, r)] ?? 8 },
  malphite: { slot: "P", labelKey: tk("Granite Shield (10% max HP)"), extraShield: (hp) => hp * 0.1 },
  masteryi: { slot: "W", labelKey: tk("Meditate damage reduction"), dr: (r) => [0.45, 0.45, 0.475, 0.5, 0.525, 0.55][Math.min(5, r)] ?? 0.45 },
  mordekaiser: { slot: "W", labelKey: tk("Indestructible shield (30% max HP)"), extraShield: (hp) => hp * 0.3 },
  rammus: {
    slot: "W",
    labelKey: tk("Defensive Ball Curl thorns reflect"),
    reflectPerHit: (_r, armor, mr) => 15 + 0.15 * armor + 0.15 * mr,
  },
  warwick: { slot: "E", labelKey: tk("Primal Howl damage reduction"), dr: (r) => [0.35, 0.35, 0.4, 0.45, 0.5, 0.55][Math.min(5, r)] ?? 0.35 },
  aatrox: { slot: "R", labelKey: tk("World Ender increased self-healing"), selfHealMult: (r) => 1 + ([0.25, 0.25, 0.35, 0.45][Math.min(3, r)] ?? 0.25) },
};

interface CoreSimInput {
  hp: number;
  armor: number;
  mr: number;
  physShield: number;
  magicOnlyShield: number;
  selfHealTotal: number;
  flatBlockTotal: number;
  steelcaps: boolean;
  randuins: boolean;
  frozenHeart: boolean;
  deathsDancePct: number;
  champDr: number;
  champPhysDr: number;
  champMagicDr: number;
  champFlatDr: number;
  reflectPerHitRaw: number;
  burnDpsRaw: number;
  profile: AttackerProfile;
  usePen: boolean;
  useShields: boolean;
  useAbility: boolean;
  useHealing: boolean;
}

function simulateCore(x: CoreSimInput) {
  const p = x.profile;
  const sumSplit = Math.max(1, p.physPct + p.magicPct + p.truePct);
  const fPhys = p.physPct / sumSplit;
  const fMagic = p.magicPct / sumSplit;
  const fTrue = p.truePct / sumSplit;
  const aaShare = Math.min(1, Math.max(0, p.aaSharePct / 100));

  const effArmor = x.usePen ? Math.max(0, x.armor * (1 - p.armorPenPct / 100) - p.lethality) : x.armor;
  const effMr = x.usePen ? Math.max(0, x.mr * (1 - p.magicPenPct / 100) - p.magicPenFlat) : x.mr;

  // Frozen Heart reduces attacker attack speed by 20% -> lowers incoming AA portion of DPS and hit rate.
  const asMult = x.frozenHeart ? 0.8 : 1;
  const effAs = Math.max(0.1, p.attackSpeed * asMult);
  const aaDpsFactor = (1 - aaShare) + aaShare * asMult;

  // Plated Steelcaps: -12% on basic attack physical damage.
  const steelcapsMult = x.steelcaps ? 1 - 0.12 * aaShare : 1;

  // Randuin's Omen: -30% critical strike damage (applies to crit fraction of basic attacks).
  let randuinMult = 1;
  if (x.randuins && p.critChance > 0 && aaShare > 0) {
    const c = Math.min(1, p.critChance / 100);
    const baseAa = (1 - c) + c * p.critDamage;
    const reducedAa = (1 - c) + c * (p.critDamage * 0.7);
    const aaRatio = baseAa > 0 ? reducedAa / baseAa : 1;
    randuinMult = (1 - aaShare) + aaShare * aaRatio;
  }

  const cDr = x.useAbility ? x.champDr : 0;
  const cPhysDr = x.useAbility ? x.champPhysDr : 0;
  const cMagicDr = x.useAbility ? x.champMagicDr : 0;
  const cFlatDr = x.useAbility ? x.champFlatDr : 0;

  const physTakenMult = mitigation(effArmor) * steelcapsMult * randuinMult * (1 - cDr) * (1 - cPhysDr);
  const magicTakenMult = mitigation(effMr) * (1 - cDr) * (1 - cMagicDr);
  const trueTakenMult = 1;

  const blendedTakenMult = Math.max(0.01, (fPhys * physTakenMult + fMagic * magicTakenMult + fTrue * trueTakenMult) * aaDpsFactor);
  const rawDps = Math.max(1, p.rawDps);
  const flatDrDps = cFlatDr * effAs * (fPhys + fMagic);
  const netIncomingDps = Math.max(1, rawDps * blendedTakenMult - flatDrDps);

  // Shields applicable to this incoming damage mix: magic-only shields only absorb up to magic share of EHP.
  const shieldsAll = x.useShields ? x.physShield : 0;
  const magicShieldRaw = x.useShields ? x.magicOnlyShield : 0;
  const effectiveMagicShield = fMagic > 0 ? Math.min(magicShieldRaw, (x.hp + shieldsAll) * (fMagic / Math.max(0.05, 1 - fMagic)) + magicShieldRaw * fMagic) : 0;
  const totalShieldPool = shieldsAll + effectiveMagicShield;

  const healPool = x.useHealing ? x.selfHealTotal : 0;
  // Death's Dance staggers 30% (10% ranged) of damage over 3s, giving extra burst window.
  const ddBuffer = x.deathsDancePct > 0 ? netIncomingDps * x.deathsDancePct * 1.2 : 0;

  const durabilityPool = x.hp + totalShieldPool + healPool + x.flatBlockTotal + ddBuffer;
  const survivalSec = durabilityPool / netIncomingDps;
  const effectiveHp = durabilityPool / blendedTakenMult;
  const hitsSurvived = effAs * Math.min(survivalSec, Math.max(1, p.fightDuration * 2));

  // Reflected + burn damage dealt back during actual survival time (capped at fightDuration for fight comparison, or full survival).
  const activeTime = Math.min(survivalSec, Math.max(1, p.fightDuration));
  const mrMult = mitigation(p.attackerMr);
  const perHitNet = x.reflectPerHitRaw * mrMult;
  const burnDpsNet = x.burnDpsRaw * mrMult;
  const hitsInWindow = effAs * activeTime;
  const totalReturnDmg = perHitNet * hitsInWindow + burnDpsNet * activeTime;

  return {
    effArmor,
    effMr,
    blendedTakenMult,
    mitigationPct: Math.max(0, Math.min(99.9, (1 - blendedTakenMult) * 100)),
    netIncomingDps,
    effectiveHp,
    survivalSec,
    hitsSurvived,
    hitsInWindow,
    effAs,
    perHitNet,
    burnDpsNet,
    totalReturnDmg,
    physEhp: (x.hp + shieldsAll + healPool) / Math.max(0.01, physTakenMult),
    magicEhp: (x.hp + shieldsAll + magicShieldRaw + healPool) / Math.max(0.01, magicTakenMult),
  };
}

export function computeDurability(
  bin: ChampionBin,
  alias: string,
  base: ScenarioResult,
  ranks: Record<"Q" | "W" | "E" | "R", number>,
  itemIds: string[],
  perks: number[],
  stacks: Record<string, number>,
  profile: AttackerProfile,
): DurabilityResult {
  const { stats, calc } = base;
  const level = stats.level;
  const ranged = bin.stats.range > 300;
  const bonusHp = Math.max(0, stats.hp - stats.baseHp);
  const bonusAd = Math.max(0, stats.ad - stats.baseAd);
  const bonusArmor = Math.max(0, stats.armor - stats.baseArmor);
  const bonusMr = Math.max(0, stats.mr - stats.baseMr);
  const layers: DefenseLayer[] = [];

  const spiritVisageId = findItemId(itemIds, "3065");
  const visageMult = spiritVisageId ? 1.25 : 1;
  const revitalizeMult = perks.includes(8453) ? 1.05 : 1; // +5% base HSP (plus +10% below 40% HP averaged to ~1.09)
  const lowHpRevitalize = perks.includes(8453) ? 1.08 : 1;
  const hspMult = (1 + stats.hsp / 100) * visageMult * lowHpRevitalize;
  const gwMult = profile.grievousWounds ? 0.6 : 1;

  if (spiritVisageId) {
    layers.push({
      id: "item:visage",
      source: "item",
      ref: spiritVisageId,
      nameKey: tk("Spirit Visage"),
      category: "heal",
      summaryKey: tk("+25% healing and shielding received"),
      value: 25,
      unit: "pct",
    });
  }

  // Force of Nature (4401): +70 MR at max stacks in sustained magic combat.
  const fonId = findItemId(itemIds, "4401");
  const extraMr = fonId && profile.magicPct >= 15 ? 70 : 0;
  if (fonId) {
    layers.push({
      id: "item:fon",
      source: "item",
      ref: fonId,
      nameKey: tk("Force of Nature"),
      category: "mitigation",
      summaryKey: tk("+70 Magic Resist at full Steadfast stacks"),
      value: 70,
      unit: "flat",
    });
  }

  const totalArmor = stats.armor;
  const totalMr = stats.mr + extraMr;

  // Defensive item mitigations.
  const steelcapsId = findItemId(itemIds, "3047");
  if (steelcapsId) {
    layers.push({
      id: "item:steelcaps",
      source: "item",
      ref: steelcapsId,
      nameKey: tk("Plated Steelcaps"),
      category: "mitigation",
      summaryKey: tk("-12% damage from basic attacks"),
      value: 12,
      unit: "pct",
    });
  }

  const randuinsId = findItemId(itemIds, "3143");
  if (randuinsId) {
    layers.push({
      id: "item:randuins",
      source: "item",
      ref: randuinsId,
      nameKey: tk("Randuin's Omen"),
      category: "mitigation",
      summaryKey: tk("-30% damage from critical strikes"),
      value: 30,
      unit: "pct",
    });
  }

  const frozenHeartId = findItemId(itemIds, "3110");
  if (frozenHeartId) {
    layers.push({
      id: "item:frozenheart",
      source: "item",
      ref: frozenHeartId,
      nameKey: tk("Frozen Heart"),
      category: "mitigation",
      summaryKey: tk("-20% nearby enemy attack speed"),
      value: 20,
      unit: "pct",
    });
  }

  const deathsDanceId = findItemId(itemIds, "6333");
  const deathsDancePct = deathsDanceId ? (ranged ? 0.1 : 0.3) : 0;
  if (deathsDanceId) {
    layers.push({
      id: "item:dd",
      source: "item",
      ref: deathsDanceId,
      nameKey: tk("Death's Dance"),
      category: "mitigation",
      summaryKey: tk("Staggers {pct}% damage taken over 3 s"),
      summaryParams: { pct: Math.round(deathsDancePct * 100) },
      value: Math.round(deathsDancePct * 100),
      unit: "pct",
    });
  }

  // Item shields (note: Lifeline items don't stack — take the highest Lifeline shield).
  let physShield = 0;
  let magicOnlyShield = 0;
  let bestLifelineAll = 0;

  const steraksId = findItemId(itemIds, "3053");
  if (steraksId && bonusHp > 0) {
    const val = bonusHp * 0.6 * hspMult;
    bestLifelineAll = Math.max(bestLifelineAll, val);
    layers.push({
      id: "item:steraks",
      source: "item",
      ref: steraksId,
      nameKey: tk("Sterak's Gage"),
      category: "shield",
      summaryKey: tk("Lifeline shield (60% bonus HP)"),
      value: val,
      unit: "shield",
    });
  }

  const shieldbowId = findItemId(itemIds, "6673");
  if (shieldbowId) {
    const raw = (400 + (300 * (level - 1)) / 17) * (ranged ? 0.8 : 1);
    const val = raw * hspMult;
    bestLifelineAll = Math.max(bestLifelineAll, val);
    layers.push({
      id: "item:shieldbow",
      source: "item",
      ref: shieldbowId,
      nameKey: tk("Immortal Shieldbow"),
      category: "shield",
      summaryKey: tk("Lifeline shield at low health"),
      value: val,
      unit: "shield",
    });
  }

  const seraphsId = findItemId(itemIds, "3040");
  if (seraphsId) {
    const val = (200 + stats.mana * 0.2) * hspMult;
    bestLifelineAll = Math.max(bestLifelineAll, val);
    layers.push({
      id: "item:seraphs",
      source: "item",
      ref: seraphsId,
      nameKey: tk("Seraph's Embrace"),
      category: "shield",
      summaryKey: tk("Lifeline shield (200 + 20% Mana)"),
      value: val,
      unit: "shield",
    });
  }
  physShield += bestLifelineAll;

  const mawId = findItemId(itemIds, "3156");
  if (mawId) {
    const raw = (ranged ? 150 + bonusAd * 1.6875 : 200 + bonusAd * 2.25) * hspMult;
    magicOnlyShield += raw;
    layers.push({
      id: "item:maw",
      source: "item",
      ref: mawId,
      nameKey: tk("Maw of Malmortius"),
      category: "shield",
      summaryKey: tk("Lifeline magic-damage shield"),
      value: raw,
      unit: "magicShield",
    });
  }

  const kaenicId = findItemId(itemIds, "2504");
  if (kaenicId) {
    const val = stats.hp * 0.15 * hspMult;
    magicOnlyShield += val;
    layers.push({
      id: "item:kaenic",
      source: "item",
      ref: kaenicId,
      nameKey: tk("Kaenic Rookern"),
      category: "shield",
      summaryKey: tk("15% max HP magic shield"),
      value: val,
      unit: "magicShield",
    });
  }

  const fimbulId = findItemId(itemIds, "3121");
  if (fimbulId) {
    const raw = (100 + (80 * (level - 1)) / 17 + stats.mana * 0.045) * hspMult;
    physShield += raw;
    layers.push({
      id: "item:fimbul",
      source: "item",
      ref: fimbulId,
      nameKey: tk("Fimbulwinter"),
      category: "shield",
      summaryKey: tk("Shield on immobilize / slow"),
      value: raw,
      unit: "shield",
    });
  }

  const locketId = findItemId(itemIds, "3190");
  if (locketId) {
    const val = (200 + (160 * (level - 1)) / 17) * hspMult;
    physShield += val;
    layers.push({
      id: "item:locket",
      source: "item",
      ref: locketId,
      nameKey: tk("Locket of the Iron Solari"),
      category: "shield",
      summaryKey: tk("Active shield"),
      value: val,
      unit: "shield",
    });
  }

  // Defensive runes (Bone Plating, Second Wind).
  let flatBlockTotal = 0;
  if (perks.includes(8473)) {
    const perHit = 30 + (30 * (level - 1)) / 17;
    flatBlockTotal += perHit * 3;
    layers.push({
      id: "rune:8473",
      source: "rune",
      ref: "8473",
      nameKey: tk("Bone Plating"),
      category: "mitigation",
      summaryKey: tk("Blocks {n} damage across 3 hits"),
      summaryParams: { n: Math.round(perHit * 3) },
      value: perHit * 3,
      unit: "flat",
    });
  }

  let sustainedSelfHeal = 0;
  if (perks.includes(8444)) {
    // Second Wind: ~3 + 4% missing HP (estimated at 45% avg missing HP) over 10s.
    const sw = (3 + stats.hp * 0.45 * 0.04) * Math.min(1, profile.fightDuration / 10) * visageMult * revitalizeMult * gwMult;
    sustainedSelfHeal += sw;
    layers.push({
      id: "rune:8444",
      source: "rune",
      ref: "8444",
      nameKey: tk("Second Wind"),
      category: "heal",
      summaryKey: tk("Regenerates health after taking damage"),
      value: sw,
      unit: "heal",
    });
  }

  // Champion built-in shields & self-heals from bin + defensive ability rules.
  const champRule = CHAMP_DEFENSE[alias.toLowerCase()] ?? null;
  const ruleRank = champRule ? (champRule.slot === "P" ? 1 : ranks[champRule.slot] ?? 0) : 0;
  const ruleActive = !!champRule && (champRule.slot === "P" || ruleRank > 0);
  const champSelfHealMult = ruleActive && champRule?.selfHealMult ? champRule.selfHealMult(ruleRank) : 1;

  let binShieldTotal = 0;
  let binHealTotal = 0;
  for (const ab of bin.abilities) {
    const slot = ab.slot as Slot;
    const rank = slot === "P" ? 1 : ranks[slot] ?? 0;
    if (slot !== "P" && rank <= 0) continue;
    const cd = slot === "P" ? null : cooldownAt(bin, slot, rank, stats.ah + (base.slotAh?.[slot] ?? 0));
    const castsInFight = cd && cd > 0 ? Math.max(1, Math.floor(profile.fightDuration / cd) + 1) : 1;

    let bestShield = 0;
    let bestHeal = 0;
    for (const sp of ab.spells) {
      for (const name of shieldCalcs(sp)) {
        const ev = evaluate(name, { spell: sp, rank, stats: calc, stacks });
        if (Number.isFinite(ev.value) && ev.value > bestShield) bestShield = ev.value;
      }
      for (const name of healCalcs(sp)) {
        const ev = evaluate(name, { spell: sp, rank, stats: calc, stacks });
        if (Number.isFinite(ev.value) && ev.value > bestHeal) bestHeal = ev.value;
      }
    }
    if (bestShield > 0) {
      const val = bestShield * hspMult * Math.min(2, castsInFight);
      binShieldTotal += val;
      layers.push({
        id: `champ:shield:${slot}`,
        source: "champion",
        ref: slot,
        nameKey: tk("{slot} shield"),
        category: "shield",
        summaryKey: tk("Ability shield ({casts}× in fight)"),
        summaryParams: { slot, casts: Math.min(2, castsInFight) },
        value: val,
        unit: "shield",
      });
    }
    if (bestHeal > 0) {
      const val = bestHeal * hspMult * champSelfHealMult * gwMult * Math.min(3, castsInFight);
      binHealTotal += val;
      layers.push({
        id: `champ:heal:${slot}`,
        source: "champion",
        ref: slot,
        nameKey: tk("{slot} healing"),
        category: "heal",
        summaryKey: tk("Self-healing ({casts}× in fight)"),
        summaryParams: { slot, casts: Math.min(3, castsInFight) },
        value: val,
        unit: "heal",
      });
    }
  }
  if (ruleActive && champRule?.extraShield && binShieldTotal === 0) {
    const extra = champRule.extraShield(stats.hp, ruleRank) * hspMult;
    binShieldTotal += extra;
    layers.push({
      id: `champ:ruleShield:${champRule.slot}`,
      source: "champion",
      ref: champRule.slot,
      nameKey: champRule.labelKey,
      category: "shield",
      summaryKey: champRule.labelKey,
      value: extra,
      unit: "shield",
    });
  }
  physShield += binShieldTotal;
  sustainedSelfHeal += binHealTotal;

  // Reflection & Immolate / Aura return damage (Thornmail, Bramble Vest, Rammus W, Sunfire, Hollow Radiance).
  const reflectionSources: ReflectionBreakdown["sources"] = [];
  let reflectPerHitRaw = 0;
  let burnDpsRaw = 0;

  const thornmailId = findItemId(itemIds, "3075");
  const brambleId = !thornmailId ? findItemId(itemIds, "3076") : null;
  if (thornmailId) {
    const perHit = 20 + 0.15 * bonusArmor;
    reflectPerHitRaw += perHit;
    reflectionSources.push({ id: "thornmail", source: "item", ref: thornmailId, labelKey: tk("Thornmail (Thorns)"), perHitRaw: perHit, dpsRaw: 0 });
    layers.push({
      id: "item:thornmail",
      source: "item",
      ref: thornmailId,
      nameKey: tk("Thornmail"),
      category: "reflect",
      summaryKey: tk("Reflects {n} magic damage per hit + 40% Grievous Wounds"),
      summaryParams: { n: Math.round(perHit) },
      value: perHit,
      unit: "dmg",
    });
  } else if (brambleId) {
    const perHit = 10;
    reflectPerHitRaw += perHit;
    reflectionSources.push({ id: "bramble", source: "item", ref: brambleId, labelKey: tk("Bramble Vest (Thorns)"), perHitRaw: perHit, dpsRaw: 0 });
    layers.push({
      id: "item:bramble",
      source: "item",
      ref: brambleId,
      nameKey: tk("Bramble Vest"),
      category: "reflect",
      summaryKey: tk("Reflects {n} magic damage per hit + 40% Grievous Wounds"),
      summaryParams: { n: perHit },
      value: perHit,
      unit: "dmg",
    });
  }

  const sunfireId = findItemId(itemIds, "3068");
  const hollowId = findItemId(itemIds, "6664");
  const bamiId = !sunfireId && !hollowId ? findItemId(itemIds, "6660") : null;
  if (sunfireId) {
    const dps = 20 + 0.0175 * bonusHp;
    burnDpsRaw += dps;
    reflectionSources.push({ id: "sunfire", source: "item", ref: sunfireId, labelKey: tk("Sunfire Aegis (Immolate)"), perHitRaw: 0, dpsRaw: dps });
    layers.push({
      id: "item:sunfire",
      source: "item",
      ref: sunfireId,
      nameKey: tk("Sunfire Aegis"),
      category: "reflect",
      summaryKey: tk("Deals {n} magic damage/s to nearby enemies"),
      summaryParams: { n: Math.round(dps) },
      value: dps,
      unit: "dmg",
    });
  } else if (hollowId) {
    const dps = 15 + 0.015 * bonusHp;
    burnDpsRaw += dps;
    reflectionSources.push({ id: "hollow", source: "item", ref: hollowId, labelKey: tk("Hollow Radiance (Immolate)"), perHitRaw: 0, dpsRaw: dps });
    layers.push({
      id: "item:hollow",
      source: "item",
      ref: hollowId,
      nameKey: tk("Hollow Radiance"),
      category: "reflect",
      summaryKey: tk("Deals {n} magic damage/s to nearby enemies"),
      summaryParams: { n: Math.round(dps) },
      value: dps,
      unit: "dmg",
    });
  } else if (bamiId) {
    const dps = 15;
    burnDpsRaw += dps;
    reflectionSources.push({ id: "bami", source: "item", ref: bamiId, labelKey: tk("Bami's Cinder (Immolate)"), perHitRaw: 0, dpsRaw: dps });
  }

  let champDr = 0;
  let champPhysDr = 0;
  let champMagicDr = 0;
  let champFlatDr = 0;
  let champDefenseNote: DurabilityResult["champDefenseNote"] = null;
  if (ruleActive && champRule) {
    champDr = champRule.dr?.(ruleRank) ?? 0;
    champPhysDr = champRule.physDr?.(ruleRank) ?? 0;
    champMagicDr = champRule.magicDr?.(ruleRank) ?? 0;
    champFlatDr = champRule.flatDr?.(ruleRank, bonusArmor, bonusMr, stats.ap) ?? 0;
    if (champRule.reflectPerHit && profile.defensiveAbilityActive) {
      const rDmg = champRule.reflectPerHit(ruleRank, totalArmor, totalMr);
      reflectPerHitRaw += rDmg;
      reflectionSources.push({ id: "champ:reflect", source: "champion", ref: champRule.slot, labelKey: champRule.labelKey, perHitRaw: rDmg, dpsRaw: 0 });
      layers.push({
        id: "champ:reflect",
        source: "champion",
        ref: champRule.slot,
        nameKey: champRule.labelKey,
        category: "reflect",
        summaryKey: tk("Reflects {n} magic damage per hit"),
        summaryParams: { n: Math.round(rDmg) },
        value: rDmg,
        unit: "dmg",
      });
    }
    if (champDr > 0 || champPhysDr > 0 || champMagicDr > 0 || champFlatDr > 0) {
      const drPct = Math.round(Math.max(champDr, champPhysDr, champMagicDr) * 100);
      champDefenseNote = {
        slot: champRule.slot,
        labelKey: champRule.labelKey,
        drPct,
        flatDr: Math.round(champFlatDr),
        magicOnly: champMagicDr > 0 && champDr === 0 && champPhysDr === 0,
        physOnly: champPhysDr > 0 && champDr === 0 && champMagicDr === 0,
      };
      layers.push({
        id: "champ:dr",
        source: "champion",
        ref: champRule.slot,
        nameKey: champRule.labelKey,
        category: "mitigation",
        summaryKey: champFlatDr > 0 ? tk("Reduces each hit by {n} flat damage") : tk("-{pct}% incoming damage while active"),
        summaryParams: champFlatDr > 0 ? { n: Math.round(champFlatDr) } : { pct: drPct },
        value: champFlatDr > 0 ? Math.round(champFlatDr) : drPct,
        unit: champFlatDr > 0 ? "flat" : "pct",
      });
    }
  }

  const baseCore: CoreSimInput = {
    hp: stats.hp,
    armor: totalArmor,
    mr: totalMr,
    physShield,
    magicOnlyShield,
    selfHealTotal: sustainedSelfHeal,
    flatBlockTotal,
    steelcaps: !!steelcapsId,
    randuins: !!randuinsId,
    frozenHeart: !!frozenHeartId,
    deathsDancePct,
    champDr,
    champPhysDr,
    champMagicDr,
    champFlatDr,
    reflectPerHitRaw,
    burnDpsRaw,
    profile,
    usePen: true,
    useShields: true,
    useAbility: profile.defensiveAbilityActive,
    useHealing: true,
  };

  const main = simulateCore(baseCore);

  // Build 2^k combinations across meaningful active axes (only vary axes that actually apply to this build/matchup!).
  const hasShieldAxis = physShield + magicOnlyShield > 0;
  const hasAbilityAxis = !!champDefenseNote;
  const hasHealAxis = sustainedSelfHeal > 0;
  const hasPenAxis = profile.armorPenPct > 0 || profile.lethality > 0 || profile.magicPenPct > 0 || profile.magicPenFlat > 0;

  const shieldVals = hasShieldAxis ? [true, false] : [false];
  const abilityVals = hasAbilityAxis ? [true, false] : [false];
  const healVals = hasHealAxis ? [true, false] : [false];
  const penVals = hasPenAxis ? [false, true] : [true];

  const combinations: CombinationRow[] = [];
  for (const shieldsOn of shieldVals) {
    for (const abilityOn of abilityVals) {
      for (const healingOn of healVals) {
        for (const penOn of penVals) {
          const sim = simulateCore({
            ...baseCore,
            useShields: shieldsOn,
            useAbility: abilityOn,
            useHealing: healingOn,
            usePen: penOn,
          });
          const isCurrent =
            shieldsOn === hasShieldAxis &&
            abilityOn === (hasAbilityAxis && profile.defensiveAbilityActive) &&
            healingOn === hasHealAxis &&
            penOn === true;
          combinations.push({
            id: `${Number(shieldsOn)}${Number(abilityOn)}${Number(healingOn)}${Number(penOn)}`,
            shieldsOn,
            abilityOn,
            healingOn,
            penOn,
            effectiveHp: sim.effectiveHp,
            survivalSec: sim.survivalSec,
            hitsSurvived: sim.hitsSurvived,
            totalReturnDmg: sim.totalReturnDmg,
            isCurrent,
          });
        }
      }
    }
  }
  combinations.sort((a, b) => b.survivalSec - a.survivalSec);

  // Compare this exact build across all 5 attacker archetypes.
  const archetypes: ArchetypeComparison[] = (Object.keys(ATTACKER_PRESETS) as AttackerPresetId[]).map((preset) => {
    const p: AttackerProfile = {
      ...profile,
      preset,
      ...ATTACKER_PRESETS[preset].profile,
    };
    const sim = simulateCore({ ...baseCore, profile: p });
    return {
      preset,
      labelKey: ATTACKER_PRESETS[preset].label,
      mitigationPct: sim.mitigationPct,
      effectiveHp: sim.effectiveHp,
      survivalSec: sim.survivalSec,
      hitsSurvived: sim.hitsSurvived,
      totalReturnDmg: sim.totalReturnDmg,
    };
  });

  return {
    effArmor: main.effArmor,
    effMr: main.effMr,
    blendedTakenMult: main.blendedTakenMult,
    mitigationPct: main.mitigationPct,
    totalShields: physShield,
    magicOnlyShields: magicOnlyShield,
    sustainedSelfHeal,
    totalEffectiveHp: main.effectiveHp,
    physEhp: main.physEhp,
    magicEhp: main.magicEhp,
    netIncomingDps: main.netIncomingDps,
    survivalSec: main.survivalSec,
    deathsDanceStaggerPct: Math.round(deathsDancePct * 100),
    champDefenseNote,
    layers,
    reflection: {
      perHitRaw: reflectPerHitRaw,
      perHitNet: main.perHitNet,
      burnDpsRaw,
      burnDpsNet: main.burnDpsNet,
      totalReturnNet: main.totalReturnDmg,
      effectiveAttacksPerSec: main.effAs,
      hitsTaken: main.hitsInWindow,
      sources: reflectionSources,
    },
    combinations,
    archetypes,
  };
}
