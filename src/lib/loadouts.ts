// Profile Analysis › Items and runes: what a player ends their games with, how often, and how it goes
// with it. Pure; what an item is comes from the client's item list.
import type { ClientItem } from "./itemSets";
import type { MatchGame, MatchParticipantStats } from "./types";

export interface Use {
  /** The item's, rune's or spell's id. */
  id: number;
  games: number;
  wins: number;
  winRate: number;
}
export interface PairUse extends Use {
  other: number;
}

export interface Loadouts {
  /** Games whose items a source gave, and those whose runes one gave. */
  withItems: number;
  withRunes: number;
  items: Use[];
  boots: Use[];
  /** Keystone and the second tree. */
  runes: PairUse[];
  spells: PairUse[];
}

const slots = (s: MatchParticipantStats) => [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5].filter((x): x is number => !!x && x > 0);

export type ItemKind = "boots" | "full" | null;
/** Finished items and boots; parts, wards, potions and starter items say nothing about a build. */
export function itemKind(item: ClientItem | undefined, byId: Map<number, ClientItem>): ItemKind {
  if (!item) return null;
  if (item.categories.includes("Boots")) return item.priceTotal > 500 ? "boots" : null;
  if (item.categories.includes("Consumable") || item.categories.includes("Trinket")) return null;
  // What it still builds into in the shop: boots' third step and Ornn's upgrades aside, a part.
  const on = item.to.some((id) => {
    const next = byId.get(id);
    return !!next && next.inStore && next.priceTotal > item.priceTotal;
  });
  return !on && item.from.length > 0 && item.priceTotal >= 1600 ? "full" : null;
}

class Counter {
  private by = new Map<string, PairUse>();
  add(id: number, other: number, win: boolean) {
    const key = `${id}-${other}`;
    const u = this.by.get(key) ?? { id, other, games: 0, wins: 0, winRate: 0 };
    u.games++;
    if (win) u.wins++;
    this.by.set(key, u);
  }
  list(): PairUse[] {
    return [...this.by.values()].map((u) => ({ ...u, winRate: (u.wins / u.games) * 100 })).sort((a, b) => b.games - a.games || b.winRate - a.winRate);
  }
}

const mains = new WeakMap<Map<number, ClientItem>, Map<string, number>>();
/** A mode's own copy of an item (another id, the same name) counts as the item itself: the lowest id of its name. */
function mainId(id: number, byId: Map<number, ClientItem>): number {
  let names = mains.get(byId);
  if (!names) {
    names = new Map();
    for (const i of byId.values()) names.set(i.name, Math.min(i.id, names.get(i.name) ?? i.id));
    mains.set(byId, names);
  }
  const item = byId.get(id);
  return (item?.name && names.get(item.name)) || id;
}

export function loadoutsOf(games: MatchGame[], byId: Map<number, ClientItem>): Loadouts {
  const [items, boots, runes, spells] = [new Counter(), new Counter(), new Counter(), new Counter()];
  let withItems = 0;
  let withRunes = 0;
  for (const g of games) {
    const p = g.participants[0];
    if (!p || g.gameDuration < 300) continue;
    const win = !!p.stats.win;
    const had = slots(p.stats);
    if (had.length) {
      withItems++;
      const kinds = new Map(had.map((id) => [mainId(id, byId), itemKind(byId.get(id), byId)]));
      for (const [id, kind] of kinds) {
        if (kind) (kind === "boots" ? boots : items).add(id, 0, win);
      }
    }
    if (p.stats.perk0) {
      withRunes++;
      runes.add(p.stats.perk0, p.stats.perkSubStyle ?? 0, win);
    }
    if (p.spell1Id > 0 && p.spell2Id > 0) spells.add(Math.min(p.spell1Id, p.spell2Id), Math.max(p.spell1Id, p.spell2Id), win);
  }
  return { withItems, withRunes, items: items.list(), boots: boots.list(), runes: runes.list(), spells: spells.list() };
}
