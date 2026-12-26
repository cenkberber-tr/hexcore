// Items from Riot's Data Dragon (item.json), matched to the client's patch
// and the app's language.
//
// Data Dragon's own "stats" object leaves out most modern stats (ability
// haste, lethality, crit damage, penetration…), so stats are read from the
// <stats> block of each item's description instead: that is what the game's
// shop shows. Each line is "<attention>75</attention> Attack Damage"; the
// label is matched in English or Turkish to a stat key.
//
// Item history compares the same file across Data Dragon versions (one per
// patch): price, stats, recipe and the passive/active text.

import { fold } from "@/lib/searchText";

export type StatKey =
  | "ad"
  | "ap"
  | "hp"
  | "armor"
  | "mr"
  | "as"
  | "crit"
  | "critDmg"
  | "ah"
  | "ms"
  | "msPct"
  | "mana"
  | "hpRegen"
  | "hpRegenFlat"
  | "manaRegen"
  | "manaRegenFlat"
  | "lethality"
  | "armorPen"
  | "magicPen"
  | "magicPenFlat"
  | "lifesteal"
  | "omnivamp"
  | "hsp"
  | "tenacity"
  | "gp10"
  | "adaptive"
  | "cdr";

/** Stats shown as a percentage. */
export const PERCENT_STATS = new Set<StatKey>([
  "as",
  "crit",
  "critDmg",
  "msPct",
  "hpRegen",
  "manaRegen",
  "armorPen",
  "magicPen",
  "lifesteal",
  "omnivamp",
  "hsp",
  "tenacity",
  "cdr",
]);

// Line labels (with the number taken out) → stat. A "%" on the value turns a
// flat stat into its percent twin (move speed, magic penetration).
const LABELS: Record<string, StatKey> = {
  health: "hp",
  can: "hp",
  "ability haste": "ah",
  "yetenek hızı": "ah",
  "attack damage": "ad",
  "saldırı gücü": "ad",
  "ability power": "ap",
  "yetenek gücü": "ap",
  armor: "armor",
  zırh: "armor",
  "move speed": "ms",
  "hareket hızı": "ms",
  "magic resist": "mr",
  "büyü direnci": "mr",
  "attack speed": "as",
  "saldırı hızı": "as",
  mana: "mana",
  "critical strike chance": "crit",
  "kritik vuruş ihtimali": "crit",
  "critical strike damage": "critDmg",
  "kritik vuruş hasarı": "critDmg",
  "base mana regen": "manaRegen",
  "taban mana yenilenmesi": "manaRegen",
  "base health regen": "hpRegen",
  "taban can yenilenmesi": "hpRegen",
  "mana regen per 5 seconds": "manaRegenFlat",
  "5 saniyede bir mana yenilenmesi": "manaRegenFlat",
  "health regen per 5 seconds": "hpRegenFlat",
  "5 saniyede bir can yenilenmesi": "hpRegenFlat",
  lethality: "lethality",
  "zırh deşme": "lethality",
  "armor penetration": "armorPen",
  "zırh delme": "armorPen",
  "magic penetration": "magicPenFlat",
  "büyü nüfuzu": "magicPenFlat",
  "life steal": "lifesteal",
  "can çalma": "lifesteal",
  omnivamp: "omnivamp",
  "mutlak sömürü": "omnivamp",
  "heal and shield power": "hsp",
  "iyileştirme ve kalkan gücü": "hsp",
  tenacity: "tenacity",
  sıvışma: "tenacity",
  "gold per 10 seconds": "gp10",
  "10 saniyede bir altın": "gp10",
  "adaptive force": "adaptive",
  "değişken kuvvet": "adaptive",
  "cooldown reduction": "cdr",
  "bekleme süresinde azalma": "cdr",
};

const PERCENT_TWIN: Partial<Record<StatKey, StatKey>> = { ms: "msPct", magicPenFlat: "magicPen" };

export interface StatLine {
  /** Null when the label isn't known: shown as written, left out of totals. */
  key: StatKey | null;
  value: number;
  /** The line as the game writes it, without markup. */
  text: string;
}

