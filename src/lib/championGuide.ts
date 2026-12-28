// the champion's card: which lanes a champion is played in this patch and
// its skill order. Pure, from OP.GG's lane tables (draftMeta.ts).
import type { MerakiAbility } from "./abilityData";
import type { CounterData, LaneMetaEntry } from "./draftMeta";
import type { Lane } from "./laneMeta";

export type LaneTables = Map<Lane, Map<number, LaneMetaEntry>>;
export interface PlayedLane {
  lane: Lane;
  meta: LaneMetaEntry;
}

/** The lanes with a real share of the champion's games, most played first; always the first one there is. */
export function playedLanes(tables: LaneTables, championId: number, share = 0.08): PlayedLane[] {
  const all = [...tables].flatMap(([lane, m]) => (m.has(championId) ? [{ lane, meta: m.get(championId)! }] : [])).sort((a, b) => b.meta.roleRate - a.meta.roleRate);
  return all.filter((x, i) => i === 0 || x.meta.roleRate >= share);
}

/** Q, W and E by when each is finished; the ultimate goes whenever it can. */
export function maxOrder(order: string[]): string[] {
  const done = new Map<string, number>();
  const count = new Map<string, number>();
  order.forEach((k, i) => {
    count.set(k, (count.get(k) ?? 0) + 1);
    done.set(k, i);
  });
  return ["Q", "W", "E"].filter((k) => count.has(k)).sort((a, b) => count.get(b)! - count.get(a)! || done.get(a)! - done.get(b)!);
}

export interface Rival {
  championId: number;
  /** This champion's win rate against it, 0 to 1. */
  winRate: number;
  games: number;
}

/** Both sides said from this champion's view. */
export function rivals(c: CounterData, n = 5): { good: Rival[]; bad: Rival[] } {
  const good = c.beats.map((m) => ({ ...m })).sort((a, b) => b.winRate - a.winRate);
  const bad = c.beatenBy.map((m) => ({ ...m, winRate: 1 - m.winRate })).sort((a, b) => a.winRate - b.winRate);
  return { good: good.slice(0, n), bad: bad.slice(0, n) };
}

/**
 * The numbers of a key that is two abilities (Nidalee's spear and claws), each under its own name. The
 * game writes them as "Spear / Claws"; where it doesn't, Meraki's name stands. One ability: no name.
 */
export function forms(meraki: MerakiAbility[] | undefined, shownName: string): { name: string | null; leveling: MerakiAbility["effects"][number]["leveling"] }[] {
  const list = (meraki ?? []).map((a) => ({ name: a.name, leveling: a.effects.flatMap((e) => e.leveling).filter((l) => l.modifiers.length > 0) }));
  const names = shownName.split(" / ").map((x) => x.trim());
  const named = list.map((a, i) => ({ ...a, name: names.length === list.length ? names[i]! : a.name })).filter((a) => a.leveling.length > 0);
  return list.length > 1 ? named : named.map((a) => ({ ...a, name: null }));
}
