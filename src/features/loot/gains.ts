// What a craft gave, from the client's answer and the loot list before and after it.
import { HIDDEN_LOOT_IDS } from "@/lib/lootNames";
import type { LootItem } from "@/lib/types";
import type { CraftResult } from "./api";
import { isHiddenLoot } from "./names";

/** One thing a craft gave, and how many. */
export interface Gain {
  item: LootItem;
  count: number;
  /** It went straight to the account (an icon, an emote), not to the loot list. */
  redeemed?: boolean;
  /** A milestone's store item: it went to the collection. */
  collection?: boolean;
}

/**
 * The response's added and redeemed items come first (redeemed ones, like icons that go straight
 * to the account, never show up in the loot list); then anything whose count went up between the
 * two loot lists, because some recipes (a single chest, icon bundles) report little or nothing.
 */
export function gainsOf(res: CraftResult | null | undefined, before: LootItem[] | null, after: LootItem[] | null): Gain[] {
  const out = new Map<string, Gain>();
  const afterById = new Map((after ?? []).map((i) => [i.lootId, i]));
  const add = (raw: Partial<LootItem> | undefined, count: number, redeemed?: boolean) => {
    const id = raw?.lootId || raw?.lootName;
    if (!id || count <= 0 || HIDDEN_LOOT_IDS.has(id)) return;
    const full = { ...(afterById.get(id) ?? {}), ...raw, lootId: id } as LootItem;
    if (!full.tilePath) full.tilePath = afterById.get(id)?.tilePath ?? "";
    const prev = out.get(id);
    out.set(id, { item: full, count: (prev?.count ?? 0) + count, ...(redeemed || prev?.redeemed ? { redeemed: true } : {}) });
  };
  for (const a of res?.added ?? []) add(a.playerLoot, a.deltaCount ?? 1);
  for (const a of res?.redeemed ?? []) add(a.playerLoot, Math.abs(a.deltaCount ?? 1) || 1, true);
  if (before && after) {
    const was = new Map(before.map((i) => [i.lootId, i.count]));
    for (const i of after) {
      if (isHiddenLoot(i)) continue;
      const delta = i.count - (was.get(i.lootId) ?? 0);
      if (delta > 0 && !out.has(i.lootId)) out.set(i.lootId, { item: i, count: delta });
    }
  }
  return [...out.values()];
}
