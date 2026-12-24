// Skins under headings, as the client's collection and background picker show them: by tier, by
// set (skin line) or by champion.
import { t, tk } from "@/i18n";

/** The plain rarity gems the client's collection shows (the gem-borders art sits in a banner). */
const GEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/rarity-gem-icons";
export const RARITY_RANK: Record<string, number> = { kTranscendent: 7, kExalted: 6, kUltimate: 5, kMythic: 4, kLegendary: 3, kEpic: 2, kRare: 1 };
const GEM: Record<string, string> = { kTranscendent: "transcendent", kExalted: "exalted", kUltimate: "ultimate", kMythic: "mythic", kLegendary: "legendary", kEpic: "epic" };
export const gemOf = (rarity: string | undefined) => (rarity && GEM[rarity] ? `${GEMS}/${GEM[rarity]}.png` : undefined);

/** By rank (RARITY_RANK), with the client's own words for its tiers. */
export const TIER_NAME = [tk("Others"), tk("Rare"), tk("Epic"), tk("Legendary"), tk("Mythic"), tk("Ultimate"), tk("Exalted"), tk("Transcendent")];

export type SkinGrouping = "tier" | "set" | "champion";

export interface GroupInfo {
  skins: Record<string, { rarity?: string; skinLines?: { id: number }[] | null }>;
  /** Skin line id → name. */
  lines: ReadonlyMap<number, string>;
  /** Champion id → name. */
  champions: ReadonlyMap<number, { name: string }>;
}

export interface SkinGroup<T> {
  key: string;
  title: string;
  /** The tier's gem. */
  gem?: string;
  championId?: number;
  items: T[];
  owned: number;
}

/**
 * Splits skins into headed groups, keeping their order inside each one. Tiers run from the rarest
 * down; sets and champions run alphabetically, with skins of no set at the end. `skinId` is the
 * skin an animated stage belongs to: a stage has no data of its own.
 */
export function groupSkins<T extends { id: number; owned: boolean; skinId?: number }>(items: T[], by: SkinGrouping, info: GroupInfo, locale: string): SkinGroup<T>[] {
  const groups = new Map<string, SkinGroup<T> & { rank: number }>();
  for (const item of items) {
    const id = item.skinId ?? item.id;
    const skin = info.skins[String(id)];
    let g: { key: string; title: string; gem?: string; championId?: number; rank: number };
    if (by === "tier") {
      // A few champions' own looks carry a tier in the data; they aren't skins of it.
      const rarity = id % 1000 === 0 ? undefined : skin?.rarity;
      const rank = RARITY_RANK[rarity ?? ""] ?? 0;
      g = { key: `tier${rank}`, title: t(TIER_NAME[rank]!), gem: gemOf(rarity), rank: -rank };
    } else if (by === "set") {
      // The last line is the narrowest one, as in the client.
      const line = skin?.skinLines?.[skin.skinLines.length - 1];
      const name = line && line.id > 0 ? info.lines.get(line.id) : undefined;
      // Some sets have two ids with the same name: they are one set to a player.
      g = name ? { key: `set${name}`, title: name, rank: 0 } : { key: "none", title: t("Others"), rank: 1 };
    } else {
      const championId = Math.floor(id / 1000);
      g = { key: `champion${championId}`, title: info.champions.get(championId)?.name ?? String(championId), championId, rank: 0 };
    }
    const group = groups.get(g.key) ?? { ...g, items: [], owned: 0 };
    group.items.push(item);
    if (item.owned) group.owned++;
    groups.set(g.key, group);
  }
  return [...groups.values()].sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, locale));
}

/** The first `limit` skins of the groups, in order; counts stay those of the whole group. */
export function firstOf<T>(groups: SkinGroup<T>[], limit: number): (SkinGroup<T> & { total: number })[] {
  const out: (SkinGroup<T> & { total: number })[] = [];
  let left = limit;
  for (const g of groups) {
    if (left <= 0) break;
    out.push({ ...g, total: g.items.length, items: g.items.slice(0, left) });
    left -= g.items.length;
  }
  return out;
}
