// Custom item sets (the in-game shop's), as the client's Collection › Items keeps them
// (rcp-fe-lol-collections, item-sets): the list on the server, changes to one set, the item
// grid's filters and sorts, and the text a set is shared as. Changes return a new set; nothing
// is sent until it is saved.
import { lcu } from "./lcu";

export interface ItemSetItem {
  id: string;
  count: number;
}

export interface ItemSetBlock {
  type: string;
  items: ItemSetItem[];
  hideIfSummonerSpell?: string;
  showIfSummonerSpell?: string;
}

export interface ItemSet {
  uid: string;
  title: string;
  type: string;
  map: string;
  mode: string;
  sortrank: number;
  startedFrom?: string;
  /** None: every champion, every map. */
  associatedChampions: number[];
  associatedMaps: number[];
  /** Which of the six item slots an item goes to when bought. */
  preferredItemSlots: { id: string; preferredItemSlot: number }[];
  blocks: ItemSetBlock[];
}

export interface ItemSetsDoc {
  accountId: number;
  timestamp: number;
  itemSets: ItemSet[];
}

/** The client's limits (the platform config can change the number of sets and blocks). */
export const MAX_SETS = 20;
export const MAX_BLOCKS = 20;
export const MAX_BLOCK_ITEMS = 300;
export const MAX_TITLE = 75;
/** An imported file, in bytes. */
export const MAX_IMPORT = 1048576;
/** Summoner's Rift and Howling Abyss. */
export const SET_MAPS = [11, 12] as const;

/* ---------------------------------------------------------------- */
/* On the server                                                     */
/* ---------------------------------------------------------------- */

export const itemSetsPath = (summonerId: number) => `/lol-item-sets/v1/item-sets/${summonerId}/sets`;

/**
 * Changes the list on the server. It is read again first, so a set written elsewhere meanwhile
 * (the client, automatic item sets) isn't lost.
 */
export async function changeItemSets(summonerId: number, change: (sets: ItemSet[]) => ItemSet[]): Promise<void> {
  const path = itemSetsPath(summonerId);
  const doc = await lcu.get<ItemSetsDoc>(path);
  await lcu.put(path, { ...doc, timestamp: Date.now(), itemSets: change(doc.itemSets ?? []) });
}

/* ---------------------------------------------------------------- */
/* Sets                                                              */
/* ---------------------------------------------------------------- */

/** `title`, or "title (1)", "title (2)"… when another set has it. */
export function freeTitle(sets: ItemSet[], title: string, uid?: string): string {
  const base = title.replace(/\s\([0-9]+\)$/, "");
  const taken = (name: string) => sets.some((s) => s.title === name && s.uid !== uid);
  if (!taken(title)) return title;
  let name = base;
  for (let n = 1; taken(name); n++) name = `${base} (${n})`;
  return name;
}

export function newItemSet(title: string): ItemSet {
  return {
    uid: crypto.randomUUID(),
    title,
    type: "custom",
    map: "any",
    mode: "any",
    sortrank: 0,
    startedFrom: "blank",
    associatedChampions: [],
    associatedMaps: [...SET_MAPS],
    preferredItemSlots: [],
    blocks: [],
  };
}

/** A player's items from a match, as a set for their champion on that map (the client's "Import Item Set"). */
export function playerItemSet(title: string, block: string, items: number[], mapId: number, championId: number): ItemSet {
  const count = new Map<number, number>();
  for (const id of items) if (id > 0) count.set(id, (count.get(id) ?? 0) + 1);
  const set: ItemSet = { ...newItemSet(title.slice(0, MAX_TITLE)), associatedMaps: [mapId], associatedChampions: [championId] };
  return addBlock(set, block, [...count].map(([id, n]) => ({ id: String(id), count: n })));
}

export const onMap = (set: Pick<ItemSet, "associatedMaps">, map: number) => set.associatedMaps.length === 0 || set.associatedMaps.includes(map);

/** A map on or off. None chosen means every map, as in the client. */
export function toggleMap(set: ItemSet, map: number): ItemSet {
  const now = set.associatedMaps.length ? set.associatedMaps : [...SET_MAPS];
  return { ...set, associatedMaps: now.includes(map) ? now.filter((m) => m !== map) : [...now, map] };
}

export function toggleChampion(set: ItemSet, id: number): ItemSet {
  const now = set.associatedChampions;
  return { ...set, associatedChampions: now.includes(id) ? now.filter((c) => c !== id) : [...now, id] };
}

/* Blocks ---------------------------------------------------------- */

const withBlocks = (set: ItemSet, blocks: ItemSetBlock[]): ItemSet => {
  // An item that left every block gives its slot back.
  const ids = new Set(blocks.flatMap((b) => b.items.map((i) => i.id)));
  return { ...set, blocks, preferredItemSlots: (set.preferredItemSlots ?? []).filter((p) => ids.has(p.id)) };
};

