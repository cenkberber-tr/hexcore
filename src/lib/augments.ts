// Augments for the Scenario builder (ARAM: Mayhem and Arena).
// - Names, icons and rarity come from CommunityDragon's client augment list
//   (cherry-augments.json).
// - Localized descriptions come from Riot's stringtable (lol.stringtable.json,
//   cached in TooltipPack) and CommunityDragon's localized Arena export.
// - ARAM: Mayhem active pool (current patch, excluding retired augments),
//   live Mayhem numeric stat values and champion synergy combos come from
//   arammayhem.com (CC BY 4.0) via Rust's allowlisted fetch_static_json.
import { invoke } from "@tauri-apps/api/core";
import { evaluate, type BinSpell, type Calc, type CalcStats } from "./championBin";
import type { StatKey } from "./items";
import { isTauri } from "./lcu";

export type AugmentMode = "mayhem" | "arena";
export type Rarity = "silver" | "gold" | "prismatic";
export type AbilitySlot = "Q" | "W" | "E" | "R";

export interface AugmentStat {
  stat: StatKey | "adaptive";
  value: number;
  /** A % multiplier of the stat (e.g. +15% AP, +20% AD, +25% bonus Armor/MR, +35% bonus HP, +20% total AS). */
  amp?: boolean;
  /** When `amp` is true, applies to bonus stat rather than total stat (e.g. Fortified, Mystic Guard, Goliath). */
  bonusOnly?: boolean;
}

export interface Augment {
  id: number;
  /** Game name without the "ARAM_" / "Kiwi_" prefix. */
  key: string;
  /** Canonical arammayhem.com augment id (e.g. "jeweled_gauntlet", "adapt", "fortified"). */
  amId?: string;
  mode: AugmentMode;
  name: string;
  icon: string;
  rarity: Rarity;
  maxLevel: number;
  /** Stat gains at `level` (for Arena: augment level 1..maxLevel; for Mayhem: champion level 1..18 via `stats.level`). */
  stats: (level: number, stats?: CalcStats) => AugmentStat[];
  /**
   * Localized in-game description with numeric placeholders & keywords resolved.
   * Pass `boundSpell` (e.g. "Galeyan (Q)") for ability-bound augments to replace {{SpellName}}.
   */
  desc: (level: number, stats?: CalcStats, strings?: Record<string, string>, boundSpell?: string) => string;
  /** True when Mayhem stats fell back to the Arena counterpart instead of live arammayhem.com data. */
  borrowed: boolean;
  /** True when live arammayhem.com data provided this Mayhem augment's stats/description. */
  fromAramMayhem?: boolean;
  /** True when scenario.ts applies a dynamic conversion/scaling/range/haste mechanic for this augment. */
  hasDynamicEffect?: boolean;
  /** True when this augment is restricted to ranged champions (e.g. Draw Your Sword). */
  rangedOnly?: boolean;
  /** True when this augment binds to a single chosen ability (Q, W, E, or R — e.g. Stay Resolute / Azmini Kaybetme). */
  abilityBound?: boolean;
  /** Champion IDs ("Brand", "Hecarim"...) with curated synergy combos from arammayhem.com. */
  synergyChamps?: string[];
  /** Live pick rate (%) from arammayhem.com, when available. */
  pickRate?: number;
}

export interface ClientAugment {
  id: number;
  augmentNameId: string;
  nameTRA: string;
  descTRA?: string;
  augmentDescTRA?: string;
  augmentSmallIconPath: string;
  rarity: string;
}

/**
 * The name to show for a client augment. Riot leaves a few without a usable name: the Pentakill
 * event augments are named after the band's songs ("HEAVY", "POWER"…) with the ability they
 * empower kept apart, and their generic one is blank.
 */
export function augmentLabel(a: ClientAugment | undefined, id: number, genericEmpower: string): string {
  if (!a) return `#${id}`;
  const penta = /^GoH_PentakillAug_(Q|W|E|R|Generic)$/i.exec(a.augmentNameId);
  if (penta) {
    const slot = penta[1]!.toUpperCase();
    return slot === "GENERIC" || !a.nameTRA.trim() ? `Pentakill · ${genericEmpower}` : `Pentakill · ${a.nameTRA.trim()} (${slot})`;
  }
  const name = a.nameTRA.trim();
  if (name && name !== "???") return name;
  return a.augmentNameId.replace(/^(?:ARAM|Kiwi|GoH|Quest)_/i, "").replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
}

export interface ArenaAugment {
  id: number;
  apiName: string;
  name?: string;
  iconSmall?: string;
  rarity?: number;
  desc: string;
  dataValues: Record<string, number | number[]>;
  calculations: Record<string, Calc>;
}

/** Shape of https://arammayhem.com/data/v1/latest/augments.json */
export interface AramMayhemDataset {
  meta?: { patch?: string; statsDate?: string };
  rows: {
    augmentId: string;
    slug?: string;
    name: { en: string; [locale: string]: string | undefined };
    rarity: string;
    retiredPatch?: string | null;
    pickRate?: number;
    pickRateRank?: number;
  }[];
}

/** Shape of https://arammayhem.com/search-index/en.json */
export interface AramMayhemSearchIndex {
  patch?: string;
  augments: {
    id: string;
    name: { en: string; [locale: string]: string | undefined };
    rarity?: string;
    description?: { en?: string };
    icon?: string;
  }[];
  combos?: {
    championId: string;
    augmentIds: string[];
    tier?: string;
  }[];
}

