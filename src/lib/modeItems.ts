// Which items each game mode's shop sells. Data Dragon's map flags are too
// loose: Summoner's Rift lists the ARAM-only Guardian items, and Howling Abyss
// lists the old items (77xxxx) of an event mode. The game's map files name the
// item lists of every mode; only those ids are kept (a few KB per patch, in
// localStorage), the map files (1.4–2.9 MB each, compressed) are read once.
import type { DDItem, MapId } from "./items";

/** A shop the Item Info page can show. "removed": items no current mode sells. */
export type ShopId = "sr" | "aram" | "mayhem" | "arena" | "removed";

export const SHOPS: { id: ShopId; map: MapId; mode?: string }[] = [
  { id: "sr", map: "11", mode: "CLASSIC" },
  { id: "aram", map: "12", mode: "ARAM" },
  { id: "mayhem", map: "12", mode: "Kiwi" },
  { id: "arena", map: "30", mode: "cherry" },
  { id: "removed", map: "11" },
];

export type ModeLists = Partial<Record<Exclude<ShopId, "removed">, string[]>>;

const CDRAGON = "https://raw.communitydragon.org/latest/game/data/maps/shipping";
const STORE_KEY = "hexcore.mode-items.v1";

interface MapBinEntry {
  __type?: string;
  mModeName?: string;
  itemLists?: string[];
  mItems?: string[];
}

/** Item ids of each wanted mode in one map file (the union of the mode's item lists). */
export function modeItemsFromBin(bin: Record<string, MapBinEntry>, modes: { id: keyof ModeLists; mode: string }[]): ModeLists {
  const out: ModeLists = {};
  for (const entry of Object.values(bin)) {
    if (entry.__type !== "GameModeMapData") continue;
    const want = modes.find((m) => m.mode.toLowerCase() === entry.mModeName?.toLowerCase());
    if (!want || !entry.itemLists) continue;
    const ids = new Set<string>();
    for (const ref of entry.itemLists) for (const it of bin[ref]?.mItems ?? []) ids.add(it.replace(/^Items\//, ""));
    out[want.id] = [...ids];
  }
  return out;
}

let loading: { version: string; p: Promise<ModeLists> } | null = null;

/** The mode lists for a Data Dragon version; downloaded once per patch. */
export function loadModeLists(version: string): Promise<ModeLists> {
  if (loading?.version === version) return loading.p;
  const p = (async () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as { version?: string; lists?: ModeLists } | null;
      if (saved?.version === version && saved.lists) return saved.lists;
    } catch {
      // A broken entry is replaced below.
    }
    const byMap = new Map<MapId, { id: keyof ModeLists; mode: string }[]>();
    for (const s of SHOPS) if (s.mode && s.id !== "removed") byMap.set(s.map, [...(byMap.get(s.map) ?? []), { id: s.id, mode: s.mode }]);
    const parts = await Promise.all(
      [...byMap].map(async ([map, modes]) => {
        const r = await fetch(`${CDRAGON}/map${map}/map${map}.bin.json`);
        if (!r.ok) throw new Error(`CommunityDragon: HTTP ${r.status}`);
        return modeItemsFromBin((await r.json()) as Record<string, MapBinEntry>, modes);
      }),
    );
    const lists: ModeLists = Object.assign({}, ...parts);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ version, lists }));
    } catch {
      // Storage full: keep it for this session only.
    }
    return lists;
  })();
  p.catch(() => {
    if (loading?.p === p) loading = null;
  });
  loading = { version, p };
  return p;
}

/** Items a shop shows, by id. Without the lists (offline), Data Dragon's map flags are used. */
export function shopFilter(shop: ShopId, data: Record<string, DDItem>, lists: ModeLists | null): (id: string, item: DDItem) => boolean {
  const buyable = (i: DDItem) => i.gold.purchasable && !i.hideFromAll && !i.requiredChampion && !i.requiredAlly;
  const map = SHOPS.find((s) => s.id === shop)!.map;
  if (shop === "removed") {
    if (!lists) return () => false;
    // Sold in no current mode, and no current item has the name (old copies of
    // items still in the game, e.g. Guardian Angel 773026).
    const current = new Set(Object.values(lists).flat());
    const names = new Set([...current].map((id) => data[id]?.name).filter(Boolean));
    // Only items once sold on these maps (not Swarm weapons or role placeholders).
    const onMap = (i: DDItem) => !!(i.maps["11"] || i.maps["12"] || i.maps["30"]) && i.gold.total > 0 && !!i.name.trim();
    return (id, i) => buyable(i) && onMap(i) && !current.has(id) && !names.has(i.name);
  }
  const ids = lists?.[shop];
  if (ids) {
    const set = new Set(ids);
    return (id, i) => set.has(id) && buyable(i) && i.inStore !== false;
  }
  // Summoner's Rift items have 4-digit ids; Data Dragon also marks other modes' copies as on the map.
  return (id, i) => !!i.maps[map] && buyable(i) && i.inStore !== false && !(map === "11" && id.length > 4);
}
