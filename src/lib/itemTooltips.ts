// Item passive texts with the real numbers.
//
// Data Dragon leaves calculated values out of item descriptions: level-scaled
// shields, cooldowns, melee/ranged splits… come out as "0" (Turkish) or
// nothing (English). The game builds the same text from a template in its
// string table ("item_3174_tooltip": "…<shield>@ShieldAmountCalc@</shield>…")
// and the item's values and formulas in items.bin. Both are on
// CommunityDragon; they're large (≈10 MB and 2.5 MB compressed), so the parts
// items need (≈0.5 MB) are kept in localStorage for the patch.

import { breakpoints, type Calc, type Part } from "./championBin";
import { localeTag, t, tk } from "@/i18n";

export interface ItemGameData {
  values: Record<string, number>;
  calcs: Record<string, Calc>;
}

export interface TooltipPack {
  /** Lowercased string table keys: item_<id>_tooltip and the item_* pieces they include. */
  strings: Record<string, string>;
  items: Record<string, ItemGameData>;
}

const CDRAGON = "https://raw.communitydragon.org/latest/game";
const STORE_KEY = "hexcore.item-tooltips.v3";

/** "tr_TR" → "tr_tr". The string tables sit under game/<locale>/data/menu/en_us/. */
const cdLocale = (locale: string) => locale.toLowerCase();

export function extractPack(stringTable: Record<string, unknown>, itemsBin: Record<string, unknown>): TooltipPack {
  const entries = ((stringTable as { entries?: Record<string, string> }).entries ?? stringTable) as Record<string, string>;
  const strings: Record<string, string> = {};
  const lowerEntries = new Map<string, string>();
  for (const [k, v] of Object.entries(entries)) {
    if (typeof v !== "string") continue;
    const key = k.toLowerCase();
    lowerEntries.set(key, v);
    if (
      /^item_\d+_tooltip$/.test(key) ||
      (/^item_[a-z]/.test(key) && v.length < 400) ||
      (/^(?:kiwi|cherry|augment|quest)_[a-z0-9_]+_(?:summary|description|desc|tooltip)$/.test(key) && v.length < 900) ||
      (/^(?:upgradedeathdance|rise)_(?:summary|description|desc|tooltip)$/.test(key) && v.length < 900)
    )
      strings[key] = v;
  }
  // Also index augment descriptions by their localized display name (`augtr:<name>`)
  // so augments whose internal stringtable prefix differs from augmentNameId
  // (e.g. kiwi_augment_vanguard_* -> "Hızlı Adım", kiwi_burnbabyburn_* -> "Kaynayan Kazan",
  // kiwi_missile_split_* -> "Bölünen Büyü") resolve cleanly to official Riot text.
  const descSuffixes = ["_summary", "_description", "_desc", "_tooltip"] as const;
  for (const [key, val] of lowerEntries) {
    if (!key.endsWith("_name")) continue;
    if (!/^(?:kiwi|cherry|augment|quest|upgradedeathdance|rise)/.test(key)) continue;
    const display = val.replace(/<[^>]+>/g, "").trim().toLowerCase();
    if (!display || display.length > 80) continue;
    const prefix = key.slice(0, -5);
    const outKey = `augtr:${display}`;
    if (strings[outKey]) continue;
    for (const suf of descSuffixes) {
      const desc = lowerEntries.get(`${prefix}${suf}`);
      if (desc && desc.length < 900) {
        strings[outKey] = desc;
        break;
      }
    }
  }
  const items: Record<string, ItemGameData> = {};
  for (const [k, v] of Object.entries(itemsBin)) {
    const m = k.match(/^Items\/(\d+)$/);
    if (!m) continue;
    const rec = v as { mDataValues?: { mName?: string; mValue?: number }[]; mItemCalculations?: Record<string, Calc> };
    const values: Record<string, number> = {};
    // The item's own stat fields (mFlatHPRegenMod…), as templates name them without the "m".
    for (const [f, x] of Object.entries(rec as Record<string, unknown>)) if (typeof x === "number" && /^m?[A-Z]/.test(f)) values[f.replace(/^m(?=[A-Z])/, "")] = x;
    for (const d of rec.mDataValues ?? []) if (d.mName && typeof d.mValue === "number") values[d.mName] = d.mValue;
    const calcs = rec.mItemCalculations ?? {};
    if (Object.keys(values).length || Object.keys(calcs).length) items[m[1]!] = { values, calcs };
  }
  return { strings, items };
}