/** Canonical augment IDs whose conversions/scalings/range/haste are calculated in scenario.ts. */
export const DYNAMIC_AUGMENT_IDS = new Set<string>([
  "adapt",
  "escapade",
  "eureka",
  "purist___caster",
  "jeweled_gauntlet",
  "zealot",
  "protein_shake",
  "mind_to_matter",
  "with_haste",
  "tap_dancer",
  "draw_your_sword",
  "back_to_basics",
  "celestial_body",
  "glass_cannon",
  "overflow",
  "scoped_weapons",
  "scopier_weapons",
  "scopiest_weapons",
  "bread_and_butter",
  "bread_and_jam",
  "bread_and_cheese",
  "ultimate_recursion",
  "ultimate_awakening",
]);

/** Known ability-bound ARAM: Mayhem augments (bind to one chosen ability: Q, W, E, or R). */
const ABILITY_BOUND_IDS = new Set<string>([
  "stay_resolute",
  "adaptive_ward",
  "overloaded",
  "split_shot",
  "multishot",
  "pursuit_of_haste",
  "lil_extra_help",
  "flow_of_spirit",
  "mercys_strike",
  "its_go_time",
  "double_defense",
  "one_hit_wonder",
  "rise",
  "quickstep",
]);

/**
 * Clean Turkish fallback descriptions for the few brand-new ARAM: Mayhem augments
 * whose stringtable keys are still hashed in CommunityDragon's lol.stringtable.json.
 */
const TR_AUGMENT_DESC_FALLBACK: Record<string, string> = {
  fortified: "20 Zırh kazanırsın, ardından ilave zırhın %25 artar.",
  mystic_guard: "20 Büyü Direnci kazanırsın, ardından ilave büyü direncin %25 artar.",
  steadfaster_presence: "İlave Zırh, Büyü Direnci ve Sıvışma kazanırsın. Canın %40'ın altına düştüğünde bu ilave artar.",
  multishot: "HEDEF: {{SpellName}} ile rakip şampiyonlara isabet ettir. ÖDÜL: {{SpellName}} ek atışlar fırlatır.",
  double_defense: "{{SpellName}} tarafından sağlanan kalkanlar daha güçlüdür ve hedefin eksik canına göre artar.",
  slime_time: "Birkaç saniyede bir etrafına otomatik olarak büyü hasarı veren bir balçık patlaması yayarsın. Bir şampiyona isabet ederse üstünden geçildiğinde seni iyileştiren bir küre bırakır.",
  bouncing_bees: "Bir yetenek kullandıktan sonra bir sonraki saldırın yakındaki rakiplere (öncelikle rakip şampiyonlara) seker. Hedefi tamamlayarak ek sekme ve Saldırı Gücü kazanırsın.",
  pursuit_of_power: "HEDEF: {{SpellName}} ile rakip şampiyonlara isabet ettir. ÖDÜL: {{SpellName}} yeteneğinin hasarı kalıcı olarak artar.",
  siphon: "{{SpellName}} ile rakip şampiyonlara hasar vermek seni iyileştirir.",
};

/** Map CDragon `key` (without ARAM_/Kiwi_ prefix) to canonical dynamic ID for Arena/fallback mode. */
const KEY_TO_AM_ID: Record<string, string> = {
  adapt: "adapt",
  escapade: "escapade",
  eureka: "eureka",
  jeweledgauntlet: "jeweled_gauntlet",
  mindtomatter: "mind_to_matter",
  withhaste: "with_haste",
  tapdancer: "tap_dancer",
  drawyoursword: "draw_your_sword",
  backtobasics: "back_to_basics",
  celestialbody: "celestial_body",
  scopedweapons: "scoped_weapons",
  scopierweapons: "scopier_weapons",
  scopiestweapons: "scopiest_weapons",
  breadandbutter: "bread_and_butter",
  breadandjam: "bread_and_jam",
  breadandcheese: "bread_and_cheese",
  ultimaterevolution: "ultimate_awakening",
  proteinshake: "protein_shake",
  overflow: "overflow",
};

/** Stat names in descriptions, longest first. */
const STAT_WORDS: [string, StatKey | "adaptive", StatKey?][] = [
  ["heal and shield power", "hsp"],
  ["healing and shielding", "hsp"],
  ["critical strike chance", "crit"],
  ["critical strike damage", "critDmg"],
  ["crit damage", "critDmg"],
  ["magic penetration", "magicPenFlat", "magicPen"],
  ["armor penetration", "armorPen"],
  ["movement speed", "ms", "msPct"],
  ["move speed", "ms", "msPct"],
  ["adaptive force", "adaptive"],
  ["attack damage", "ad"],
  ["ability power", "ap"],
  ["ability haste", "ah"],
  ["attack speed", "as"],
  ["magic resistance", "mr"],
  ["magic resist", "mr"],
  ["crit chance", "crit"],
  ["life steal", "lifesteal"],
  ["lifesteal", "lifesteal"],
  ["lethality", "lethality"],
  ["omnivamp", "omnivamp"],
  ["tenacity", "tenacity"],
  ["health", "hp"],
  ["armor", "armor"],
  ["mana", "mana"],
];

const CONDITIONAL = /^\s*(on|when|per|for|every|while|after|against|until|if|to|towards|based|during|upon)\b/i;
/** Stats the game shows as a percentage (the value is kept ×100, like items). */
const PERCENT = new Set<string>(["as", "crit", "critDmg", "msPct", "magicPen", "armorPen", "lifesteal", "omnivamp", "tenacity", "hsp"]);

const ZERO: CalcStats = { level: 1, ap: 0, ad: 0, baseAd: 0, armor: 0, baseArmor: 0, mr: 0, baseMr: 0, hp: 0, baseHp: 0, mana: 0, baseMana: 0, attackSpeed: 0, bonusAttackSpeed: 0, moveSpeed: 0, critChance: 0, critDamage: 1.75, lethality: 0, range: 0 };

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const lerp = (a: number, b: number, level: number) => a + ((b - a) * (Math.min(18, Math.max(1, level)) - 1)) / 17;