const decode = (s: string) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
const plain = (s: string) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

export function parseStatLine(html: string): StatLine | null {
  const text = plain(html);
  if (!text) return null;
  const att = html.match(/<attention>(.*?)<\/attention>/i);
  const raw = att ? plain(att[1]!) : (text.match(/[-+]?%?\d+(?:[.,]\d+)?%?/)?.[0] ?? "");
  const num = Number(raw.replace(/[%+]/g, "").replace(",", "."));
  if (!raw || Number.isNaN(num)) return { key: null, value: 0, text };
  const label = (att ? plain(html.replace(att[0], "")) : text.replace(raw, ""))
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("tr");
  let key: StatKey | null = LABELS[label] ?? LABELS[label.toLowerCase()] ?? null;
  if (key && raw.includes("%") && PERCENT_TWIN[key]) key = PERCENT_TWIN[key]!;
  return { key, value: num, text };
}

/** The stat lines of a Data Dragon item description. */
export function parseStats(description: string): StatLine[] {
  const block = description.match(/<stats>(.*?)<\/stats>/is)?.[1];
  if (!block) return [];
  return block
    .split(/<br\s*\/?>/i)
    .map(parseStatLine)
    .filter((l): l is StatLine => !!l);
}

/** The description without its stats block (passives, actives, rules). */
export function descriptionBody(description: string): string {
  return description
    .replace(/<stats>.*?<\/stats>/is, "")
    .replace(/^(\s*<br\s*\/?>)+/i, "")
    .replace(/<mainText>\s*(<br\s*\/?>\s*)+/i, "<mainText>");
}

/* ------------------------------------------------------------------ */
/* Raw data                                                            */
/* ------------------------------------------------------------------ */

export interface DDItem {
  name: string;
  description: string;
  plaintext: string;
  colloq?: string;
  into?: string[];
  from?: string[];
  image: { full: string };
  gold: { base: number; total: number; sell: number; purchasable: boolean };
  tags: string[];
  maps: Record<string, boolean>;
  depth?: number;
  inStore?: boolean;
  hideFromAll?: boolean;
  requiredChampion?: string;
  requiredAlly?: string;
  specialRecipe?: number;
  consumed?: boolean;
}

const BASE = "https://ddragon.leagueoflegends.com";
const files = new Map<string, Promise<Record<string, DDItem>>>();

/** item.json of one Data Dragon version, kept in memory (about 700 KB each). */
export function loadItems(version: string, locale: string): Promise<Record<string, DDItem>> {
  const key = `${version}.${locale}`;
  let p = files.get(key);
  if (!p) {
    p = fetch(`${BASE}/cdn/${version}/data/${locale}/item.json`).then(async (r) => {
      if (!r.ok) throw new Error(`Data Dragon request failed (HTTP ${r.status})`);
      return ((await r.json()) as { data: Record<string, DDItem> }).data;
    });
    p.catch(() => files.delete(key));
    files.set(key, p);
  }
  return p;
}

export const itemIconUrl = (version: string, id: string) => `${BASE}/cdn/${version}/img/item/${id}.png`;

/** Data Dragon numbers patches 15.x/16.x; the game calls them 25.x/26.x since 2025. */
export function patchLabel(version: string): string {
  const [maj, min] = version.split(".").map(Number);
  if (maj === undefined || min === undefined || Number.isNaN(maj)) return version;
  return `${maj >= 15 ? maj + 10 : maj}.${min}`;
}

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

export type MapId = "11" | "12" | "30";

export type ItemCategory = "starter" | "consumable" | "trinket" | "boots" | "support" | "basic" | "epic" | "legendary";

export interface Item {
  id: string;
  name: string;
  plaintext: string;
  description: string;
  /** Name and nicknames, folded for search. */
  search: string;
  gold: { total: number; base: number; sell: number };
  stats: StatLine[];
  /** Summed by stat key (lines without a key left out). */
  totals: Partial<Record<StatKey, number>>;
  from: string[];
  into: string[];
  tags: string[];
  category: ItemCategory;
  /** Items no longer in the game: the last patch they were in (for the icon). */
  version?: string;
  /** Items no longer in the game: the id in that patch (`id` is made unique). */
  raw?: string;
}