export function addBlock(set: ItemSet, name: string, items: ItemSetItem[] = []): ItemSet {
  return withBlocks(set, [...set.blocks, { type: name, items, hideIfSummonerSpell: "", showIfSummonerSpell: "" }]);
}

export function removeBlock(set: ItemSet, block: number): ItemSet {
  return withBlocks(set, set.blocks.filter((_, i) => i !== block));
}

export function renameBlock(set: ItemSet, block: number, name: string): ItemSet {
  return { ...set, blocks: set.blocks.map((b, i) => (i === block ? { ...b, type: name } : b)) };
}

/** A block one place up (-1) or down (1). */
export function moveBlock(set: ItemSet, block: number, by: -1 | 1): ItemSet {
  const to = block + by;
  if (to < 0 || to >= set.blocks.length) return set;
  const blocks = [...set.blocks];
  [blocks[block], blocks[to]] = [blocks[to]!, blocks[block]!];
  return { ...set, blocks };
}

/** Puts an item in a block, at `at` or at the end. A full block stays as it is. */
export function addItem(set: ItemSet, block: number, item: ItemSetItem, at?: number): ItemSet {
  const b = set.blocks[block];
  if (!b || b.items.length >= MAX_BLOCK_ITEMS) return set;
  const items = [...b.items];
  items.splice(at ?? items.length, 0, item);
  return { ...set, blocks: set.blocks.map((x, i) => (i === block ? { ...x, items } : x)) };
}

export function removeItem(set: ItemSet, block: number, index: number): ItemSet {
  return withBlocks(set, set.blocks.map((b, i) => (i === block ? { ...b, items: b.items.filter((_, n) => n !== index) } : b)));
}

/** Moves an item before place `at` of a block (its places as they are before the move). */
export function moveItem(set: ItemSet, from: { block: number; index: number }, to: { block: number; at: number }): ItemSet {
  const item = set.blocks[from.block]?.items[from.index];
  const target = set.blocks[to.block];
  if (!item || !target) return set;
  const same = from.block === to.block;
  if (same && (to.at === from.index || to.at === from.index + 1)) return set;
  if (!same && target.items.length >= MAX_BLOCK_ITEMS) return set;
  const at = same && to.at > from.index ? to.at - 1 : to.at;
  const blocks = set.blocks.map((b) => ({ ...b, items: [...b.items] }));
  blocks[from.block]!.items.splice(from.index, 1);
  blocks[to.block]!.items.splice(at, 0, item);
  return { ...set, blocks };
}

/** Changes a stack by one: at most `max`; at 1, one less takes the item out. */
export function changeCount(set: ItemSet, block: number, index: number, by: -1 | 1, max: number): ItemSet {
  const item = set.blocks[block]?.items[index];
  if (!item) return set;
  const count = item.count + by;
  if (count < 1) return removeItem(set, block, index);
  if (count > max) return set;
  return { ...set, blocks: set.blocks.map((b, i) => (i === block ? { ...b, items: b.items.map((x, n) => (n === index ? { ...x, count } : x)) } : b)) };
}

export const slotOf = (set: ItemSet, id: string): number | null => set.preferredItemSlots?.find((p) => p.id === id)?.preferredItemSlot ?? null;

/** The slot an item goes to when bought; null for none. */
export function setSlot(set: ItemSet, id: string, slot: number | null): ItemSet {
  const rest = (set.preferredItemSlots ?? []).filter((p) => p.id !== id);
  return { ...set, preferredItemSlots: slot === null ? rest : [...rest, { id, preferredItemSlot: slot }] };
}

/* ---------------------------------------------------------------- */
/* Sharing                                                           */
/* ---------------------------------------------------------------- */

/** The client's share text: only what makes the set, no ids. */
export function exportSets(sets: ItemSet[]): string {
  const out = sets.map((s) => ({
    title: s.title,
    associatedMaps: s.associatedMaps,
    associatedChampions: s.associatedChampions,
    blocks: s.blocks.map((b) => ({ items: b.items.map(({ id, count }) => ({ id, count })), type: b.type })),
  }));
  return JSON.stringify(out.length === 1 ? out[0] : out);
}

const ints = (v: unknown): number[] | null => (Array.isArray(v) && v.every((x) => Number.isInteger(x)) ? (v as number[]) : null);

function readSet(v: unknown): Omit<ItemSet, "uid"> | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  const champions = ints(s.associatedChampions);
  const maps = ints(s.associatedMaps);
  if (typeof s.title !== "string" || !champions || !maps || !Array.isArray(s.blocks)) return null;
  const blocks: ItemSetBlock[] = [];
  for (const b of s.blocks as { type?: unknown; items?: unknown }[]) {
    if (!b || typeof b.type !== "string" || !Array.isArray(b.items)) return null;
    const items: ItemSetItem[] = [];
    for (const i of b.items as { id?: unknown; count?: unknown }[]) {
      // The client writes ids as text; some sites write numbers.
      const id = String(i?.id ?? "");
      if (!/^\d+$/.test(id)) return null;
      items.push({ id, count: Number.isInteger(i.count) && (i.count as number) > 0 ? (i.count as number) : 1 });
    }
    blocks.push({ type: b.type.slice(0, MAX_TITLE), items: items.slice(0, MAX_BLOCK_ITEMS), hideIfSummonerSpell: "", showIfSummonerSpell: "" });
  }
  const { uid: _uid, ...blank } = newItemSet(s.title.slice(0, MAX_TITLE));
  return { ...blank, associatedChampions: champions, associatedMaps: maps, blocks: blocks.slice(0, MAX_BLOCKS) };
}