function lookupCI<T>(record: Record<string, T> | undefined, key: string): { actualKey: string; val: T } | null {
  if (!record) return null;
  if (key in record) return { actualKey: key, val: record[key]! };
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === lower) return { actualKey: k, val: v };
  }
  return null;
}

function normalizeDataValues(dv: Record<string, number | number[]> | undefined): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(dv ?? {})) {
    out[k] = Array.isArray(v) ? v : typeof v === "number" ? [v, v] : [];
  }
  return out;
}

function resolveAugmentValue(a: ArenaAugment, name: string, level: number, stats: CalcStats): { value: number; percentCalc: boolean } | null {
  const dvHit = lookupCI(a.dataValues, name);
  if (dvHit) {
    const raw = dvHit.val;
    if (typeof raw === "number" && Number.isFinite(raw)) return { value: raw, percentCalc: false };
    if (Array.isArray(raw) && raw.length) {
      const v = raw[Math.min(level, raw.length - 1)] ?? raw[0];
      if (v !== undefined && Number.isFinite(v)) return { value: v, percentCalc: false };
    }
  }
  const calcHit = lookupCI(a.calculations, name);
  if (calcHit) {
    const spell: BinSpell = { path: "", dataValues: normalizeDataValues(a.dataValues), effects: [], calcs: a.calculations, cooldown: [], cost: [] };
    const r = evaluate(calcHit.actualKey, { spell, rank: level, stats, stacks: {} });
    if (!r.partial && Number.isFinite(r.value)) return { value: r.value, percentCalc: !!calcHit.val.mDisplayAsPercent };
  }
  return null;
}

function fmtNum(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** Fallback keyword expansions when Riot's stringtable hasn't loaded yet. */
const KEYWORD_FALLBACK: Record<string, string> = {
  item_keyword_onhit: "İsabet",
  item_keyword_omnivamp: "Mutlak Sömürü",
  item_keyword_grievouswounds: "Ağır Yara",
  item_keyword_lifesteal: "Can Çalma",
  item_keyword_energized: "Enerji Dolu",
  item_keyword_spellblade: "Büyülükılıç",
  item_keyword_lifeline: "Can Simidi",
  item_keyword_immolate: "Alev",
  item_keyword_burn: "Yakma",
  item_keyword_true_damage: "Gerçek Hasar",
  item_keyword_criticalstrike: "Kritik Vuruş",
  item_keyword_abilityhaste: "Yetenek Hızı",
};

function expandMacros(template: string, strings: Record<string, string> | undefined, boundSpell: string | undefined, isTr: boolean, depth = 0): string {
  if (depth > 3) return template;
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, rawKey: string) => {
    const lower = rawKey.trim().toLowerCase();
    if (lower === "spellname") {
      return boundSpell || (isTr ? "Seçtiğin yetenek" : "Chosen ability");
    }
    const fromTable = strings?.[lower];
    if (fromTable) {
      return expandMacros(fromTable, strings, boundSpell, isTr, depth + 1);
    }
    if (KEYWORD_FALLBACK[lower]) return KEYWORD_FALLBACK[lower]!;
    // Strip unresolved internal tooltip includes cleanly (e.g. {{Kiwi_PressureCooker_Tooltip@f4@}})
    if (/^(?:kiwi|cherry|augment|quest)_/i.test(lower) || lower.includes("@")) return "";
    return rawKey
      .replace(/^(?:Item_)?Keyword_/i, "")
      .replace(/_/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .trim();
  });
}

/** Strip arammayhem.com BBCode + HTML tags into clean readable text. */
export function cleanAramMayhemDesc(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/\[br\/\]/gi, " ")
    .replace(/\[stat:[^\]]+\]/gi, "")
    .replace(/\[\/stat\]/gi, "")
    .replace(/\[\/?b\]/gi, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\bthe required number of\b/gi, "X")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Try to fill a Riot template @Token@ from live ARAM: Mayhem stats/text so
 * Riot's official Turkish tooltip displays real Mayhem numbers instead of
 * stale Arena numbers or blanks.
 */