function categoryOf(i: DDItem, data?: Record<string, DDItem>): ItemCategory {
  // Wards: the trinkets and the Control Ward (a consumable in the files).
  if (i.tags.includes("Trinket") || (i.tags.includes("Consumable") && i.tags.includes("Vision"))) return "trinket";
  if (i.tags.includes("Consumable") || i.consumed) return "consumable";
  // Upgraded boots (e.g. Gunmetal Greaves) don't carry the Boots tag themselves.
  if (i.tags.includes("Boots") || i.from?.some((f) => data?.[f]?.tags.includes("Boots"))) return "boots";
  // The support quest line (World Atlas and its upgrades). Stormsurge also
  // carries GoldPer in Data Dragon; the support items all have Vision too.
  if (i.tags.includes("GoldPer") && i.tags.includes("Vision")) return "support";
  const into = i.into?.length ?? 0;
  const from = i.from?.length ?? 0;
  if (!from && (i.tags.includes("Lane") || i.tags.includes("Jungle")) && i.gold.total <= 500 && !into) return "starter";
  if (!from) return "basic";
  if (into) return "epic";
  return "legendary";
}

export function sumStats(lines: StatLine[]): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const l of lines) if (l.key) out[l.key] = (out[l.key] ?? 0) + l.value;
  return out;
}

export function toItem(id: string, i: DDItem, data?: Record<string, DDItem>): Item {
  const stats = parseStats(i.description);
  return {
    id,
    name: decode(i.name),
    plaintext: decode(i.plaintext ?? ""),
    description: i.description,
    search: fold(`${i.name} ${i.colloq ?? ""}`),
    gold: { total: i.gold.total, base: i.gold.base, sell: i.gold.sell },
    stats,
    totals: sumStats(stats),
    from: i.from ?? [],
    into: i.into ?? [],
    tags: i.tags,
    category: categoryOf(i, data),
  };
}

/**
 * Items you can buy on a map, one per name. Map variants of the same item
 * (e.g. 3003 and 323003) keep the shortest id.
 */
/** A shop's items (see shopFilter in modeItems.ts for which ids a shop has), one per name. */
export function shopItems(data: Record<string, DDItem>, keep: (id: string, item: DDItem) => boolean): Item[] {
  const byName = new Map<string, Item>();
  for (const [id, i] of Object.entries(data)) {
    if (!keep(id, i)) continue;
    const item = toItem(id, i, data);
    const prev = byName.get(item.name);
    if (!prev || id.length < prev.id.length) byName.set(item.name, item);
  }
  return [...byName.values()].sort((a, b) => a.gold.total - b.gold.total || a.name.localeCompare(b.name));
}

/** Every item in a file by id (for recipes and builds), shaped like the catalog. */
export function allItems(data: Record<string, DDItem>): Map<string, Item> {
  return new Map(Object.entries(data).map(([id, i]) => [id, toItem(id, i, data)]));
}

/* ------------------------------------------------------------------ */
/* Gold value                                                          */
/* ------------------------------------------------------------------ */

// What one point of a stat costs, from the basic item that sells only that
// stat (or that stat plus ones already priced). Computed from the current
// patch so it follows price changes.
const GOLD_SOURCES: { key: StatKey; id: string }[] = [
  { key: "ad", id: "1036" },
  { key: "ap", id: "1052" },
  { key: "hp", id: "1028" },
  { key: "armor", id: "1029" },
  { key: "mr", id: "1033" },
  { key: "as", id: "1042" },
  { key: "mana", id: "1027" },
  { key: "crit", id: "1018" },
  { key: "ms", id: "1001" },
  { key: "hpRegen", id: "1006" },
  { key: "manaRegen", id: "1004" },
  { key: "ah", id: "2022" },
  { key: "lethality", id: "3134" },
  { key: "armorPen", id: "3035" },
  { key: "magicPen", id: "4630" },
  { key: "hsp", id: "3114" },
  { key: "msPct", id: "3113" },
  { key: "lifesteal", id: "1053" },
];

