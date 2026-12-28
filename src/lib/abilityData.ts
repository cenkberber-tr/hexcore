// Detailed, patch-current ability numbers for the Champions page.
//  - CommunityDragon champion JSON (localized, straight from the game data):
//    cooldown, cost and range per rank.
//  - Meraki Analytics (English only, fetched through Rust because it sends no
//    CORS headers): per-rank damage/heal/shield values with their scalings.
import { invoke } from "@tauri-apps/api/core";
import type { Lang } from "@/i18n";
import { localeTag } from "@/i18n";
import { ATTRIBUTE_TR, UNIT_PHRASES_TR } from "./abilityTerms.tr";

export interface SpellNumbers {
  maxLevel: number;
  cooldown: number[];
  cost: number[];
  range: number[];
}

export interface MerakiModifier {
  values: number[];
  units: string[];
}

export interface MerakiLeveling {
  attribute: string;
  modifiers: MerakiModifier[];
}

export interface MerakiAbility {
  name: string;
  effects: { description: string; leveling: MerakiLeveling[] }[];
}

type AbilityKey = "P" | "Q" | "W" | "E" | "R";

const cache = new Map<string, unknown>();

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (cache.has(key)) return cache.get(key) as T;
  const v = await load();
  cache.set(key, v);
  return v;
}

/** Q, W, E, R numbers from the game data (patch-current). */
export function getSpellNumbers(championKey: string, lang: Lang): Promise<SpellNumbers[]> {
  const locale = lang === "tr" ? "tr_tr" : "default";
  return cached(`cd.${championKey}.${locale}`, async () => {
    const res = await fetch(`https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/${locale}/v1/champions/${championKey}.json`);
    if (!res.ok) throw new Error(`CommunityDragon: HTTP ${res.status}`);
    const data = (await res.json()) as {
      spells: { maxLevel: number; cooldownCoefficients: number[]; costCoefficients: number[]; range: number[] }[];
    };
    // maxLevel is 0 in current game data; fall back to 5 ranks (3 for the ultimate).
    return data.spells.map((s, i) => {
      const max = s.maxLevel > 0 ? s.maxLevel : i === 3 ? 3 : 5;
      return {
        maxLevel: max,
        cooldown: s.cooldownCoefficients.slice(0, max),
        cost: s.costCoefficients.slice(0, max),
        range: s.range.slice(0, max),
      };
    });
  });
}

/** P, Q, W, E, R leveling data from Meraki (alias as in Data Dragon, e.g. "Ahri"). */
export interface MerakiStat {
  flat: number;
  perLevel: number;
}

interface MerakiChampion {
  abilities: Record<AbilityKey, MerakiAbility[]>;
  stats: Record<string, MerakiStat>;
  releaseDate?: string;
  releasePatch?: string;
  skins?: { id: number; release?: string }[];
}

function getMerakiChampion(alias: string): Promise<MerakiChampion> {
  return cached(`meraki.${alias}`, () =>
    invoke<MerakiChampion>("fetch_static_json", {
      url: `https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US/champions/${alias}.json`,
    }),
  );
}

/**
 * Release dates from Meraki: the champion (date and patch) and each skin (date
 * only, "2017-09-06"). Meraki stopped updating in mid-2025 (patch 25.14), so
 * newer champions and skins are missing.
 */
export async function getMerakiRelease(alias: string): Promise<{ date: string | null; patch: string | null; skins: Record<number, string> }> {
  const c = await getMerakiChampion(alias);
  const skins: Record<number, string> = {};
  for (const s of c.skins ?? []) if (s.release && /^\d{4}-\d{2}-\d{2}$/.test(s.release)) skins[s.id] = s.release;
  return { date: c.releaseDate ?? null, patch: c.releasePatch ?? null, skins };
}

export async function getMerakiAbilities(alias: string): Promise<Record<AbilityKey, MerakiAbility[]>> {
  return (await getMerakiChampion(alias)).abilities;
}