function resolveMayhemToken(
  token: string,
  multStr: string | undefined,
  amStats: AugmentStat[],
  amId: string | undefined,
  rawAmDesc: string,
  isTr: boolean,
): string | null {
  const lower = token.toLowerCase();
  const hasMult = !!multStr;
  const mult = multStr ? Number(multStr) : 1;

  // Special known Mayhem-specific tokens
  if (amId === "eureka" && /aptohaste/i.test(lower)) return fmtNum(0.3 * mult);
  if (amId === "glass_cannon") {
    if (/hpreduction|healthreduction/i.test(lower)) return fmtNum(0.3 * mult);
    if (/truedamage/i.test(lower)) return isTr ? "%25 / %15" : "25% / 15%";
  }
  if (amId === "dashing" && /haste/i.test(lower)) return "175";
  if (amId === "biggest_snowball_ever" && /haste/i.test(lower)) return "100";
  if (amId === "pinball" && /haste/i.test(lower)) return "50";
  if (amId === "holy_snowball" && /haste/i.test(lower)) return "100";
  if (amId === "snowday" && /haste/i.test(lower)) return "100";
  if (amId === "ultimate_recursion" && /haste/i.test(lower)) return "50";
  if (amId === "ultimate_awakening" && /ultimate.*haste|ulthaste/i.test(lower)) return "30";
  if ((amId === "bread_and_butter" || amId === "bread_and_jam" || amId === "bread_and_cheese") && /haste/i.test(lower)) return "100";
  if (amId === "scoped_weapons" && /range/i.test(lower)) return "75 / 50";
  if (amId === "scopier_weapons" && /range/i.test(lower)) return "200 / 100";
  if (amId === "scopiest_weapons" && /range/i.test(lower)) return "250 / 150";
  if (amId === "mind_to_matter" && /mana|health|ratio|percent/i.test(lower)) return fmtNum(0.5 * mult);
  if (amId === "with_haste" && /haste|speed|ratio|percent/i.test(lower)) return fmtNum(1 * mult);
  if (amId === "back_to_basics") {
    if (/damage/i.test(lower)) return fmtNum(0.35 * mult);
    if (/heal|shield/i.test(lower)) return fmtNum(0.35 * mult);
    if (/haste/i.test(lower)) return "70";
  }

  // Match against parsed mayhemStats directly
  const findStat = (pred: (s: AugmentStat) => boolean) => amStats.find(pred);
  let hit: AugmentStat | undefined;
  if (/afamp|adaptiveforceamp|adaptive/i.test(lower)) hit = findStat((s) => s.stat === "adaptive");
  else if (/hsamp|healshield|heal.*shield/i.test(lower)) hit = findStat((s) => s.stat === "hsp");
  else if (/crit.*chance|calc_crit/i.test(lower)) hit = findStat((s) => s.stat === "crit");
  else if (/omnivamp/i.test(lower)) hit = findStat((s) => s.stat === "omnivamp");
  else if (/lifesteal/i.test(lower)) hit = findStat((s) => s.stat === "lifesteal");
  else if (/attackspeed|^as$/i.test(lower)) hit = findStat((s) => s.stat === "as");
  else if (/movespeed|movementspeed|^ms$/i.test(lower)) hit = findStat((s) => s.stat === "msPct" || s.stat === "ms");
  else if (/abilityhaste|^ah$|^haste$/i.test(lower)) hit = findStat((s) => s.stat === "ah");
  else if (/apamp|abilitypower|^ap$/i.test(lower)) hit = findStat((s) => s.stat === "ap");
  else if (/adamp|attackdamage|^ad$/i.test(lower)) hit = findStat((s) => s.stat === "ad");
  else if (/health|^hp$/i.test(lower)) hit = findStat((s) => s.stat === "hp");
  else if (/armorpen/i.test(lower)) hit = findStat((s) => s.stat === "armorPen");
  else if (/magicpen/i.test(lower)) hit = findStat((s) => s.stat === "magicPen");
  else if (/armor/i.test(lower)) hit = findStat((s) => s.stat === "armor");
  else if (/magicresist|^mr$/i.test(lower)) hit = findStat((s) => s.stat === "mr");

  if (hit) {
    if (hit.amp) return fmtNum(hit.value * (hasMult ? mult : 100));
    if (PERCENT.has(hit.stat)) {
      if (hasMult) return fmtNum((hit.value / 100) * mult);
      // If token is a calc like @Calc_Crit_Chance@ without surrounding %, include %
      if (/^calc_/i.test(lower)) return isTr ? `%${fmtNum(hit.value)}` : `${fmtNum(hit.value)}%`;
      return fmtNum(hit.value);
    }
    return fmtNum(hit.value);
  }

  // Fallback for "BaseCD" / cooldown seconds mentioned in arammayhem.com text "(25 second cooldown)"
  if (/cd|cooldown/i.test(lower)) {
    const cdm = rawAmDesc.match(/\((\d+(?:\.\d+)?)\s+second cooldown/i);
    if (cdm) return cdm[1]!;
  }
  return null;
}

/** Resolve @Token@ placeholders and {{ Keyword }} macros in an augment description using real game values. */
export function formatAugmentDesc(
  template: string,
  data: ArenaAugment | undefined,
  level: number,
  stats: CalcStats = ZERO,
  strings?: Record<string, string>,
  opts?: { boundSpell?: string; isTr?: boolean; amStats?: AugmentStat[]; amId?: string; rawAmDesc?: string },
): { text: string; unresolved: number } {
  if (!template) return { text: "", unresolved: 0 };
  const isTr = opts?.isTr ?? true;
  const withMacros = expandMacros(template, strings, opts?.boundSpell, isTr);
  let unresolved = 0;
  const filled = withMacros.replace(/@([A-Za-z0-9_{}.]+?)(?:\*(-?\d+(?:\.\d+)?))?@/g, (_, name: string, multStr: string | undefined) => {
    if (opts?.amStats || opts?.rawAmDesc) {
      const amHit = resolveMayhemToken(name, multStr, opts.amStats ?? [], opts.amId, opts.rawAmDesc ?? "", isTr);
      if (amHit !== null) return amHit;
    }
    if (data) {
      const hit =
        resolveAugmentValue(data, name, level, stats) ??
        resolveAugmentValue(data, name.replace(/(?:Tooltip|Calc|Display|Final|Amount)$/i, ""), level, stats);
      if (hit) {
        const mult = multStr ? Number(multStr) : hit.percentCalc ? 100 : 1;
        return fmtNum(hit.value * mult);
      }
    }
    unresolved++;
    return "";
  });
  // Clean up tags, icon markers, and any orphan "%" or spaces left by unresolved dynamic tokens.
  const text = filled
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/%i:[A-Za-z0-9_]+%\s*/g, "")
    .replace(/(^|\s)%\s+(?=[A-Za-zÇĞİÖŞÜçğıöşü])/g, "$1")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/\bHer\s+saniyede\s+bir\b/gi, "Belirli aralıklarla")
    .replace(/(?<![\d,.])\s+saniyeliğine\b/gi, " bir süreliğine")
    .replace(/\bsüresinin\s+kadarı\b/gi, "süresinin bir kısmı")
    .replace(/\s+/g, " ")
    .trim();
  return { text, unresolved };
}

function findStatWord(words: string): [string, StatKey | "adaptive", StatKey?] | undefined {
  const lower = words.toLowerCase();
  const stripped = lower.replace(/^(?:bonus|total|increased|maximum|max)\s+/i, "");
  return STAT_WORDS.find(([w]) => stripped.startsWith(w));
}