const packs = new Map<string, Promise<TooltipPack>>();

/** The pack for a Data Dragon version and locale; downloaded once per patch. */
export function loadTooltipPack(version: string, locale: string): Promise<TooltipPack> {
  const key = `${version}|${locale}`;
  let p = packs.get(key);
  if (!p) {
    p = (async () => {
      const storeKey = `${STORE_KEY}.${cdLocale(locale)}`;
      try {
        const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null") as { version?: string; pack?: TooltipPack } | null;
        if (saved?.version === version && saved.pack) return saved.pack;
      } catch {
        // A broken entry is replaced below.
      }
      const get = async (url: string) => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`CommunityDragon: HTTP ${r.status}`);
        return (await r.json()) as Record<string, unknown>;
      };
      const [table, bin] = await Promise.all([get(`${CDRAGON}/${cdLocale(locale)}/data/menu/en_us/lol.stringtable.json`), get(`${CDRAGON}/items.cdtb.bin.json`)]);
      const pack = extractPack(table, bin);
      try {
        localStorage.setItem(storeKey, JSON.stringify({ version, pack }));
      } catch {
        // Storage full: keep it for this session only.
      }
      return pack;
    })();
    p.catch(() => packs.delete(key));
    packs.set(key, p);
  }
  return p;
}

/* ------------------------------------------------------------------ */
/* Formatting values                                                   */
/* ------------------------------------------------------------------ */

const fmt = (n: number) => n.toLocaleString(localeTag(), { maximumFractionDigits: 2 });

/** Stats a formula can scale with, by mStat: [total, base, bonus]. */
const STAT_NAMES: Record<number, [string, string, string]> = {
  0: [tk("ability power"), tk("ability power"), tk("ability power")],
  1: [tk("armor"), tk("base armor"), tk("bonus armor")],
  2: [tk("attack damage"), tk("base attack damage"), tk("bonus attack damage")],
  6: [tk("magic resist"), tk("base magic resist"), tk("bonus magic resist")],
  8: [tk("critical strike chance"), tk("critical strike chance"), tk("critical strike chance")],
  11: [tk("max health"), tk("base health"), tk("bonus health")],
  12: [tk("max health"), tk("base health"), tk("bonus health")],
};
const MANA_NAMES: [string, string, string] = [tk("max mana"), tk("base mana"), tk("bonus mana")];

/** A value that's a number, or a range over champion levels 1–18. */
type Range = [number, number];

interface Described {
  base: Range;
  /** Stat ratios: coefficient and the stat's name key. */
  ratios: { coef: number; stat: string }[];
}

class Unresolved extends Error {}

function lookup(values: Record<string, number>, name: unknown): number {
  const n = String(name ?? "");
  if (n in values) return values[n]!;
  const lower = n.toLowerCase();
  for (const [k, v] of Object.entries(values)) if (k.toLowerCase() === lower) return v;
  throw new Unresolved(n);
}

const statName = (names: [string, string, string], formula: unknown) => names[Number(formula ?? 0) === 1 ? 1 : Number(formula ?? 0) === 2 ? 2 : 0];