export function goldValues(byId: Map<string, Item>): Partial<Record<StatKey, number>> {
  const value: Partial<Record<StatKey, number>> = {};
  for (const { key, id } of GOLD_SOURCES) {
    const item = byId.get(id);
    const own = item?.totals[key];
    if (!item || !own) continue;
    // Take off the stats that are already priced.
    let rest = item.gold.total;
    for (const [k, v] of Object.entries(item.totals) as [StatKey, number][]) if (k !== key && value[k] !== undefined) rest -= value[k]! * v;
    if (rest > 0) value[key] = rest / own;
  }
  return value;
}

/** Gold worth of a set of stats, and how much of it could be priced. */
export function goldWorth(totals: Partial<Record<StatKey, number>>, values: Partial<Record<StatKey, number>>): number {
  let sum = 0;
  for (const [k, v] of Object.entries(totals) as [StatKey, number][]) if (values[k] !== undefined) sum += values[k]! * v;
  return sum;
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

export type ItemChange =
  | { kind: "added" }
  | { kind: "removed" }
  | { kind: "renamed"; from: string; to: string }
  | { kind: "gold"; from: number; to: number }
  | { kind: "stat"; label: string; key: StatKey | null; from: number | null; to: number | null }
  | { kind: "recipe"; from: string[]; to: string[] }
  | { kind: "text"; from: string; to: string };

export interface PatchChanges {
  version: string;
  /** The patch it is compared with. */
  older?: string;
  changes: ItemChange[];
}

/** Plain text of the passive/active part, one line per <br>. */
export function bodyText(description: string): string {
  return decode(
    descriptionBody(description)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li>/gi, "\n• ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .replace(UNFILLED, "$1?");
}

/**
 * Data Dragon writes a calculated value it can't fill as a bare 0 ("blocks 0
 * magic damage", "(0 s)"). Only the current patch's game file has the real
 * numbers, so in texts compared across patches they read "?".
 */
const UNFILLED = /(^|[^\d.,%+\-−])0(?![\d.,%])/g;

function statKeyOf(l: StatLine) {
  return l.key ?? l.text.replace(/[-+]?%?\d+(?:[.,]\d+)?%?/g, "#");
}

/** What changed for one item from one version to the next (older → newer). */
export function diffItem(older: DDItem | undefined, newer: DDItem | undefined): ItemChange[] {
  if (!older && !newer) return [];
  if (!older) return [{ kind: "added" }];
  if (!newer) return [{ kind: "removed" }];
  const out: ItemChange[] = [];
  if (decode(older.name) !== decode(newer.name)) out.push({ kind: "renamed", from: decode(older.name), to: decode(newer.name) });
  if (older.gold.total !== newer.gold.total) out.push({ kind: "gold", from: older.gold.total, to: newer.gold.total });
  const a = parseStats(older.description);
  const b = parseStats(newer.description);
  const keys = new Map<string, { label: string; key: StatKey | null; from: number | null; to: number | null }>();
  for (const l of a) keys.set(statKeyOf(l), { label: l.text, key: l.key, from: l.value, to: null });
  for (const l of b) {
    const k = statKeyOf(l);
    const e = keys.get(k);
    if (e) {
      e.to = l.value;
      e.label = l.text;
    } else keys.set(k, { label: l.text, key: l.key, from: null, to: l.value });
  }
  for (const e of keys.values()) if (e.from !== e.to) out.push({ kind: "stat", ...e });
  const ra = [...(older.from ?? [])].sort().join(",");
  const rb = [...(newer.from ?? [])].sort().join(",");
  if (ra !== rb) out.push({ kind: "recipe", from: older.from ?? [], to: newer.from ?? [] });
  const ta = bodyText(older.description);
  const tb = bodyText(newer.description);
  if (ta !== tb) out.push({ kind: "text", from: ta, to: tb });
  return out;
}

/** Word-level diff for showing text changes: equal / removed / added runs. */
export function wordDiff(a: string, b: string): { type: "same" | "del" | "add"; text: string }[] {
  const x = a.split(/(\s+)/);
  const y = b.split(/(\s+)/);
  // LCS table; item texts are short (a few hundred words at most).
  const n = x.length;
  const m = y.length;
  if (n * m > 400_000) return [{ type: "del", text: a }, { type: "add", text: b }];
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: { type: "same" | "del" | "add"; text: string }[] = [];
  const push = (type: "same" | "del" | "add", text: string) => {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += text;
    else out.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push("same", x[i]!);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) push("del", x[i++]!);
    else push("add", y[j++]!);
  }
  while (i < n) push("del", x[i++]!);
  while (j < m) push("add", y[j++]!);
  return groupChanges(out);
}

/**
 * One removed run and one added run between unchanged text. A tiny unchanged
 * bit between two changes (a space, "ve", a number sign) joins the change, so
 * "Son 3 saniye" → "Yakın zamanda" reads as two phrases, not a word salad.
 */
function groupChanges(parts: { type: "same" | "del" | "add"; text: string }[]) {
  const res: typeof parts = [];
  let del = "";
  let add = "";
  const emit = (type: "same" | "del" | "add", text: string) => {
    const last = res[res.length - 1];
    if (last && last.type === type) last.text += text;
    else res.push({ type, text });
  };
  const flush = () => {
    if (del) emit("del", del);
    if (add) emit("add", add);
    del = add = "";
  };
  parts.forEach((p, k) => {
    if (p.type === "del") del += p.text;
    else if (p.type === "add") add += p.text;
    else if ((del || add) && k < parts.length - 1 && p.text.replace(/\s+/g, "").length <= 2 && !p.text.includes("\n")) {
      del += p.text;
      add += p.text;
    } else {
      flush();
      emit("same", p.text);
    }
  });
  flush();
  return res;
}

/** Mode-specific 6-digit copies (Arena 22xxxx, ARAM 32xxxx) fall back to their 4-digit base item in older patches. */
function pickItem(data: Record<string, DDItem>, id: string): DDItem | undefined {
  if (data[id]) return data[id];
  if (id.length === 6) {
    const base = String(Number(id) % 10000);
    if (base !== "0" && data[base]) return data[base];
  }
  return undefined;
}

/**
 * Changes to one item across versions (newest first). `versions` are Data
 * Dragon versions newest first; the oldest one is only compared against.
 */
export async function itemHistory(id: string, versions: string[], locale: string, onProgress?: (done: number) => void): Promise<PatchChanges[]> {
  let done = 0;
  const files = await Promise.all(
    versions.map((v) =>
      loadItems(v, locale)
        .catch(() => (locale === "en_US" ? null : loadItems(v, "en_US").catch(() => null)))
        .finally(() => onProgress?.(++done)),
    ),
  );
  const loaded: { version: string; data: Record<string, DDItem> }[] = [];
  for (let k = 0; k < versions.length; k++) {
    const data = files[k];
    if (data) loaded.push({ version: versions[k]!, data });
  }
  const out: PatchChanges[] = [];
  for (let k = 0; k < loaded.length - 1; k++) {
    const newer = loaded[k]!;
    const older = loaded[k + 1]!;
    const changes = diffItem(pickItem(older.data, id), pickItem(newer.data, id));
    if (changes.length) out.push({ version: newer.version, older: older.version, changes });
  }
  return out;
}

/** Every item that changed between two versions, newest-file names. */
export function diffAll(older: Record<string, DDItem>, newer: Record<string, DDItem>, keep: (id: string, item: DDItem) => boolean): { id: string; name: string; changes: ItemChange[] }[] {
  const ids = new Set([...Object.keys(older), ...Object.keys(newer)]);
  const out: { id: string; name: string; changes: ItemChange[] }[] = [];
  for (const id of ids) {
    const a = older[id];
    const b = newer[id];
    const shown = (i: DDItem | undefined) => !!i && keep(id, i);
    if (!shown(a) && !shown(b)) continue;
    const changes = diffItem(shown(a) ? a : undefined, shown(b) ? b : undefined);
    if (changes.length) out.push({ id, name: decode((b ?? a)!.name), changes });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name));
}