/**
 * Attack range that changes with level. Two sources in Meraki's data:
 *  - stats.attackRange.perLevel (e.g. Gnar: 5.882), and
 *  - a level-scaled range bonus written in an ability's text, e.g. Tristana's
 *    passive: "gain 0 : 150 (based on level) bonus range".
 */
export async function getMerakiRangeGrowth(alias: string): Promise<{ perLevel: number; bonus: [number, number] | null }> {
  const champ = await getMerakiChampion(alias);
  const perLevel = (champ.stats as Record<string, MerakiStat | undefined>).attackRange?.perLevel ?? 0;
  let bonus: [number, number] | null = null;
  for (const list of Object.values(champ.abilities)) {
    for (const ab of list) {
      for (const ef of ab.effects) {
        const m = ef.description.match(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*\(based on level\)\s*bonus (?:attack )?range/i);
        if (m) bonus = [Number(m[1]), Number(m[2])];
      }
    }
  }
  return { perLevel, bonus };
}

/** Growth values Data Dragon sometimes reports as 0 (e.g. Ahri's AD per level), keyed by Data Dragon stat name. */
export async function getMerakiGrowth(alias: string): Promise<Partial<Record<string, number>>> {
  const s = (await getMerakiChampion(alias)).stats;
  const map: Record<string, string> = {
    hpperlevel: "health",
    mpperlevel: "mana",
    armorperlevel: "armor",
    spellblockperlevel: "magicResistance",
    hpregenperlevel: "healthRegen",
    mpregenperlevel: "manaRegen",
    attackdamageperlevel: "attackDamage",
  };
  const out: Partial<Record<string, number>> = {};
  for (const [dd, mk] of Object.entries(map)) {
    const v = s[mk]?.perLevel;
    if (typeof v === "number") out[dd] = v;
  }
  return out;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** "20 / 19 / 18" or "20" when every rank is the same. */
export function series(values: number[]): string {
  const r = values.map(round);
  return r.every((v) => v === r[0]) ? String(r[0] ?? "") : r.join(" / ");
}

/** `series` as it is shown: decimals written the way of the language. */
export const shownSeries = (values: number[]) => series(values).replace(/\./g, (1.5).toLocaleString(localeTag()).charAt(1));

/* ------------------------------------------------------------------ */
/* Turkish wording for Meraki's English attribute and unit names       */
/* ------------------------------------------------------------------ */

const PHRASES: [RegExp, string][] = [
  [/Magic Damage/g, "Büyü Hasarı"],
  [/Physical Damage/g, "Fiziksel Hasar"],
  [/True Damage/g, "Gerçek Hasar"],
  [/Mixed Damage/g, "Karma Hasar"],
  [/Bonus Movement Speed/g, "İlave Hareket Hızı"],
  [/Movement Speed/g, "Hareket Hızı"],
  [/Bonus Attack Speed/g, "İlave Saldırı Hızı"],
  [/Attack Speed/g, "Saldırı Hızı"],
  [/Shield Strength/g, "Kalkan Gücü"],
  [/Heal(ing)?/g, "İyileştirme"],
  [/Shield/g, "Kalkan"],
  [/Slow/g, "Yavaşlatma"],
  [/Stun Duration/g, "Sersemletme Süresi"],
  [/Duration/g, "Süre"],
  [/Cooldown Reduction/g, "Bekleme Süresi Azaltma"],
  [/Cooldown/g, "Bekleme Süresi"],
  [/Bonus Armor/g, "İlave Zırh"],
  [/Bonus Magic Resistance/g, "İlave Büyü Direnci"],
  [/Armor/g, "Zırh"],
  [/Magic Resistance/g, "Büyü Direnci"],
  [/Bonus Health/g, "İlave Can"],
  [/Health/g, "Can"],
  [/Mana/g, "Mana"],
  [/Minimum/g, "En Az"],
  [/Maximum/g, "En Fazla"],
  [/Total/g, "Toplam"],
  [/Bonus/g, "İlave"],
  [/Damage/g, "Hasar"],
  [/per second/g, "saniye başına"],
  [/Per Second/g, "Saniye Başına"],
  [/\bAD\b/g, "SG"],
  [/\bAP\b/g, "YG"],
];

/**
 * Translate only when every word is covered by a known phrase; a half-English,
 * half-Turkish label ("Hasar Per Pass") reads worse than the original.
 */
function translateFully(text: string, phrases: [RegExp, string][]): string {
  // Wrap translated parts in markers so leftover English can be detected.
  const marked = phrases.reduce((s, [re, to]) => s.replace(re, `\u0001${to}\u0002`), text);
  const leftover = marked.replace(/\u0001[^\u0002]*\u0002/g, "");
  if (/[A-Za-z]{2,}/.test(leftover.replace(/\b(AD|AP|MR)\b/g, ""))) return text;
  return marked.replace(/[\u0001\u0002]/g, "");
}

export function localizeAttribute(text: string, lang: Lang): string {
  if (lang !== "tr") return text;
  return ATTRIBUTE_TR[text] ?? translateFully(text, PHRASES);
}

/** Meraki sends some "×" signs double-encoded ("Ã—"). */
const fixEncoding = (s: string) => s.replace(/Ã—/g, "×");

export function localizeUnit(text: string, lang: Lang): string {
  const t = fixEncoding(text);
  return lang === "tr" ? translateFully(t, UNIT_PHRASES_TR) : t;
}

/** What a value goes by ("her 100 YG için"), which Turkish says before the number. */
const PER = /^(.*?)\s*((?:toplanan |hedefteki |son 4 saniyede kaybedilen )?her .+ için)$/;

/** One value as the client writes it: "%60 İlave SG", "her 100 YG için %4", "hedefin azami canının %6 (her 100 YG için +%2)". */
function turkishValue(values: number[], unit: string): string {
  const percent = unit.startsWith("%");
  const number = `${percent ? "%" : ""}${series(values)}`.replace(/\./g, ",");
  let rest = (percent ? unit.slice(1) : unit)
    .replace(/(\d)\.(\d)/g, "$1,$2")
    .replace(/\(\+ ([\d,/ ]+)% ((?:her|hedefteki) [^()]* için)\)/g, "($2 +%$1)")
    .replace(/(\d[\d,]*(?: \/ \d[\d,]*)*)%/g, "%$1")
    .replace(/\s+/g, " ")
    .trim();
  // Growth in brackets stays with the number.
  const grows = rest.match(/^(?:\(.*\) ?)+/)?.[0] ?? "";
  rest = rest.slice(grows.length);
  const value = [number, grows.trim()].filter(Boolean).join(" ");
  const per = rest.match(PER);
  if (per) return [per[2], value, per[1]].filter(Boolean).join(" ");
  if (/[ıiuü]n$/.test(rest)) return `${rest} ${value}`;
  return [value, rest].filter(Boolean).join(" ");
}

/** "110 / 160 / 210 + 120% AP", in Turkish "110 / 160 / 210 + %120 YG" */
export function formatLeveling(l: MerakiLeveling, lang: Lang): string {
  return l.modifiers
    .map((m) => {
      if (lang === "tr") return turkishValue(m.values, localizeUnit((m.units[0] ?? "").trim(), lang));
      const unit = localizeUnit((m.units[0] ?? "").trim(), lang);
      return `${series(m.values)}${unit ? (unit.startsWith("%") ? unit : ` ${unit}`) : ""}`;
    })
    .join(" + ");
}

/* ------------------------------------------------------------------ */
/* Base stats                                                          */
/* ------------------------------------------------------------------ */

/** League's stat growth: base + growth × (lvl − 1) × (0.7025 + 0.0175 × (lvl − 1)). */
export function statAtLevel(base: number, growth: number, level: number): number {
  const n = level - 1;
  return base + growth * n * (0.7025 + 0.0175 * n);
}

/** Attack speed grows as a percentage of the base value. */
export function attackSpeedAtLevel(base: number, growthPercent: number, level: number): number {
  const n = level - 1;
  return base * (1 + (growthPercent / 100) * n * (0.7025 + 0.0175 * n));
}