/** Stat gains in an Arena augment's description at a level. */
export function arenaStats(a: ArenaAugment, level: number, stats: CalcStats = ZERO): AugmentStat[] {
  const text = a.desc
    .replace(/<br\s*\/?>/gi, ". ")
    .replace(/<[^>]+>/g, "")
    .replace(/%i:\w+%\s*/g, "");
  const out: AugmentStat[] = [];
  for (const sentence of text.split(/[.!]\s/)) {
    if (!/^\s*(?:reward:\s*)?(?:(?:you\s+)?(?:permanently\s+)?(?:gain|receive)|grants?|increases?\s+your)\b/i.test(sentence)) continue;
    for (const m of sentence.matchAll(/@(\w+)(\*100)?@(%?)\s+([A-Za-z][A-Za-z ]*)/g)) {
      const [, name, times100, pct, words] = m as unknown as [string, string, string | undefined, string, string];
      const hit = findStatWord(words);
      if (!hit) continue;
      const tail = words.toLowerCase().replace(/^(?:bonus|total|increased|maximum|max)\s+/i, "").slice(hit[0].length);
      if (CONDITIONAL.test(tail)) continue;
      const resolved = resolveAugmentValue(a, name, level, stats);
      if (!resolved || resolved.value === 0) continue;
      const { value: v, percentCalc } = resolved;
      const isPct = !!pct || percentCalc;
      const amp = /amp/i.test(name);
      const stat = isPct && hit[2] ? hit[2] : hit[1];
      if (amp) {
        if (stat === "ap" || stat === "ad" || stat === "hp" || stat === "armor" || stat === "mr" || stat === "as" || stat === "adaptive") {
          out.push({ stat, value: Math.round(v * 1e4) / 1e4, amp: true });
        }
        continue;
      }
      if (isPct && !PERCENT.has(stat)) continue;
      const value = times100 || percentCalc || (isPct && Math.abs(v) < 5) ? v * 100 : v;
      out.push({ stat, value: Math.round(value * 1e4) / 1e4 });
    }
    for (const m of sentence.matchAll(/(?<![@\w])(\d+(?:\.\d+)?)(%?)\s+([A-Za-z][A-Za-z ]*)/g)) {
      const [, rawNum, pct, words] = m as unknown as [string, string, string, string];
      const hit = findStatWord(words);
      if (!hit) continue;
      const tail = words.toLowerCase().replace(/^(?:bonus|total|increased|maximum|max)\s+/i, "").slice(hit[0].length);
      if (CONDITIONAL.test(tail)) continue;
      const v = Number(rawNum);
      if (!v || !Number.isFinite(v)) continue;
      const isPct = !!pct;
      const stat = isPct && hit[2] ? hit[2] : hit[1];
      if (isPct && !PERCENT.has(stat)) continue;
      if (!out.some((x) => x.stat === stat && x.value === v)) out.push({ stat, value: v });
    }
  }
  return out;
}

/**
 * Extract unconditional ARAM: Mayhem stat gains and % stat amplifiers from
 * arammayhem.com's live English description at `champLevel` (1-18).
 */