/** The sets in a shared text: one set, a list of them, or the client's whole file. Anything else: none. */
export function importSets(text: string): Omit<ItemSet, "uid">[] {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return [];
  }
  const inner = (v as { itemSets?: unknown } | null)?.itemSets;
  const list = Array.isArray(v) ? v : Array.isArray(inner) ? inner : [v];
  return list.map(readSet).filter((s): s is Omit<ItemSet, "uid"> => s !== null);
}

/** The list with imported sets at its end, each with an id and a name of its own. */
export function appendSets(sets: ItemSet[], added: ItemSet[]): ItemSet[] {
  const out = [...sets];
  for (const s of added) out.push({ ...s, title: freeTitle(out, s.title, s.uid) });
  return out;
}

/* ---------------------------------------------------------------- */
/* The items to choose from                                          */
/* ---------------------------------------------------------------- */

/** A row of the client's items.json. */
export interface ClientItem {
  id: number;
  name: string;
  description: string;
  active: boolean;
  inStore: boolean;
  from: number[];
  to: number[];
  categories: string[];
  maxStacks: number;
  requiredChampion: string;
  requiredAlly: string;
  isEnchantment?: boolean;
  priceTotal: number;
  displayInItemSets: boolean;
  iconPath: string;
}

/** In the grid; what isn't was removed from the game or can't be bought. */
export const isListed = (i: ClientItem) => i.displayInItemSets && i.inStore && !i.isEnchantment;
export const isTrinket = (i: ClientItem) => i.categories.includes("Trinket");

/** The client's filters, in its order; a filter lets in an item with any of its categories. */
export const ITEM_FILTERS: { id: string; categories: string[] }[] = [
  { id: "Damage", categories: ["Damage"] },
  { id: "CriticalStrike", categories: ["CriticalStrike"] },
  { id: "AttackSpeed", categories: ["AttackSpeed"] },
  { id: "OnHit", categories: ["OnHit"] },
  { id: "ArmorPenetration", categories: ["ArmorPenetration"] },
  { id: "SpellDamage", categories: ["SpellDamage"] },
  { id: "Mana", categories: ["Mana", "ManaRegen"] },
  { id: "MagicPenetration", categories: ["MagicPenetration"] },
  { id: "Health", categories: ["Health", "HealthRegen"] },
  { id: "Armor", categories: ["Armor"] },
  { id: "SpellBlock", categories: ["SpellBlock"] },
  { id: "AbilityHaste", categories: ["CooldownReduction", "AbilityHaste"] },
  { id: "Movement", categories: ["Boots", "NonbootsMovement"] },
  { id: "LifeSteal", categories: ["LifeSteal", "SpellVamp"] },
];

export type ItemSort = "gold_asc" | "gold_desc" | "name_asc" | "name_desc";

/** The grid's items: every filter that is on must fit; the text is looked for in names and descriptions. */
export function gridItems(items: ClientItem[], opts: { query: string; filters: string[]; sort: ItemSort; locale: string }): ClientItem[] {
  const q = opts.query.trim().toLocaleLowerCase(opts.locale);
  const on = ITEM_FILTERS.filter((f) => opts.filters.includes(f.id));
  const found = items.filter(
    (i) =>
      isListed(i) &&
      on.every((f) => f.categories.some((c) => i.categories.includes(c))) &&
      (!q || i.name.toLocaleLowerCase(opts.locale).includes(q) || i.description.replace(/<[^>]+>/g, " ").toLocaleLowerCase(opts.locale).includes(q)),
  );
  const [field, dir] = opts.sort.split("_") as ["gold" | "name", "asc" | "desc"];
  const sign = dir === "desc" ? -1 : 1;
  return found.sort((a, b) => sign * (field === "gold" ? a.priceTotal - b.priceTotal : a.name.localeCompare(b.name, opts.locale)) || a.id - b.id);
}

/** The key of an item slot from the game's settings, e.g. "[1]" or "[Shift][q],[<Unbound>]" → "1", "Q". */
export function slotKey(binding: string | undefined, slot: number): string {
  // The first binding; its last key.
  const keys = [...(binding?.split(",")[0] ?? "").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!);
  const key = keys[keys.length - 1];
  if (!key || key === "<Unbound>") return String([1, 2, 3, 5, 6, 7][slot]);
  return key.replace(/^Button /, "MB");
}
