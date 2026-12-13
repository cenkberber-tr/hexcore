// Names and number formats for item and champion stats.
import { localeTag, t, tk } from "@/i18n";
import { PERCENT_STATS, type StatKey } from "./items";

export const STAT_LABEL: Record<StatKey, string> = {
  ad: tk("Attack Damage"),
  ap: tk("Ability Power"),
  hp: tk("Health"),
  armor: tk("Armor"),
  mr: tk("Magic Resist"),
  as: tk("Attack Speed"),
  crit: tk("Critical Strike Chance"),
  critDmg: tk("Critical Strike Damage"),
  ah: tk("Ability Haste"),
  ms: tk("Move Speed"),
  msPct: tk("Move Speed (%)"),
  mana: tk("Mana"),
  hpRegen: tk("Base Health Regen"),
  hpRegenFlat: tk("Health Regen (per 5 s)"),
  manaRegen: tk("Base Mana Regen"),
  manaRegenFlat: tk("Mana Regen (per 5 s)"),
  lethality: tk("Lethality"),
  armorPen: tk("Armor Penetration"),
  magicPen: tk("Magic Penetration (%)"),
  magicPenFlat: tk("Magic Penetration"),
  lifesteal: tk("Life Steal"),
  omnivamp: tk("Omnivamp"),
  hsp: tk("Heal and Shield Power"),
  tenacity: tk("Tenacity"),
  gp10: tk("Gold per 10 seconds"),
  adaptive: tk("Adaptive Force"),
  cdr: tk("Cooldown Reduction"),
};

/** Order stats are listed in. */
export const STAT_ORDER: StatKey[] = [
  "ad",
  "ap",
  "as",
  "crit",
  "critDmg",
  "lethality",
  "armorPen",
  "magicPenFlat",
  "magicPen",
  "ah",
  "hp",
  "armor",
  "mr",
  "mana",
  "ms",
  "msPct",
  "lifesteal",
  "omnivamp",
  "hsp",
  "tenacity",
  "hpRegen",
  "hpRegenFlat",
  "manaRegen",
  "manaRegenFlat",
  "gp10",
  "adaptive",
  "cdr",
];

export const statLabel = (k: StatKey) => t(STAT_LABEL[k]);

/** "35", "12.5", "%25" (Turkish puts the sign first) or "25%". */
export function formatStat(k: StatKey | null, v: number, digits = 1): string {
  const n = Number.isInteger(v) ? v.toLocaleString(localeTag()) : v.toLocaleString(localeTag(), { maximumFractionDigits: digits });
  if (!k || !PERCENT_STATS.has(k)) return n;
  return localeTag() === "tr-TR" ? `%${n}` : `${n}%`;
}

export function formatPercent(v: number, digits = 0): string {
  const n = v.toLocaleString(localeTag(), { maximumFractionDigits: digits });
  return localeTag() === "tr-TR" ? `%${n}` : `${n}%`;
}