export function mayhemStats(rawDesc: string, amId: string | undefined, champLevel = 11): AugmentStat[] {
  if (!rawDesc) return [];
  const text = rawDesc
    .replace(/\[br\/\]/gi, ". ")
    .replace(/\[stat:[^\]]+\]/gi, "")
    .replace(/\[\/stat\]/gi, "")
    .replace(/\[\/?b\]/gi, "")
    .replace(/<br\s*\/?>/gi, ". ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const out: AugmentStat[] = [];
  const pushUnique = (entry: AugmentStat) => {
    const val = Math.round(entry.value * 1e4) / 1e4;
    if (!val || !Number.isFinite(val)) return;
    if (!out.some((x) => x.stat === entry.stat && !!x.amp === !!entry.amp && !!x.bonusOnly === !!entry.bonusOnly && Math.abs(x.value - val) < 1e-4)) {
      out.push({ ...entry, value: val });
    }
  };

  const sentences = text.split(/(?<=[.!])\s+/);
  for (const rawSentence of sentences) {
    const s = rawSentence.trim();
    if (!s) continue;
    const isUnconditional =
      /^(?:additionally,?\s+)?(?:you\s+)?(?:gain|grants?|increases?)\b/i.test(s) ||
      /^become tiny,/i.test(s) ||
      /\band you gain\b/i.test(s);
    if (!isUnconditional) continue;
    if (/\b(?:ultimate|basic|snowball|mark|first|second|third|dash|chosen|spinning)\b.*\bability haste\b/i.test(s)) continue;
    if (/\bequal to\b/i.test(s) && !/^additionally,\s+gain\s+\d/i.test(s)) continue;
    if (/\b(?:either|towards enemy|for \d+(?:\.\d+)? seconds|upon gaining|after taking|below \d+%|above \d+%|on takedown|for each stack|every enemy|missing health)\b/i.test(s) && !/^additionally,/i.test(s)) {
      if (!/^gain \d+(?:\.\d+)? ability haste, increased by/i.test(s)) continue;
    }
    if (/\bultimate\s+(?:ability\s+)?haste\b/i.test(s)) continue;

    for (const m of s.matchAll(/increases?\s+(?:your\s+)?(bonus\s+|total\s+)?([A-Za-z][A-Za-z ]+?)\s+by\s+(\d+(?:\.\d+)?)%/gi)) {
      const qual = (m[1] ?? "").trim().toLowerCase();
      const hit = findStatWord(m[2] ?? "");
      const pct = Number(m[3]);
      if (!hit || !pct) continue;
      const stat = hit[1];
      if (stat === "ap" || stat === "ad" || stat === "hp" || stat === "armor" || stat === "mr" || stat === "as" || stat === "adaptive") {
        pushUnique({ stat, value: pct / 100, amp: true, bonusOnly: qual === "bonus" || undefined });
      }
    }

    const dualPen = s.match(/(\d+(?:\.\d+)?)%\s+armor penetration and magic penetration/i);
    if (dualPen) {
      const v = Number(dualPen[1]);
      pushUnique({ stat: "armorPen", value: v });
      pushUnique({ stat: "magicPen", value: v });
      continue;
    }

    for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)(%?)\s+((?:bonus\s+|total\s+|increased\s+)?[A-Za-z][A-Za-z ]*)/gi)) {
      const lo = Number(m[1]);
      const hi = Number(m[2]);
      const isPct = !!m[3];
      const words = m[4] ?? "";
      const hit = findStatWord(words);
      if (!hit) continue;
      const tail = words.toLowerCase().replace(/^(?:bonus|total|increased|maximum|max)\s+/i, "").slice(hit[0].length);
      if (CONDITIONAL.test(tail)) continue;
      const v = Math.round(lerp(lo, hi, champLevel) * 10) / 10;
      const stat = isPct && hit[2] ? hit[2] : hit[1];
      if (isPct && !PERCENT.has(stat)) continue;
      pushUnique({ stat, value: v });
    }

    const plainClause = s
      .replace(/increases?\s+(?:your\s+)?(?:bonus\s+|total\s+)?[A-Za-z][A-Za-z ]+?\s+by\s+\d+(?:\.\d+)?%/gi, "")
      .replace(/\d+(?:\.\d+)?\s+to\s+\d+(?:\.\d+)?%?\s+(?:bonus\s+|total\s+|increased\s+)?[A-Za-z][A-Za-z ]*/gi, "")
      .replace(/\([^)]*\)/g, " ");

    for (const m of plainClause.matchAll(/(?<![\w/.])(\d+(?:\.\d+)?)(%?)\s+((?:bonus\s+|total\s+|increased\s+)?[A-Za-z][A-Za-z ]*)/gi)) {
      const v = Number(m[1]);
      const isPct = !!m[2];
      const words = m[3] ?? "";
      if (!v || !Number.isFinite(v)) continue;
      if (/^(?:gold|increased\s+size|reduced\s+size|size|increased\s+damage|bonus\s+damage|damage)/i.test(words.trim())) continue;
      const hit = findStatWord(words);
      if (!hit) continue;
      const isBonus = /^bonus\s+/i.test(words.trim());
      const tail = words.toLowerCase().replace(/^(?:bonus|total|increased|maximum|max)\s+/i, "").slice(hit[0].length);
      if (CONDITIONAL.test(tail)) continue;
      const stat = isPct && hit[2] ? hit[2] : hit[1];
      if (isPct && !PERCENT.has(stat)) {
        if (stat === "hp" || stat === "ad" || stat === "ap" || stat === "armor" || stat === "mr" || stat === "adaptive") {
          if (amId === "draw_your_sword") continue;
          pushUnique({ stat, value: v / 100, amp: true, bonusOnly: isBonus || undefined });
        }
        continue;
      }
      if (amId === "draw_your_sword") continue;
      pushUnique({ stat, value: v });
    }
  }

  return out;
}

const RARITY: Record<string, Rarity> = { kSilver: "silver", kGold: "gold", kPrismatic: "prismatic" };
const AM_RARITY: Record<string, Rarity> = { silver: "silver", gold: "gold", prismatic: "prismatic" };

const isMayhemClient = (c: ClientAugment) =>
  /^(?:ARAM|Kiwi)_/i.test(c.augmentNameId) || /\/Kiwi\//i.test(c.augmentSmallIconPath) || c.id >= 1000;

/**
 * Look up an official Riot localized description template for an augment in
 * lol.stringtable.json (cached in TooltipPack.strings).
 */
function riotStringDesc(key: string, displayName: string, strings?: Record<string, string>): string {
  if (!strings) return "";
  const k = key.toLowerCase();
  const compact = k.replace(/_/g, "");
  const candidates = [
    `kiwi_${k}_summary`,
    `kiwi_aram_${k}_summary`,
    `kiwi_augment_${k}_summary`,
    `kiwi_augment_${k}_description`,
    `kiwi_augment_${k}_desc`,
    `kiwi_${k}_description`,
    `kiwi_${k}_desc`,
    `kiwi_aram_${k}_tooltip`,
    `kiwi_${k}_tooltip`,
    `kiwi_augment_${k}_tooltip`,
    `cherry_${k}_summary`,
    `cherry_${k}_tooltip`,
    `augment_${k}_summary`,
    `augment_${k}_tooltip`,
    `augment_${k}_desc`,
    `quest_${k}_description`,
    `${compact}_description`,
    `${compact}_tooltip`,
    `augtr:${displayName.trim().toLowerCase()}`,
  ];
  for (const c of candidates) {
    if (strings[c]) return strings[c]!;
  }
  return "";
}

/**
 * Joins CDragon's client augment list, Arena export, and optional live
 * arammayhem.com dataset + search index into unified Augment objects.
 */