function describePart(p: Part | undefined, d: ItemGameData): Described {
  if (!p) throw new Unresolved("part");
  const flat = (v: number): Described => ({ base: [v, v], ratios: [] });
  const ratio = (coef: number, names: [string, string, string] | undefined): Described => {
    if (!names) throw new Unresolved(`stat ${String(p.mStat)}`);
    return { base: [0, 0], ratios: [{ coef, stat: statName(names, p.mStatFormula) }] };
  };
  switch (p.__type) {
    case "NamedDataValueCalculationPart":
      return flat(lookup(d.values, p.mDataValue));
    case "NumberCalculationPart":
      return flat(Number(p.mNumber ?? 0));
    case "ByCharLevelBreakpointsCalculationPart":
      return { base: [breakpoints(p, 1), breakpoints(p, 18)], ratios: [] };
    case "ByCharLevelInterpolationCalculationPart":
      return { base: [Number(p.mStartValue ?? 0), Number(p.mEndValue ?? 0)], ratios: [] };
    case "StatByCoefficientCalculationPart":
      return ratio(Number(p.mCoefficient ?? 0), STAT_NAMES[Number(p.mStat ?? 0)]);
    case "StatByNamedDataValueCalculationPart":
      return ratio(lookup(d.values, p.mDataValue), STAT_NAMES[Number(p.mStat ?? 0)]);
    case "StatBySubPartCalculationPart": {
      const sub = describePart(p.mSubpart as Part, d);
      if (sub.ratios.length || sub.base[0] !== sub.base[1]) throw new Unresolved("stat by sub-part");
      return ratio(sub.base[0], STAT_NAMES[Number(p.mStat ?? 0)]);
    }
    case "AbilityResourceByCoefficientCalculationPart":
      return ratio(Number(p.mCoefficient ?? 0), MANA_NAMES);
    case "SumOfSubPartsCalculationPart":
      return sum(((p.mSubparts ?? []) as Part[]).map((s) => describePart(s, d)));
    case "ProductOfSubPartsCalculationPart": {
      const a = describePart(p.mPart1 as Part, d);
      const b = describePart(p.mPart2 as Part, d);
      if (!a.ratios.length && b.base[0] === b.base[1] && !b.ratios.length) return scale(a, b.base[0]);
      if (!b.ratios.length && a.base[0] === a.base[1] && !a.ratios.length) return scale(b, a.base[0]);
      throw new Unresolved("product");
    }
    default:
      throw new Unresolved(String(p.__type));
  }
}

function sum(parts: Described[]): Described {
  return parts.reduce<Described>((acc, x) => ({ base: [acc.base[0] + x.base[0], acc.base[1] + x.base[1]], ratios: [...acc.ratios, ...x.ratios] }), { base: [0, 0], ratios: [] });
}

function scale(x: Described, k: number): Described {
  return { base: [x.base[0] * k, x.base[1] * k], ratios: x.ratios.map((r) => ({ ...r, coef: r.coef * k })) };
}

function formatDescribed(x: Described, percent: boolean): string {
  const show = (v: number) => (percent ? `%${fmt(v * 100)}` : fmt(v));
  const [a, b] = x.base;
  const ratios = x.ratios.map((r) => `%${fmt(r.coef * 100)} ${t(r.stat)}`);
  const hasBase = a !== 0 || b !== 0 || !ratios.length;
  if (!hasBase) return `(${ratios.join(" + ")})`;
  const leveled = Math.abs(a - b) > 1e-9;
  const base = leveled ? `${show(a)}–${show(b)}` : show(a);
  return `${base}${ratios.length ? ` (+${ratios.join(" + ")})` : ""}${leveled ? ` ${t("(by level)")}` : ""}`;
}

function findCalc(d: ItemGameData, name: string): Calc | undefined {
  return d.calcs[name] ?? Object.entries(d.calcs).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
}

function describeCalcValue(c: Calc, d: ItemGameData): Described {
  if (c.__type === "GameCalculationModified") {
    const base = findCalc(d, String(c.mModifiedGameCalculation ?? ""));
    if (!base || base === c) throw new Unresolved("modified");
    const m = c.mMultiplier ? describePart(c.mMultiplier, d) : { base: [1, 1] as Range, ratios: [] };
    if (m.ratios.length || m.base[0] !== m.base[1]) throw new Unresolved("multiplier");
    return scale(describeCalcValue(base, d), m.base[0]);
  }
  let x = sum((c.mFormulaParts ?? []).map((p) => describePart(p, d)));
  if (c.mMultiplier) {
    const m = describePart(c.mMultiplier, d);
    if (m.ratios.length || m.base[0] !== m.base[1]) throw new Unresolved("multiplier");
    x = scale(x, m.base[0]);
  }
  return x;
}

