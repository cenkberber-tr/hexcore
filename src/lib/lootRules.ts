// The client's loot rules (rcp-fe-lol-loot, patch 16.24), apart from any screen: how a recipe's
// slots fill, how many times it can be crafted, the list's order, what a chest can hold, which
// shards Multi-Disenchant proposes, and how far a loot milestone track is.
import type { LootItem, LootRecipe } from "@/lib/types";

/* ---------------------------------------------------------------- */
/* Order                                                             */
/* ---------------------------------------------------------------- */

const TYPE_ORDER = ["CHAMPION", "CHAMPION_RENTAL", "SKIN", "SKIN_RENTAL", "WARDSKIN", "WARDSKIN_RENTAL", "SUMMONERICON", "CHEST", "CHROMA", "CHROMA_RENTAL", "CURRENCY", "MATERIAL", "CHAMPION_TOKEN"];
const RARITY_ORDER = ["rarity_epic", "rarity_legendary", "rarity_mythic", "rarity_ultimate"];
const REDEEM_ORDER = ["NOT_UPGRADE", "NOT_REDEEMABLE_RENTAL", "NOT_REDEEMABLE", "ALREADY_OWNED", "CHAMPION_NOT_OWNED", "ALREADY_RENTED", "REDEEMABLE_RENTAL", "REDEEMABLE"];

export type LootSort = "alpha" | "value" | "rarity" | "champion" | "redeemable" | "selected" | "count";

const tagsOf = (i: Pick<LootItem, "tags">) => (i.tags ?? "").toLowerCase().split(",").filter(Boolean);
/** The item's rarity tag ("rarity_epic"), or null. */
export const rarityTagOf = (i: Pick<LootItem, "tags">): string | null => tagsOf(i).find((x) => RARITY_ORDER.includes(x)) ?? null;

export interface SortTools {
  name: (i: LootItem) => string;
  /** The champion a champion or skin item belongs to; "" when there is none. */
  champion?: (i: LootItem) => string;
  /** How many of an item are picked now (Multi-Disenchant). */
  selected?: (i: LootItem) => number;
}

/** Mythic Essence comes first whatever the order, as the client pins it. */
export function sortLoot(items: readonly LootItem[], sort: LootSort, { name, champion, selected }: SortTools): LootItem[] {
  const byType = (a: LootItem, b: LootItem) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || name(a).localeCompare(name(b), "tr");
  const key: Record<LootSort, (a: LootItem, b: LootItem) => number> = {
    alpha: (a, b) => name(a).localeCompare(name(b), "tr"),
    value: (a, b) => b.value - a.value,
    rarity: (a, b) => RARITY_ORDER.indexOf(rarityTagOf(b) ?? "") - RARITY_ORDER.indexOf(rarityTagOf(a) ?? ""),
    champion: (a, b) => (champion?.(a) || "\uffff").localeCompare(champion?.(b) || "\uffff", "tr"),
    redeemable: (a, b) => REDEEM_ORDER.indexOf(b.redeemableStatus ?? "") - REDEEM_ORDER.indexOf(a.redeemableStatus ?? ""),
    selected: (a, b) => (selected?.(b) ?? 0) - (selected?.(a) ?? 0),
    count: (a, b) => b.count - a.count,
  };
  const pinned = (i: LootItem) => Number(i.lootId === "CURRENCY_mythic");
  return [...items].sort((a, b) => pinned(b) - pinned(a) || key[sort](a, b) || byType(a, b));
}

/* ---------------------------------------------------------------- */
/* Recipes                                                           */
/* ---------------------------------------------------------------- */

export interface SlotFill {
  /** How many the recipe takes. */
  quantity: number;
  /** What may go in; more than one means the player chooses. */
  candidates: string[];
  /** What is in it, or null while it is empty. */
  lootId: string | null;
  /** How many of it are left for this slot. */
  have: number;
}

/**
 * The recipe's slots, filled as the client fills them: the opened item takes the first slot that
 * accepts it, a slot with one candidate fills itself, any other waits for the player's choice.
 * The client lists only what the player owns, so an empty list means none is owned.
 */