export function buildAugments(
  client: ClientAugment[],
  arena: ArenaAugment[],
  arenaLocalized?: ArenaAugment[] | null,
  clientEn?: ClientAugment[] | null,
  amData?: AramMayhemDataset | null,
  amSearch?: AramMayhemSearchIndex | null,
  locale = "tr_TR",
): Augment[] {
  const isTr = locale.toLowerCase().startsWith("tr");
  const realArena = arena.filter((a) => a.rarity === undefined || a.rarity === 0 || a.rarity === 1 || a.rarity === 2);
  const realArenaLoc = (arenaLocalized ?? []).filter((a) => a.rarity === undefined || a.rarity === 0 || a.rarity === 1 || a.rarity === 2);
  const byId = new Map(realArena.map((a) => [a.id, a]));
  const byName = new Map(realArena.map((a) => [a.apiName.toLowerCase(), a]));
  const locById = new Map(realArenaLoc.map((a) => [a.id, a]));
  const locByTitle = new Map(realArenaLoc.filter((a) => a.name).map((a) => [a.name!.trim().toLowerCase(), a]));

  const out: Augment[] = [];

  // 1) Arena augments (always from CDragon Arena export + client localized names/icons).
  for (const c of client) {
    const rarity = RARITY[c.rarity];
    if (!rarity || isMayhemClient(c) || !c.nameTRA.trim()) continue;
    const key = c.augmentNameId.replace(/^(?:ARAM|Kiwi)_/i, "");
    let data = byId.get(c.id) ?? byName.get(key.toLowerCase());
    if (!data) {
      const locHit = locByTitle.get(c.nameTRA.trim().toLowerCase());
      if (locHit) data = byId.get(locHit.id);
    }
    if (!data) continue;
    const locDesc = locById.get(data.id)?.desc;
    const baseTemplate = locDesc || c.descTRA || c.augmentDescTRA || data.desc || "";
    const maxVal = data.dataValues?.MaxLevel;
    const maxLevel = Math.max(1, typeof maxVal === "number" ? maxVal : (maxVal?.[1] ?? 1));
    const amId = KEY_TO_AM_ID[key.toLowerCase()];
    out.push({
      id: c.id,
      key,
      amId,
      mode: "arena",
      name: c.nameTRA,
      icon: c.augmentSmallIconPath,
      rarity,
      maxLevel,
      stats: (level, stats) => arenaStats(data!, level, stats),
      desc: (level, stats, strings, boundSpell) =>
        formatAugmentDesc(baseTemplate, data, level, stats, strings, { boundSpell, isTr }).text,
      borrowed: false,
      hasDynamicEffect: amId ? DYNAMIC_AUGMENT_IDS.has(amId) : false,
      rangedOnly: key.toLowerCase() === "drawyoursword",
    });
  }

  // 2) ARAM: Mayhem augments.
  if (amData?.rows?.length) {
    const clientById = new Map(client.map((c) => [c.id, c]));
    const enSource = clientEn?.length ? clientEn : client;
    const enByNorm = new Map<string, ClientAugment[]>();
    for (const c of enSource) {
      if (!RARITY[c.rarity] || !c.nameTRA.trim()) continue;
      const k = normName(c.nameTRA);
      const arr = enByNorm.get(k);
      if (arr) arr.push(c);
      else enByNorm.set(k, [c]);
    }
    const searchById = new Map((amSearch?.augments ?? []).map((a) => [a.id, a]));
    const searchByNorm = new Map((amSearch?.augments ?? []).map((a) => [normName(a.name?.en ?? a.id), a]));
    const synergyByAug = new Map<string, Set<string>>();
    for (const combo of amSearch?.combos ?? []) {
      for (const aid of combo.augmentIds) {
        let set = synergyByAug.get(aid);
        if (!set) {
          set = new Set();
          synergyByAug.set(aid, set);
        }
        set.add(combo.championId);
      }
    }

    const usedIds = new Set<number>();
    let synthId = 900_000;
    for (const row of amData.rows) {
      if (row.retiredPatch) continue;
      const enName = row.name?.en ?? "";
      const k = normName(enName);
      const candidates = enByNorm.get(k) ?? [];
      const enMatch = candidates.find(isMayhemClient) ?? candidates[0];
      const locClient = enMatch ? (clientById.get(enMatch.id) ?? enMatch) : undefined;
      const sHit = searchById.get(row.augmentId) ?? searchByNorm.get(k);
      const rawAmDesc = sHit?.description?.en ?? "";
      const cleanAm = cleanAramMayhemDesc(rawAmDesc);

      let id = locClient?.id ?? ++synthId;
      while (usedIds.has(id)) id = ++synthId;
      usedIds.add(id);

      const key = locClient ? locClient.augmentNameId.replace(/^(?:ARAM|Kiwi)_/i, "") : row.augmentId;
      const rarity = AM_RARITY[row.rarity.toLowerCase()] ?? (locClient ? RARITY[locClient.rarity] : undefined) ?? "silver";
      const icon = locClient?.augmentSmallIconPath ?? "/lol-game-data/assets/ASSETS/UX/Kiwi/Augments/Icons/GenericAbilityAugmentIcon_Silver.png";
      const name = locClient?.nameTRA?.trim() || enName;

      let arenaData = byName.get(key.toLowerCase());
      if (!arenaData && locClient) {
        const locHit = locByTitle.get(locClient.nameTRA.trim().toLowerCase());
        if (locHit) arenaData = byId.get(locHit.id);
      }
      const locArenaDesc = arenaData ? locById.get(arenaData.id)?.desc : undefined;
      const rangedOnly = /only available for ranged champions/i.test(rawAmDesc) || row.augmentId === "draw_your_sword";
      const abilityBound =
        ABILITY_BOUND_IDS.has(row.augmentId) ||
        /\b(?:your chosen ability|chosen ability|specific ability|one ability)\b/i.test(rawAmDesc);
      const synergy = synergyByAug.get(row.augmentId);

      out.push({
        id,
        key,
        amId: row.augmentId,
        mode: "mayhem",
        name,
        icon,
        rarity,
        maxLevel: 1,
        stats: (_level, stats) => {
          const champLv = stats?.level ?? 11;
          if (rawAmDesc) return mayhemStats(rawAmDesc, row.augmentId, champLv);
          return arenaData ? arenaStats(arenaData, 1, stats) : [];
        },
        desc: (_level, stats, strings, boundSpell) => {
          const champLv = stats?.level ?? 11;
          const amStats = rawAmDesc ? mayhemStats(rawAmDesc, row.augmentId, champLv) : [];
          const fmtOpts = { boundSpell, isTr, amStats, amId: row.augmentId, rawAmDesc };
          if (isTr) {
            // 1. Official Riot Turkish stringtable (covers ~217/227 active Mayhem augments)
            const stTmpl = riotStringDesc(key, name, strings);
            if (stTmpl) {
              const formatted = formatAugmentDesc(stTmpl, arenaData, 1, stats, strings, fmtOpts).text;
              if (formatted) return formatted;
            }
            // 2. Official Riot Turkish Arena export (same-name augments)
            if (locArenaDesc) {
              const formatted = formatAugmentDesc(locArenaDesc, arenaData, 1, stats, strings, fmtOpts).text;
              if (formatted) return formatted;
            }
            // 3. Built-in Turkish fallback for newest hashed-key 26.23 augments
            const trFallback = TR_AUGMENT_DESC_FALLBACK[row.augmentId];
            if (trFallback) {
              return formatAugmentDesc(trFallback, arenaData, 1, stats, strings, fmtOpts).text;
            }
          }
          // English locale (or last-resort fallback)
          if (cleanAm) {
            return boundSpell ? cleanAm.replace(/\byour chosen ability\b/gi, boundSpell) : cleanAm;
          }
          if (locArenaDesc || arenaData?.desc) {
            return formatAugmentDesc(locArenaDesc || arenaData?.desc || "", arenaData, 1, stats, strings, fmtOpts).text;
          }
          return "";
        },
        borrowed: !rawAmDesc && !!arenaData,
        fromAramMayhem: !!rawAmDesc,
        hasDynamicEffect: DYNAMIC_AUGMENT_IDS.has(row.augmentId),
        rangedOnly,
        abilityBound,
        synergyChamps: synergy ? [...synergy] : undefined,
        pickRate: row.pickRate,
      });
    }
  } else {
    // Offline fallback: build Mayhem augments directly from CDragon's client list.
    for (const c of client) {
      const rarity = RARITY[c.rarity];
      if (!rarity || !isMayhemClient(c) || !c.nameTRA.trim()) continue;
      const key = c.augmentNameId.replace(/^(?:ARAM|Kiwi)_/i, "");
      let data = byName.get(key.toLowerCase());
      if (!data) {
        const locHit = locByTitle.get(c.nameTRA.trim().toLowerCase());
        if (locHit) data = byId.get(locHit.id);
      }
      const locDesc = data ? locById.get(data.id)?.desc : undefined;
      const baseTemplate = locDesc || c.descTRA || c.augmentDescTRA || data?.desc || "";
      const amId = KEY_TO_AM_ID[key.toLowerCase()];
      out.push({
        id: c.id,
        key,
        amId,
        mode: "mayhem",
        name: c.nameTRA,
        icon: c.augmentSmallIconPath,
        rarity,
        maxLevel: 1,
        stats: (level, stats) => (data ? arenaStats(data, level, stats) : []),
        desc: (level, stats, strings, boundSpell) => {
          const tmpl = riotStringDesc(key, c.nameTRA, strings) || baseTemplate;
          return formatAugmentDesc(tmpl, data, level, stats, strings, { boundSpell, isTr }).text;
        },
        borrowed: !!data,
        hasDynamicEffect: amId ? DYNAMIC_AUGMENT_IDS.has(amId) : false,
        rangedOnly: key.toLowerCase() === "drawyoursword",
        abilityBound: amId ? ABILITY_BOUND_IDS.has(amId) : /titanspulse|missile_split/i.test(key),
      });
    }
  }

  const order: Rarity[] = ["prismatic", "gold", "silver"];
  return out.sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity) || a.name.localeCompare(b.name, "tr"));
}

