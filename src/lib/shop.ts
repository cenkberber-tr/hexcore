// The account's personal Mythic Essence shop. Tested on patch 16.23:
// GET /lol-shoppefront/v1/stores returns three stores of type
// PERSONALIZED_ROTATING (daily icons/emotes, weekly chromas, biweekly
// prestige skins), different for every account. Each purchase unit's
// fulfillment.itemId is the CommunityDragon `contentId` of the icon, emote,
// skin or chroma, which gives the in-game id (24 of 24 matched).
import { loadGameData } from "./gameData";
import { lcu } from "./lcu";

export type ShopItemType = "icon" | "emote" | "skin" | "chroma" | "ward" | "other";

export interface ShopItem {
  type: ShopItemType;
  /** In-game id (icon id, skin id…); 0 when unknown. */
  id: number;
  /** English name from the store, used when the id is unknown. */
  name: string;
  price: number;
  currency: string;
  owned: boolean;
}

export interface ShopRotation {
  cadence: "daily" | "weekly" | "biweekly" | "other";
  endsAt: string | null;
  items: ShopItem[];
}

interface StoreEntry {
  id: string;
  purchaseUnits: {
    fulfillment: { itemId: string; name: string; ownedQuantity: number; maxQuantity: number };
    paymentOptions: { payments: { delta: number; finalDelta?: number; name: string }[] }[];
  }[];
}

interface Store {
  type: string;
  name: string;
  catalogEntries: StoreEntry[];
  rotatingStoreMetadata?: { rotationCadence: string; nextRotationStartTime: string; slots: { catalogEntryIds: string[] }[] };
}

let contentIndex: Promise<Map<string, { type: ShopItemType; id: number }>> | null = null;

function loadContentIndex() {
  contentIndex ??= (async () => {
    const m = new Map<string, { type: ShopItemType; id: number }>();
    const [icons, skins, emotes, wards] = await Promise.all([
      loadGameData<{ id: number; contentId?: string }[]>("summoner-icons.json", "en"),
      loadGameData<Record<string, { id: number; contentId?: string; chromas?: { id: number; contentId?: string }[] }>>("skins.json", "en"),
      loadGameData<{ id: number; contentId?: string }[]>("summoner-emotes.json", "en"),
      loadGameData<{ id: number; contentId?: string }[]>("ward-skins.json", "en"),
    ]);
    for (const i of icons) if (i.contentId) m.set(i.contentId, { type: "icon", id: i.id });
    for (const e of emotes) if (e.contentId) m.set(e.contentId, { type: "emote", id: e.id });
    for (const w of wards) if (w.contentId) m.set(w.contentId, { type: "ward", id: w.id });
    for (const s of Object.values(skins)) {
      if (s.contentId) m.set(s.contentId, { type: "skin", id: s.id });
      for (const c of s.chromas ?? []) if (c.contentId) m.set(c.contentId, { type: "chroma", id: c.id });
    }
    return m;
  })();
  contentIndex.catch(() => (contentIndex = null));
  return contentIndex;
}

const CADENCE: Record<string, ShopRotation["cadence"]> = { PT24H: "daily", PT168H: "weekly", PT336H: "biweekly" };

export async function readPersonalShop(): Promise<ShopRotation[]> {
  const res = await lcu.get<{ data: Store[] }>("/lol-shoppefront/v1/stores");
  return parsePersonalShop(res);
}

/**
 * The personal rotations from a stores list: the League client's
 * /lol-shoppefront/v1/stores, or the same list read straight from the shop
 * server (mythic_shop_headless).
 */
export async function parsePersonalShop(res: { data?: Store[] }): Promise<ShopRotation[]> {
  const index = await loadContentIndex();
  const out: ShopRotation[] = [];
  for (const store of res.data ?? []) {
    if (store.type !== "PERSONALIZED_ROTATING") continue;
    const meta = store.rotatingStoreMetadata;
    // Only the entries in the current rotation's slots are on sale.
    const live = new Set(meta?.slots.flatMap((s) => s.catalogEntryIds) ?? store.catalogEntries.map((e) => e.id));
    const items: ShopItem[] = [];
    for (const entry of store.catalogEntries) {
      if (!live.has(entry.id)) continue;
      for (const unit of entry.purchaseUnits) {
        const pay = unit.paymentOptions[0]?.payments[0];
        const hit = index.get(unit.fulfillment.itemId);
        items.push({
          type: hit?.type ?? "other",
          id: hit?.id ?? 0,
          name: unit.fulfillment.name,
          price: pay?.finalDelta ?? pay?.delta ?? 0,
          currency: pay?.name ?? "",
          owned: unit.fulfillment.ownedQuantity >= Math.max(1, unit.fulfillment.maxQuantity),
        });
      }
    }
    out.push({ cadence: CADENCE[meta?.rotationCadence ?? ""] ?? "other", endsAt: meta?.nextRotationStartTime || null, items });
  }
  const order = ["daily", "weekly", "biweekly", "other"];
  return out.sort((a, b) => order.indexOf(a.cadence) - order.indexOf(b.cadence));
}

/** Skin ids (not chromas) known to CommunityDragon, to tell skins and chromas apart. */
export async function realSkinIds(): Promise<Set<number>> {
  const skins = await loadGameData<Record<string, { id: number }>>("skins.json", "en");
  return new Set(Object.values(skins).map((s) => s.id));
}