export function fillSlots(recipe: LootRecipe, item: LootItem, inventory: ReadonlyMap<string, LootItem>, chosen: Readonly<Record<number, string>> = {}): SlotFill[] {
  const listed = recipe.slots.some((s) => s.lootIds.includes(item.lootId));
  let placed = false;
  const used = new Map<string, number>();
  return recipe.slots.map((slot, n) => {
    let lootId: string | null = null;
    if (!placed && slot.lootIds.includes(item.lootId)) {
      lootId = item.lootId;
      placed = true;
    } else if (!placed && !listed && slot.lootIds.length === 0 && item.count > 0) {
      // The opened item is owned but the client's list left its own slot empty.
      lootId = item.lootId;
      placed = true;
    } else if (chosen[n] && slot.lootIds.includes(chosen[n]!)) lootId = chosen[n]!;
    else if (slot.lootIds.length === 1) lootId = slot.lootIds[0]!;
    const taken = lootId ? (used.get(lootId) ?? 0) : 0;
    const have = lootId ? Math.max(0, (inventory.get(lootId)?.count ?? 0) - taken) : 0;
    if (lootId) used.set(lootId, taken + slot.quantity);
    return { quantity: slot.quantity, candidates: slot.lootIds, lootId, have };
  });
}

/** How many times the filled recipe can be crafted now. */
export function craftCount(fills: readonly SlotFill[]): number {
  if (!fills.length) return 0;
  // The same item in two slots is shared between the repeats.
  const need = new Map<string, number>();
  const have = new Map<string, number>();
  for (const f of fills) {
    if (!f.lootId || f.quantity <= 0) return 0;
    if (!have.has(f.lootId)) have.set(f.lootId, f.have);
    need.set(f.lootId, (need.get(f.lootId) ?? 0) + f.quantity);
  }
  return Math.min(...[...need].map(([id, q]) => Math.floor((have.get(id) ?? 0) / q)));
}

/** How full the crafter's meter is, 0 to 1: the mean of its slots. */
export function fillShare(fills: readonly SlotFill[]): number {
  if (!fills.length) return 0;
  return fills.reduce((sum, f) => sum + (f.quantity > 0 ? Math.min(f.have / f.quantity, 1) : 0), 0) / fills.length;
}

/** The item ids sent with the craft, one per slot. */
export const craftBody = (fills: readonly SlotFill[]): string[] => fills.flatMap((f) => (f.lootId ? [f.lootId] : []));

/** Chests the client opens one at a time (their reward is a choice or a single set). */
const SINGLE_ONLY = [
  "CHEST_222_OPEN", "CHEST_clash_", "CHEST_3330",
  ...[336, 361, 367, 368, 369, 370, 371, 372, 373, 379, 396, 460, 496, 518, 535, 541, 542, 545, 546, 563, 584, 585, 601, 603, 604, 611, 616, 634, 637, 638, 639, 640, 641, 642, 643, 644, 648, 649, 650, 659, 661].map((n) => `CHEST_${n}`),
];
const OPEN_AT_ONCE = 10;

/** The second open button's number ("Open 10"): up to ten, 0 when there is no such button. */
export function openMultiple(recipe: Pick<LootRecipe, "recipeName" | "singleOpen">, count: number): number {
  if (recipe.singleOpen || SINGLE_ONLY.some((x) => recipe.recipeName.includes(x))) return 0;
  return count > 1 ? Math.min(count, OPEN_AT_ONCE) : 0;
}

/** Which screen a recipe opens. */
export const screenOf = (recipe: Pick<LootRecipe, "type">): "open" | "reroll" | "disenchant" | "meter" =>
  recipe.type === "OPEN" ? "open" : recipe.type === "REROLL" ? "reroll" : recipe.type === "DISENCHANT" ? "disenchant" : "meter";

/** Why a recipe can't run now, worst first. */
export type Blocker =
  | { kind: "owned" }
  | { kind: "champion" }
  | { kind: "missing"; lootId: string; short: number }
  | { kind: "empty" };