async function fetchStaticJson<T>(url: string): Promise<T | null> {
  try {
    if (isTauri()) return await invoke<T>("fetch_static_json", { url });
    const r = await fetch(url);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

let loading: { locale: string; p: Promise<Augment[]> } | null = null;

/** Both modes' augments for a client locale ("tr_TR"). Downloaded once per session. */
export function loadAugments(locale: string): Promise<Augment[]> {
  if (loading?.locale === locale) return loading.p;
  const get = async <T,>(url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`CommunityDragon: HTTP ${r.status}`);
    return (await r.json()) as T;
  };
  const locCode = locale.toLowerCase();
  const isEn = locale === "en_US";
  const p = Promise.all([
    get<ClientAugment[]>(`https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/${isEn ? "default" : locCode}/v1/cherry-augments.json`),
    isEn
      ? Promise.resolve(null)
      : get<ClientAugment[]>("https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/cherry-augments.json").catch(() => null),
    get<{ augments: ArenaAugment[] }>("https://raw.communitydragon.org/latest/cdragon/arena/en_us.json"),
    isEn
      ? Promise.resolve(null)
      : get<{ augments: ArenaAugment[] }>(`https://raw.communitydragon.org/latest/cdragon/arena/${locCode}.json`)
          .then((x) => x.augments)
          .catch(() => null),
    fetchStaticJson<AramMayhemDataset>("https://arammayhem.com/data/v1/latest/augments.json"),
    fetchStaticJson<AramMayhemSearchIndex>("https://arammayhem.com/search-index/en.json"),
  ]).then(([client, clientEn, arena, arenaLoc, amData, amSearch]) =>
    buildAugments(client, arena.augments, arenaLoc, clientEn, amData, amSearch, locale),
  );
  p.catch(() => {
    if (loading?.p === p) loading = null;
  });
  loading = { locale, p };
  return p;
}