/** A formula as text: "90–190 (+%8 bonus health) (by level)". `mult` is a template's *100. */
export function describeCalc(name: string, d: ItemGameData, mult = 1): string {
  const c = findCalc(d, name);
  if (!c) throw new Unresolved(name);
  // With *100 the template writes the % itself.
  const percent = !!c.mDisplayAsPercent && mult === 1;
  const x = scale(describeCalcValue(c, d), mult);
  const text = formatDescribed(x, percent);
  // Melee/ranged split (Black Cleaver's move speed), written like the game's
  // own "(melee | ranged)" texts.
  if (c.mRangedMultiplier) {
    const r = describePart(c.mRangedMultiplier as Part, d);
    if (r.ratios.length || r.base[0] !== r.base[1]) throw new Unresolved("ranged multiplier");
    return `(${t("melee")} ${text} | ${t("ranged")} ${formatDescribed(scale(x, r.base[0]), percent)})`;
  }
  return text;
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

function expand(template: string, d: ItemGameData, strings: Record<string, string>, depth = 0): string {
  if (depth > 4) throw new Unresolved("include depth");
  const include = (key: string): string => {
    const s = strings[key.toLowerCase()];
    if (s === undefined) throw new Unresolved(key);
    return expand(s, d, strings, depth + 1);
  };
  return (
    template
      // {{ Item_Cooldown }} and the like: other string table entries.
      // "Item_Range_Mod_@ChampRange@" is the melee (1) or ranged (2) text. The
      // plain ones show both values ("(melee | ranged)"), so the melee one is
      // enough; the _Dynamic ones show one, so both are joined.
      .replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key: string) => {
        if (!key.includes("@ChampRange@")) return include(key);
        if (!/dynamic/i.test(key)) return include(key.replace("@ChampRange@", "1"));
        return `(${include(key.replace("@ChampRange@", "1"))} | ${include(key.replace("@ChampRange@", "2"))})`;
      })
      // Melee/ranged icons become words, other icon markers go.
      .replace(/%i:melee(?:Active|Inactive)%/g, `${t("melee")} `)
      .replace(/%i:ranged(?:Active|Inactive)%/g, `${t("ranged")} `)
      .replace(/%i:[A-Za-z0-9_]+%\s?/g, "")
      .replace(/<\/?if0is0>/g, "")
      // @Name@, @Name*100@, @Name*-100@
      .replace(/@([A-Za-z0-9_{}.]+?)(?:\*(-?\d+(?:\.\d+)?))?@/g, (_, name: string, mult?: string) => {
        if (name.includes("{")) throw new Unresolved(name);
        const k = mult ? Number(mult) : 1;
        const hasValue = Object.keys(d.values).some((v) => v.toLowerCase() === name.toLowerCase());
        if (hasValue) return fmt(lookup(d.values, name) * k);
        return describeCalc(name, d, k);
      })
  );
}

/**
 * The item's passive/active text with its real values, as Riot markup
 * (like the part of a Data Dragon description after the stats), or null
 * when the template or one of its values can't be read.
 */
export function itemTooltip(id: string, pack: TooltipPack): string | null {
  const template = pack.strings[`item_${id}_tooltip`];
  const data = pack.items[id] ?? { values: {}, calcs: {} };
  if (!template) return null;
  try {
    return expand(template, data, pack.strings);
  } catch (e) {
    if (e instanceof Unresolved) return null;
    throw e;
  }
}

/** Why itemTooltip returned null (for tests and debugging); null when it didn't. */
export function unresolvedReason(id: string, pack: TooltipPack): string | null {
  const template = pack.strings[`item_${id}_tooltip`];
  if (!template) return "no template";
  try {
    expand(template, pack.items[id] ?? { values: {}, calcs: {} }, pack.strings);
    return null;
  } catch (e) {
    if (e instanceof Unresolved) return e.message;
    throw e;
  }
}