export function blockerOf(recipe: LootRecipe, item: LootItem, fills: readonly SlotFill[]): Blocker | null {
  const unlocks = recipe.type === "UPGRADE" || recipe.type === "REDEEM";
  if (unlocks && item.redeemableStatus === "CHAMPION_NOT_OWNED") return { kind: "champion" };
  if (unlocks && (item.itemStatus === "OWNED" || item.redeemableStatus === "ALREADY_OWNED")) return { kind: "owned" };
  for (const f of fills) if (f.lootId && f.have < f.quantity) return { kind: "missing", lootId: f.lootId, short: f.quantity - f.have };
  // A slot with several candidates is chosen in the crafter; one with none can't be filled.
  return fills.some((f) => !f.lootId && f.candidates.length === 0) ? { kind: "empty" } : null;
}

/* ---------------------------------------------------------------- */
/* What a chest holds                                                */
/* ---------------------------------------------------------------- */

/** /lol-loot/v1/loot-odds/{recipe} */
export interface OddsNode {
  label: string;
  lootId: string;
  dropRate: number;
  quantity: number;
  lootOrder: number;
  query?: string;
  children: OddsNode[];
}
export interface LootOdds {
  recipeName: string;
  guaranteedToContain: OddsNode[];
  chanceToContain: OddsNode[];
  hasPityRules?: boolean;
  checksOwnership?: boolean;
}

export interface ContentRow {
  label: string;
  quantity: number;
  /** 0 to 1; 1 is always. */
  chance: number;
  /** Children: "one" of them comes out, or "all" of them do. */
  pick: "one" | "all";
  children: ContentRow[];
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase("tr") === b.trim().toLocaleLowerCase("tr");

/** One node as a row: chains with a single, same-named child are folded, as they say nothing new. */
function rowOf(n: OddsNode): ContentRow {
  const children = [...n.children].sort((a, b) => a.lootOrder - b.lootOrder).map(rowOf);
  // Every child certain: a bundle. Otherwise the children share one draw.
  const pick = children.every((c) => c.chance >= 1) ? "all" : "one";
  const only = children.length === 1 ? children[0]! : null;
  if (only && only.chance >= 1 && same(only.label, n.label)) return { ...only, chance: n.dropRate, quantity: n.quantity * only.quantity };
  return { label: n.label, quantity: n.quantity, chance: n.dropRate, pick, children };
}

export function contentsOf(odds: LootOdds): { always: ContentRow[]; maybe: ContentRow[] } {
  const rows = (list: OddsNode[]) => [...list].sort((a, b) => a.lootOrder - b.lootOrder).map(rowOf).filter((r) => r.label.trim());
  return { always: rows(odds.guaranteedToContain ?? []), maybe: rows(odds.chanceToContain ?? []) };
}

/** 0.0268 as "2.68": up to three decimals, so the rarest never reads 0. */
export function chancePercent(chance: number): number {
  const p = chance * 100;
  return Number(p.toFixed(p < 0.1 ? 3 : 2));
}

/* ---------------------------------------------------------------- */
/* Multi-Disenchant                                                  */
/* ---------------------------------------------------------------- */

export interface MassPick {
  item: LootItem;
  quantity: number;
}
export interface MassCategory {
  id: string;
  picks: MassPick[];
}

/** What the client proposes: every shard of something owned, and all but one of each duplicate. */
export function massProposal(items: readonly LootItem[], recipeNames: ReadonlySet<string>, order: readonly string[]): MassCategory[] {
  const groups = new Map<string, MassPick[]>();
  for (const item of items) {
    if (!item.disenchantRecipeName || !recipeNames.has(item.disenchantRecipeName) || item.disenchantValue <= 0) continue;
    const quantity = item.redeemableStatus === "ALREADY_OWNED" ? item.count : item.count - 1;
    if (quantity <= 0) continue;
    groups.set(item.displayCategories, [...(groups.get(item.displayCategories) ?? []), { item, quantity }]);
  }
  const rank = (id: string) => (order.indexOf(id) + 1 || 99);
  return [...groups].map(([id, picks]) => ({ id, picks })).sort((a, b) => rank(a.id) - rank(b.id));
}

const rarityRank = (i: LootItem) => RARITY_ORDER.indexOf(rarityTagOf(i) ?? "");

/** At most `limit` shards in one go, the commonest first (so the rare ones stay the longest). */
export function limitPicks(picks: readonly MassPick[], limit: number): MassPick[] {
  let left = limit;
  const out: MassPick[] = [];
  for (const p of [...picks].sort((a, b) => rarityRank(a.item) - rarityRank(b.item) || a.item.value - b.item.value)) {
    if (left <= 0) break;
    const quantity = Math.min(p.quantity, left);
    left -= quantity;
    out.push({ item: p.item, quantity });
  }
  return out;
}

/** The picks in batches the client's limit allows, so any number can be disenchanted in one go. */
export function massBatches(picks: readonly MassPick[], limit: number): MassPick[][] {
  const out: MassPick[][] = [];
  let left = picks.filter((p) => p.quantity > 0);
  while (left.length && limit > 0) {
    const batch = limitPicks(left, limit);
    const took = new Map(batch.map((p) => [p.item.lootId, p.quantity]));
    out.push(batch);
    left = left.map((p) => ({ ...p, quantity: p.quantity - (took.get(p.item.lootId) ?? 0) })).filter((p) => p.quantity > 0);
  }
  return out;
}

/**
 * What the client disenchants many at a time, and what goes one kind at a time through the shard's
 * own recipe: things its mass recipes leave out, or everything while Riot has that switched off.
 */
export function splitMass(picks: readonly MassPick[], recipeNames: ReadonlySet<string>, massOn: boolean): { together: MassPick[]; single: MassPick[] } {
  const fits = (p: MassPick) => massOn && recipeNames.has(p.item.disenchantRecipeName);
  return { together: picks.filter(fits), single: picks.filter((p) => !fits(p) && p.quantity > 0) };
}

export const pickTotal = (picks: readonly MassPick[]) => picks.reduce((n, p) => n + p.quantity, 0);

/** Essence by kind for the picked shards. */
export function pickEssence(picks: readonly MassPick[]): [lootId: string, amount: number][] {
  const g = new Map<string, number>();
  for (const { item, quantity } of picks) g.set(item.disenchantLootName, (g.get(item.disenchantLootName) ?? 0) + item.disenchantValue * quantity);
  return [...g];
}

/** The body of POST /lol-loot/v1/craft/mass. */
export const massBody = (picks: readonly MassPick[]) => picks.map((p) => ({ recipeName: p.item.disenchantRecipeName, lootNames: [p.item.lootId], repeat: p.quantity }));

/* ---------------------------------------------------------------- */
/* Loot milestones                                                   */
/* ---------------------------------------------------------------- */

export interface MilestoneReward {
  rewardType: "LOOT_ITEM" | "STORE_CATALOG_ITEM";
  quantity: number;
  lootItem?: Partial<LootItem>;
  [key: string]: unknown;
}
export interface MilestoneTrack {
  id: string;
  milestones: { id: string; threshold: number; rewards: MilestoneReward[] }[];
  repeat?: { repeatCount: number };
  endDate?: string;
}
export interface MilestoneCounter {
  counterValue: number;
  completedLoops: number;
  readyToClaimMilestones: string[];
}
export interface TrackState {
  value: number;
  /** The last threshold: the whole circle. */
  goal: number;
  /** The next threshold not reached yet, or null at the end. */
  next: number | null;
  loops: number;
  repeats: boolean;
  steps: { id: string; threshold: number; rewards: MilestoneReward[]; state: "ahead" | "ready" | "claimed" }[];
  claimable: number;
}

export function trackState(track: MilestoneTrack, counter: MilestoneCounter): TrackState {
  const list = [...track.milestones].sort((a, b) => a.threshold - b.threshold);
  const ready = new Set(counter.readyToClaimMilestones);
  const value = counter.counterValue;
  const steps = list.map((m) => ({
    id: m.id,
    threshold: m.threshold,
    rewards: m.rewards,
    state: ready.has(m.id) ? ("ready" as const) : value >= m.threshold ? ("claimed" as const) : ("ahead" as const),
  }));
  return {
    value,
    goal: list[list.length - 1]?.threshold ?? 0,
    next: list.find((m) => m.threshold > value)?.threshold ?? null,
    loops: counter.completedLoops,
    // -1 repeats for ever; the client counts any other number of repeats down.
    repeats: (track.repeat?.repeatCount ?? 0) !== 0,
    steps,
    claimable: steps.filter((s) => s.state === "ready").length,
  };
}
