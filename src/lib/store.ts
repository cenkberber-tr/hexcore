// The client's store, read and bought from directly (no heavy store window).
// Tested on patch 16.23:
//  - GET /lol-catalog/v1/items/{inventoryType}: every item with name, images,
//    prices (currency "IP" = Blue Essence, "RP"), owned. CHAMPION_SKIN also
//    lists chromas (subInventoryType "RECOLOR").
//  - GET /lol-store/v1/catalog/sales: this week's sales ({ item, sale.prices }).
//  - POST /lol-purchase-widget/v2/purchaseItems: buys one item (Vi bought for
//    675 Blue Essence in a test; the balance dropped by exactly that).
//  - Mythic shop: GET /lol-shoppefront/v1/stores (MYTHIC_SHOPPE_* stores: the
//    featured ones and the account's daily/weekly/biweekly rotations), bought
//    with POST /lol-shoppefront/v1/purchases { storeId, catalogEntryId,
//    quantity, paymentOptions: <payment option key>, purchaseTimeOut }.
import { lcu, LcuError } from "./lcu";
import { clientPace, readWallet } from "./purchasePace";

export type StoreCategory = "CHAMPION" | "CHAMPION_SKIN" | "RECOLOR" | "SUMMONER_ICON" | "WARD_SKIN" | "EMOTE" | "STATSTONE" | "MYTHIC" | "LOOT" | "EMPORIUM" | "BUNDLE" | "BOOST" | "CLASH" | "RUNE_PAGE";
/** IP = Blue Essence, RP = Riot Points, ME = Mythic Essence. */
export type Currency = "IP" | "RP" | "ME";

export type MythicSection = "featured" | "daily" | "weekly" | "biweekly";

export interface CatalogItem {
  itemId: number;
  inventoryType: string;
  subInventoryType?: string;
  name: string;
  owned: boolean;
  active: boolean;
  imagePath?: string;
  tilePath?: string;
  /** Seconds. */
  releaseDate?: number;
  /** Seconds; a huge number (or 0) when it stays for good. */
  inactiveDate?: number;
  tags?: string[] | null;
  prices?: { cost: number; currency: string }[];
}

/** The parts of a catalogue row used here: the client's lists are megabytes of the rest. */
export const pickCatalog = (rows: CatalogItem[]): CatalogItem[] =>
  rows.map(({ itemId, inventoryType, subInventoryType, name, owned, active, imagePath, tilePath, releaseDate, inactiveDate, tags, prices }) => ({
    itemId,
    inventoryType,
    subInventoryType,
    name,
    owned,
    active,
    imagePath,
    tilePath,
    releaseDate,
    inactiveDate,
    tags,
    prices: prices?.map(({ cost, currency }) => ({ cost, currency })),
  }));

/** The same for the sales list. */
export const pickSales = (rows: Sale[]): Sale[] =>
  rows.map(({ item, sale }) => ({
    item: { inventoryType: item.inventoryType, itemId: item.itemId },
    sale: { endDate: sale.endDate, prices: sale.prices.map(({ cost, currency, discount }) => ({ cost, currency, discount })) },
  }));

export interface Sale {
  item: { inventoryType: string; itemId: number };
  sale: { endDate: string; prices: { cost: number; currency: string; discount: number }[] };
}

export interface StoreItem {
  key: string;
  itemId: number;
  inventoryType: string;
  subInventoryType: string;
  category: StoreCategory;
  name: string;
  owned: boolean;
  image: string | undefined;
  /** For Mythic Shop skins: the skin id, for its splash art. */
  skinId?: number;
  /** Milliseconds. */
  releaseDate: number;
  /** Current price per currency (sale price if on sale). */
  prices: Partial<Record<Currency, number>>;
  /** Regular price per currency, when on sale. */
  regular?: Partial<Record<Currency, number>>;
  saleEnds?: string;
  /** Can be bought more than once (chests, keys, orbs and bundles made only of those). */
  stackable?: boolean;
  /** The catalog's own marks ("legendary", "ultimate", "limited availability"…). */
  tags?: string[];
  /** Bundles: how many things are in it. */
  parts?: number;
  /** Bundles: which tabs' Bundles list they are on. */
  bundleTabs?: BundleTab[];
  /** Chroma bundles: the champion and skin they are for. */
  bundleFor?: { championId?: number; skinId?: number };
  /** XP boosts: how many days or wins. */
  boost?: { unit: "day" | "win"; amount: number };
  /** Essence Emporium entries: which of its lists the item is in. */
  emporium?: EmporiumGroup;
  /** What must be owned first (a chroma's skin and champion). */
  requires?: { inventoryType: string; itemId: number }[];
  /** Mythic shop entries: where and how to buy it. */
  mythic?: { storeId: string; entryId: string; paymentKey: string; section: MythicSection; endsAt: string | null; contentId: string; tile?: MythicTile };
}

/** Which catalog list a category comes from. */
export const CATALOG_TYPE: Record<StoreCategory, string> = {
  CHAMPION: "CHAMPION",
  CHAMPION_SKIN: "CHAMPION_SKIN",
  RECOLOR: "CHAMPION_SKIN",
  SUMMONER_ICON: "SUMMONER_ICON",
  WARD_SKIN: "WARD_SKIN",
  EMOTE: "EMOTE",
  STATSTONE: "STATSTONE",
  MYTHIC: "",
  LOOT: "",
  EMPORIUM: "",
  BUNDLE: "",
  BOOST: "",
  CLASH: "",
  RUNE_PAGE: "",
};

export const itemKey = (inventoryType: string, itemId: number) => `${inventoryType}:${itemId}`;

/** When a limited item leaves; nothing for the far-off dates the catalog gives items that stay. */
function leavesAt(ms: number | undefined): string | undefined {
  return ms && ms > Date.now() && ms < Date.now() + 366 * 86_400_000 ? new Date(ms).toISOString() : undefined;
}

/** Turns catalog rows into store items: only active, priced ones, with sale prices applied. */
export function toStoreItems(category: StoreCategory, rows: CatalogItem[], sales: Sale[]): StoreItem[] {
  const saleBy = new Map(sales.map((s) => [itemKey(s.item.inventoryType, s.item.itemId), s]));
  const out: StoreItem[] = [];
  for (const r of rows) {
    const chroma = r.subInventoryType === "RECOLOR";
    if (category === "RECOLOR" ? !chroma : category === "CHAMPION_SKIN" && chroma) continue;
    if (!r.active) continue;
    const prices: Partial<Record<Currency, number>> = {};
    for (const p of r.prices ?? []) if ((p.currency === "IP" || p.currency === "RP") && p.cost > 0) prices[p.currency] = p.cost;
    if (!prices.IP && !prices.RP) continue;
    const item: StoreItem = {
      key: itemKey(r.inventoryType, r.itemId),
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType ?? "",
      category,
      name: r.name,
      owned: r.owned,
      image: r.tilePath || r.imagePath,
      releaseDate: (r.releaseDate ?? 0) * 1000,
      prices,
      saleEnds: leavesAt((r.inactiveDate ?? 0) * 1000),
      tags: r.tags ?? undefined,
    };
    const sale = saleBy.get(item.key);
    if (sale) {
      const regular = { ...prices };
      for (const p of sale.sale.prices) if ((p.currency === "IP" || p.currency === "RP") && p.cost > 0) item.prices[p.currency] = p.cost;
      // A "sale" can also only add a Blue Essence price (chromas while the Emporium is open): nothing is cheaper then.
      if ((["IP", "RP"] as const).some((c) => (item.prices[c] ?? 0) < (regular[c] ?? 0))) item.regular = regular;
      item.saleEnds = sale.sale.endDate;
    }
    out.push(item);
  }
  return out;
}

export interface CartLine {
  item: StoreItem;
  currency: Currency;
  /** Price of one. */
  price: number;
  /** How many to buy (stackable items only; 1 otherwise). */
  quantity?: number;
}

export const lineQuantity = (l: CartLine) => (l.item.stackable ? Math.max(1, l.quantity ?? 1) : 1);
/** Most of one stackable item in the cart at once. */
export const MAX_QUANTITY = 50;

const MYTHIC_ESSENCE_ID = "8ce03930-7079-5e3f-a49b-d4721b00dbb3";

/** The client's card sizes: twice as wide, twice as tall, or both. */
const TILES = ["long-tile", "tall-tile", "large-square"] as const;
export type MythicTile = (typeof TILES)[number];
type RowMetadata = Record<string, { overrideTileSize?: string }>;

export interface ShoppeStore {
  id: string;
  type: string;
  name: string;
  displayMetadata?: {
    shoppefront?: { storeOrder?: number; overrideTileSize?: string };
    rowMetadata?: RowMetadata | null;
    slotMetadata?: Record<string, { rowMetadata?: RowMetadata }> | null;
  } | null;
  rotatingStoreMetadata?: { rotationCadence: string; nextRotationStartTime: string; slots: { catalogEntryIds: string[] }[] };
  catalogEntries: {
    id: string;
    endTime?: string;
    displayMetadata?: { shoppefront?: { bundleType?: string } } | null;
    purchaseUnits: {
      fulfillment: { itemId: string; name: string; ownedQuantity: number; maxQuantity: number };
      paymentOptions: { key: string; payments: { currencyId: string; finalDelta?: number; delta: number; name: string }[] }[];
    }[];
  }[];
}

export interface MythicEntry {
  storeId: string;
  entryId: string;
  paymentKey: string;
  price: number;
  section: MythicSection;
  endsAt: string | null;
  /** The main item (a bundle's first one). */
  contentId: string;
  name: string;
  owned: boolean;
  /** The size the shop gives the card, where it gives one. */
  tile?: MythicTile;
  /** A skin sold together with its border and icon. */
  withBorder?: boolean;
}

/** The shops in the client's order: by their own number, those without one after them by id. */
const byStoreOrder = (a: ShoppeStore, b: ShoppeStore) => {
  const x = a.displayMetadata?.shoppefront?.storeOrder;
  const y = b.displayMetadata?.shoppefront?.storeOrder;
  if (x === undefined && y === undefined) return a.id.localeCompare(b.id);
  return x === undefined ? 1 : y === undefined ? -1 : x - y;
};

const SECTION: Record<string, MythicSection> = { PT24H: "daily", PT168H: "weekly", PT336H: "biweekly" };

/** Everything for sale for Mythic Essence right now (from GET /lol-shoppefront/v1/stores): featured items and this account's rotations. */
export function parseMythicShop(res: { data?: ShoppeStore[] }): MythicEntry[] {
  const now = Date.now();
  const out: MythicEntry[] = [];
  for (const store of [...(res.data ?? [])].filter((s) => s.name.startsWith("MYTHIC_SHOPPE")).sort(byStoreOrder)) {
    const look = store.displayMetadata;
    const rotating = store.type === "PERSONALIZED_ROTATING";
    const meta = store.rotatingStoreMetadata;
    const live = rotating ? new Set(meta?.slots.flatMap((s) => s.catalogEntryIds) ?? []) : null;
    for (const [n, e] of store.catalogEntries.entries()) {
      if (live ? !live.has(e.id) : e.endTime && Date.parse(e.endTime) < now) continue;
      const unit = e.purchaseUnits[0];
      const option = unit?.paymentOptions.find((o) => o.payments.some((p) => p.currencyId === MYTHIC_ESSENCE_ID || p.name === "lol_mythic_essence"));
      const pay = option?.payments[0];
      if (!unit || !option || !pay) continue;
      const size = (look?.slotMetadata?.[n]?.rowMetadata ?? look?.rowMetadata)?.[e.id]?.overrideTileSize || look?.shoppefront?.overrideTileSize;
      out.push({
        tile: TILES.find((x) => x === size),
        withBorder: e.displayMetadata?.shoppefront?.bundleType === "SKIN_WITH_BORDER_ICON",
        storeId: store.id,
        entryId: e.id,
        paymentKey: option.key,
        price: pay.finalDelta ?? pay.delta,
        section: rotating ? (SECTION[meta?.rotationCadence ?? ""] ?? "weekly") : "featured",
        endsAt: rotating ? (meta?.nextRotationStartTime ?? null) : (e.endTime ?? null),
        contentId: unit.fulfillment.itemId,
        name: unit.fulfillment.name,
        owned: e.purchaseUnits.every((u) => u.fulfillment.ownedQuantity >= Math.max(1, u.fulfillment.maxQuantity)),
      });
    }
  }
  return out;
}

/**
 * The client store's loot section (chests, keys, Hextech bundles), from
 * GET /lol-store/v1/catalog?inventoryType=["BUNDLES","HEXTECH_CRAFTING"].
 * Tested 2026-11-26: bundles have subInventoryType "HEXTECH_BUNDLE" (others are
 * skin bundles), prices in RP, names under localizations, pictures on a
 * CloudFront host (iconUrl). Free entries (Clash orbs) are left out.
 */
export interface LootCatalogItem {
  itemId: number;
  inventoryType: string;
  subInventoryType: string | null;
  active: boolean;
  iconUrl?: string;
  releaseDate?: string;
  inactiveDate?: string | null;
  tags?: string[] | null;
  /** Boosts: days or wins, as the tags say. */
  duration?: number | null;
  sale?: { startDate?: string; endDate?: string; prices?: { cost: number; currency: string }[] | null } | null;
  prices?: { cost: number; currency: string }[];
  localizations?: Record<string, { name: string; description?: string }>;
  bundled?: {
    /** Parts you own are left out of the price. */
    flexible?: boolean;
    items?: { inventoryType: string; itemId?: number; quantity: number; discountPrices?: { cost: number; currency: string; discount: number }[] | null }[];
    minimumPrices?: { cost: number; currency: string }[] | null;
  } | null;
}

/**
 * Whether a loot item can be bought again and again. The catalog's
 * maxQuantity is 0 for all of them, so this goes by content: chests, keys and
 * orbs (inventory type HEXTECH_CRAFTING) stack; a bundle stacks only when
 * everything in it is such loot ("5 Hextech Sets", "Champions Orb Bundle").
 * Bundles with a champion, skin, icon, emote, Little Legend or event pass can
 * be owned once.
 */
export function isStackableLoot(r: Pick<LootCatalogItem, "inventoryType" | "bundled">): boolean {
  if (r.inventoryType === "HEXTECH_CRAFTING") return true;
  const items = r.bundled?.items ?? [];
  return items.length > 0 && items.every((i) => i.inventoryType === "HEXTECH_CRAFTING");
}

// Mystery gifts (inventory type MYSTERY) are left out: they can only be sent to a friend.
export const LOOT_CATALOG_PATH = '/lol-store/v1/catalog?inventoryType=["BUNDLES","HEXTECH_CRAFTING","BOOST","CURRENCY","SPELL_BOOK_PAGE"]';

/** The same for the store catalogue's rows: those on sale, with their names in the languages shown here. */
export const pickLoot = (rows: EmporiumCatalogItem[]): EmporiumCatalogItem[] =>
  rows.filter((r) => r.active).map((r) => {
    const names = Object.entries(r.localizations ?? {});
    const shown = names.filter(([l]) => l === "tr_TR" || l === "en_US");
    return {
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType,
      active: r.active,
      iconUrl: r.iconUrl,
      releaseDate: r.releaseDate,
      inactiveDate: r.inactiveDate,
      tags: r.tags,
      duration: r.duration,
      sale: r.sale && { startDate: r.sale.startDate, endDate: r.sale.endDate, prices: r.sale.prices },
      prices: r.prices,
      localizations: Object.fromEntries((shown.length ? shown : names.slice(0, 1)).map(([l, x]) => [l, { name: x.name }])),
      bundled: r.bundled && { flexible: r.bundled.flexible, items: r.bundled.items, minimumPrices: r.bundled.minimumPrices },
      itemRequirements: r.itemRequirements,
    };
  });

type Prices = { cost: number; currency: string }[] | null | undefined;
const costOf = (prices: Prices, c: Currency) => prices?.find((p) => p.currency === c)?.cost ?? 0;
const nameIn = (r: LootCatalogItem, locale: string) => r.localizations?.[locale]?.name ?? Object.values(r.localizations ?? {})[0]?.name ?? String(r.itemId);
/** Older entries use protocol-relative URLs ("//d392…cloudfront.net/…"); a few have a bare file name, which can't be loaded. */
const pictureOf = (r: LootCatalogItem) => (r.iconUrl?.startsWith("//") ? `https:${r.iconUrl}` : r.iconUrl?.startsWith("https://") ? r.iconUrl : undefined);
/** The sale on now, if there is one. */
function openSale(r: LootCatalogItem) {
  const s = r.sale;
  const now = Date.now();
  return s?.endDate && Date.parse(s.endDate) > now && !(s.startDate && Date.parse(s.startDate) > now) ? s : null;
}

export function toLootItems(rows: LootCatalogItem[], locale: string): StoreItem[] {
  const out: StoreItem[] = [];
  for (const r of rows) {
    if (!r.active) continue;
    if (r.inventoryType === "BUNDLES" ? r.subInventoryType !== "HEXTECH_BUNDLE" : r.inventoryType !== "HEXTECH_CRAFTING") continue;
    const prices: StoreItem["prices"] = {};
    for (const c of ["RP", "IP"] as const) if (costOf(r.prices, c) > 0) prices[c] = costOf(r.prices, c);
    if (!prices.RP && !prices.IP) continue;
    out.push({
      key: itemKey(r.inventoryType, r.itemId),
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType ?? "",
      category: "LOOT",
      name: nameIn(r, locale),
      owned: false,
      image: pictureOf(r),
      releaseDate: r.releaseDate ? Date.parse(r.releaseDate) : 0,
      prices,
      saleEnds: r.inactiveDate ? leavesAt(Date.parse(r.inactiveDate)) : undefined,
      stackable: isStackableLoot(r),
    });
  }
  return out;
}

export type BundleTab = "champion" | "skin" | "accessory";
const SKIN_BUNDLES = ["CHROMA_BUNDLE", "BORDER_SET_BUNDLE", "SKIN_VARIANT_BUNDLE", "SKIN_BUNDLE"];
/** RP prices items are sold at, to put back a part's own price from its rounded discount. */
const RP_STEPS = [250, 260, 290, 350, 585, 640, 750, 790, 880, 975, 1350, 1820, 3250];

/** A bundle part's own price: the catalog's, else worked out from its price here and its (rounded) discount. */
function partValue(p: { discountPrices?: { cost: number; currency: string; discount: number }[] | null }, listed: number | undefined): number {
  if (listed) return listed;
  const d = p.discountPrices?.find((x) => x.currency === "RP");
  if (!d || d.discount <= 0 || d.discount >= 1) return d?.cost ?? 0;
  const about = d.cost / (1 - d.discount);
  const step = RP_STEPS.reduce((best, s) => (Math.abs(s - about) < Math.abs(best - about) ? s : best));
  return Math.abs(step - about) <= about * 0.05 ? step : Math.round(about);
}

/**
 * The store's bundles other than loot, as the client lists them (compared with
 * its own store on 2026-12-22): chroma, border and skin sets under Skins,
 * champion packs under Champions, and mixed ones under each tab whose kind they
 * hold. A flexible bundle costs the sum of its parts you don't own, but no less
 * than its minimum price: the same as the client's purchase widget answers for
 * every bundle tried. Bundles with nothing left to buy count as owned; TFT's
 * are left out.
 */
export function toBundleItems(rows: LootCatalogItem[], locale: string, owned: ReadonlySet<string>, listedRp: ReadonlyMap<string, number>): StoreItem[] {
  const out: StoreItem[] = [];
  for (const r of rows) {
    const parts = r.bundled?.items ?? [];
    if (!r.active || r.inventoryType !== "BUNDLES" || r.subInventoryType === "HEXTECH_BUNDLE" || !parts.length) continue;
    if (parts.some((p) => p.inventoryType === "COMPANION" || p.inventoryType.startsWith("TFT_"))) continue;
    const keyOf = (p: (typeof parts)[number]) => itemKey(p.inventoryType, p.itemId ?? 0);
    const left = r.bundled!.flexible ? parts.filter((p) => !owned.has(keyOf(p))) : parts;
    const has = (...types: string[]) => parts.some((p) => types.includes(p.inventoryType));
    const rp = r.bundled!.flexible
      ? Math.max(left.reduce((sum, p) => sum + costOf(p.discountPrices, "RP") * p.quantity, 0), left.length ? costOf(r.bundled!.minimumPrices, "RP") : 0)
      : costOf(r.prices, "RP");
    if (left.length && rp <= 0) continue;
    const full = left.reduce((sum, p) => sum + partValue(p, listedRp.get(keyOf(p))) * p.quantity, 0);
    const sub = r.subInventoryType ?? "";
    const tabs: BundleTab[] = SKIN_BUNDLES.includes(sub)
      ? ["skin"]
      : sub === "CHAMPION_BUNDLE"
        ? ["champion"]
        : sub
          ? ["accessory"]
          : [
              ...(has("CHAMPION") ? (["champion"] as const) : []),
              ...(has("CHAMPION_SKIN") ? (["skin"] as const) : []),
              ...(has("SUMMONER_ICON", "EMOTE", "WARD_SKIN") ? (["accessory"] as const) : []),
            ];
    out.push({
      key: itemKey(r.inventoryType, r.itemId),
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: sub,
      category: "BUNDLE",
      name: nameIn(r, locale),
      owned: !left.length,
      image: pictureOf(r),
      releaseDate: r.releaseDate ? Date.parse(r.releaseDate) : 0,
      prices: { RP: rp },
      regular: left.length && full > rp ? { RP: full } : undefined,
      saleEnds: r.inactiveDate ? leavesAt(Date.parse(r.inactiveDate)) : undefined,
      parts: parts.length,
      bundleTabs: tabs,
      bundleFor:
        sub === "CHROMA_BUNDLE"
          ? {
              championId: parts.find((p) => p.inventoryType === "CHAMPION")?.itemId,
              // The skin itself comes before its chromas, so it has the lowest id.
              skinId: Math.min(...parts.filter((p) => p.inventoryType === "CHAMPION_SKIN").map((p) => p.itemId ?? Infinity)),
            }
          : undefined,
    });
  }
  return out;
}

/** XP boosts, Clash tickets and the extra rune page: the rest of the client's Accessories tab. */
export function toExtraItems(rows: LootCatalogItem[], locale: string): StoreItem[] {
  const out: StoreItem[] = [];
  for (const r of rows) {
    if (!r.active) continue;
    const category: StoreCategory | null =
      r.inventoryType === "BOOST"
        ? "BOOST"
        : r.inventoryType === "SPELL_BOOK_PAGE"
          ? "RUNE_PAGE"
          : r.inventoryType === "CURRENCY" && r.subInventoryType?.startsWith("lol_clash")
            ? "CLASH"
            : null;
    if (!category) continue;
    const regular: StoreItem["prices"] = {};
    for (const c of ["RP", "IP"] as const) if (costOf(r.prices, c) > 0) regular[c] = costOf(r.prices, c);
    const sale = openSale(r);
    const prices = { ...regular };
    for (const c of ["RP", "IP"] as const) if (costOf(sale?.prices, c) > 0) prices[c] = costOf(sale!.prices, c);
    if (!prices.RP && !prices.IP) continue;
    const cheaper = (["RP", "IP"] as const).some((c) => (prices[c] ?? 0) < (regular[c] ?? 0));
    out.push({
      key: itemKey(r.inventoryType, r.itemId),
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType ?? "",
      category,
      name: nameIn(r, locale).trim(),
      owned: false,
      image: pictureOf(r),
      releaseDate: r.releaseDate ? Date.parse(r.releaseDate) : 0,
      prices,
      regular: cheaper ? regular : undefined,
      saleEnds: sale && cheaper ? sale.endDate : undefined,
      stackable: category !== "RUNE_PAGE",
      boost: category === "BOOST" ? { unit: r.tags?.includes("XP_WIN") ? "win" : "day", amount: r.duration ?? 0 } : undefined,
    });
  }
  return out;
}

/**
 * The Essence Emporium: what the store catalog sells for Blue Essence for a
 * limited time. Two kinds (2026-12-22): its own items (86: titles, emotes, a
 * banner, icons, mystery icon/ward, mini icon chests, two skins and Emerald
 * chromas), priced in Blue Essence only and leaving with it; and nearly every
 * chroma (4862), whose own price is RP and whose Blue Essence price (2000)
 * stands only in its "sale" while the Emporium is open. The client groups them
 * as accessories, loot, skins and chromas.
 */
export type EmporiumGroup = "addon" | "loot" | "skin" | "chroma";
export const EMPORIUM_CATALOG_PATH =
  '/lol-store/v1/catalog?inventoryType=["ACHIEVEMENT_TITLE","CHAMPION_SKIN","EMOTE","HEXTECH_CRAFTING","MYSTERY","REGALIA_BANNER","SUMMONER_ICON","WARD_SKIN"]';

export interface EmporiumCatalogItem extends LootCatalogItem {
  itemRequirements?: { inventoryType: string; itemId: number }[] | null;
}

export function toEmporiumItems(rows: EmporiumCatalogItem[], locale: string): StoreItem[] {
  const out: StoreItem[] = [];
  for (const r of rows) {
    if (!r.active) continue;
    const rp = costOf(r.prices, "RP");
    const sale = openSale(r);
    const saleIp = costOf(sale?.prices, "IP");
    // Its own items: Blue Essence only, gone when the Emporium closes.
    const own = !!r.inactiveDate && Date.parse(r.inactiveDate) > Date.now() && rp <= 0;
    const ip = saleIp || (own ? costOf(r.prices, "IP") : 0);
    if (ip <= 0) continue;
    const group: EmporiumGroup =
      r.inventoryType === "CHAMPION_SKIN" ? (r.subInventoryType === "RECOLOR" ? "chroma" : "skin") : r.inventoryType === "HEXTECH_CRAFTING" ? "loot" : "addon";
    out.push({
      key: itemKey(r.inventoryType, r.itemId),
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType ?? "",
      category: "EMPORIUM",
      name: nameIn(r, locale),
      owned: false,
      image: pictureOf(r),
      skinId: group === "skin" ? r.itemId : undefined,
      releaseDate: r.releaseDate ? Date.parse(r.releaseDate) : 0,
      prices: rp > 0 ? { IP: ip, RP: rp } : { IP: ip },
      saleEnds: leavesAt(Date.parse((saleIp ? sale!.endDate : r.inactiveDate) ?? "")),
      emporium: group,
      requires: r.itemRequirements ?? undefined,
      stackable: r.inventoryType === "HEXTECH_CRAFTING",
    });
  }
  return out;
}

/**
 * GET /lol-store/v1/featured: the store's Featured page as the client gets it
 * (tested 2026-12-12): the banner carousel (localized pictures with their text
 * in them, and the items each one leads to), sections of items ("whatsnew",
 * "featured", "topseller", "popular"…) and a catalog of every item they name,
 * with RP prices, sales and bundle contents.
 */
export interface FeaturedPage {
  carousel?: { banners?: { id: number; imgUrl: string; title?: string; items?: { inventoryType: string; itemId: number }[] }[] };
  featuredSections?: { sectionId: string; callouts: { inventoryType: string; itemId: number }[] }[];
  catalog?: FeaturedCatalogItem[];
}
export interface FeaturedCatalogItem {
  inventoryType: string;
  itemId: number;
  subInventoryType?: string;
  name: string;
  iconUrl?: string;
  rp?: number;
  ip?: number;
  owned?: boolean;
  releaseDate?: number;
  inactiveDate?: string;
  fullPrice?: number;
  sale?: { endDate: string; percentOff?: number; rp?: number };
  requirements?: { inventoryType: string; itemId: number }[];
  bundleItems?: { rp?: number; quantity?: number; owned?: boolean }[];
}

/**
 * What a bundle's parts cost one by one, leaving out what you already own: the
 * client measures the bundle's discount from this, not from `fullPrice`
 * (which counts owned parts and is missing on chroma bundles).
 */
function bundleValue(r: FeaturedCatalogItem): number | undefined {
  if (!r.bundleItems?.length) return r.fullPrice;
  return r.bundleItems.reduce((sum, i) => sum + (i.owned ? 0 : (i.rp ?? 0) * (i.quantity ?? 1)), 0);
}

/** The Featured page's catalog as store items, by key. */
export function toFeaturedItems(rows: FeaturedCatalogItem[]): Map<string, StoreItem> {
  const out = new Map<string, StoreItem>();
  for (const r of rows) {
    const rp = r.sale?.rp ?? r.rp ?? 0;
    const prices: Partial<Record<Currency, number>> = {};
    if (rp > 0) prices.RP = rp;
    if (r.ip && r.ip > 0) prices.IP = r.ip;
    if (!prices.RP && !prices.IP) continue;
    const chroma = r.subInventoryType === "RECOLOR";
    const category: StoreCategory =
      r.inventoryType === "CHAMPION"
        ? "CHAMPION"
        : r.inventoryType === "CHAMPION_SKIN"
          ? chroma
            ? "RECOLOR"
            : "CHAMPION_SKIN"
          : r.inventoryType === "BUNDLES"
            ? "BUNDLE"
            : "LOOT";
    const full = bundleValue(r);
    const was = r.sale?.rp !== undefined ? r.rp : full && full > rp ? full : undefined;
    const key = itemKey(r.inventoryType, r.itemId);
    out.set(key, {
      key,
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType ?? "",
      category,
      name: r.name,
      owned: !!r.owned,
      image: r.iconUrl?.startsWith("//") ? `https:${r.iconUrl}` : r.iconUrl?.startsWith("https://") ? r.iconUrl : undefined,
      releaseDate: r.releaseDate ?? 0,
      prices,
      regular: was ? { RP: was } : undefined,
      saleEnds: leavesAt(Date.parse(r.sale?.endDate ?? r.inactiveDate ?? "")),
      parts: r.bundleItems?.length,
      requires: r.requirements,
    });
  }
  return out;
}

/** What the client's purchase widget says about an item: its details, what it needs, and why it can't be bought now. */
export function fetchOffer(item: StoreItem): Promise<PurchasableItem> {
  return lcu.get<PurchasableItem>(`/lol-purchase-widget/v1/purchasable-item?inventoryType=${encodeURIComponent(item.inventoryType)}&itemId=${item.itemId}`);
}

/** The store changed since the item was picked, or didn't say what it asks for it; nothing was sent. */
class NotForSaleError extends Error {}

/** Buys one item; the server checks the balance (the client's own pre-checks are unreliable on 16.23). */
export async function buyItem(line: CartLine): Promise<void> {
  const m = line.item.mythic;
  if (m) {
    await buyMythic(m);
    return;
  }
  let key = { inventoryType: line.item.inventoryType, itemId: line.item.itemId, subInventoryType: line.item.subInventoryType };
  let price = line.price;
  let originalPrice = line.item.regular?.[line.currency] ?? line.price;
  if (["LOOT", "EMPORIUM", "BUNDLE", "BOOST", "CLASH", "RUNE_PAGE"].includes(line.item.category)) {
    // Loot is sold through the same purchase widget as champions and skins
    // (GET purchasable-item lists chests, keys and Hextech bundles with RP
    // options, tested 2026-11-26). Take the item key and prices exactly as the
    // widget gives them (bundles report originalPrice 0), and stop if it no
    // longer offers the item or the price changed.
    const offer = await fetchOffer(line.item).catch((e) => {
      throw e instanceof LcuError ? e : new NotForSaleError(typeof e === "string" ? e : (e as Error).message);
    });
    const detail = offer.purchaseOptions?.flatMap((o) => o.priceDetails ?? []).find((d) => d.price.currencyType === line.currency);
    if (!detail) throw new NotForSaleError("This item can't be bought with this currency any more.");
    if (detail.price.price !== line.price) throw new NotForSaleError(`The price changed to ${detail.price.price} ${line.currency}; reopen the Store.`);
    key = { ...detail.itemKey, subInventoryType: detail.itemKey.subInventoryType ?? "" };
    price = detail.price.price;
    originalPrice = detail.price.originalPrice;
  }
  await lcu.post("/lol-purchase-widget/v2/purchaseItems", {
    items: [
      {
        itemKey: key,
        quantity: 1,
        source: "cdp",
        purchaseCurrencyInfo: { currencyType: line.currency, price, originalPrice, purchasable: true },
      },
    ],
  });
}

/**
 * Buys one Mythic Shop entry through the League client's shop plugin.
 *
 * 1.4.x sent `paymentOptions` as a single key, which the shop rejected. The
 * shop server's purchase request (ChemtechShoppe PurchaseRequestDto) takes
 * `paymentOptionsKeys: string[]` and an `idempotencyId`, so that shape goes
 * first; the older shapes are tried only when the client turns the request
 * down as malformed (400/422). Every attempt carries the same idempotencyId,
 * so the server never charges twice for one click. If every attempt fails,
 * the store is read again: when the entry is owned now, the purchase went
 * through after all.
 */
async function buyMythic(m: NonNullable<StoreItem["mythic"]>): Promise<void> {
  const idempotencyId = crypto.randomUUID();
  const base = { storeId: m.storeId, catalogEntryId: m.entryId, quantity: 1, idempotencyId };
  const bodies = [
    { ...base, paymentOptionsKeys: [m.paymentKey] },
    { ...base, paymentOptionsKeys: [m.paymentKey], paymentOptions: [m.paymentKey], purchaseTimeOut: 30 },
    { ...base, paymentOptions: m.paymentKey, purchaseTimeOut: 30 },
  ];
  let firstError: unknown = null;
  for (const body of bodies) {
    try {
      await lcu.post("/lol-shoppefront/v1/purchases", body);
      return;
    } catch (e) {
      firstError ??= e;
      const status = e instanceof LcuError ? e.status : undefined;
      if (status !== 400 && status !== 422) break;
    }
  }
  const stores = await lcu.get<{ data?: ShoppeStore[] }>("/lol-shoppefront/v1/stores").catch(() => null);
  const entry = stores?.data?.find((s) => s.id === m.storeId)?.catalogEntries.find((e) => e.id === m.entryId);
  if (entry && entry.purchaseUnits.every((u) => u.fulfillment.ownedQuantity >= Math.max(1, u.fulfillment.maxQuantity))) return;
  throw firstError;
}

/** GET /lol-purchase-widget/v1/purchasable-item (only the fields used). */
export interface PurchasableItem {
  item?: { name?: string; description?: string; owned?: boolean };
  /** A bundle's parts. */
  bundledItems?: { inventoryType: string; itemId: number; name?: string; owned?: boolean; bundledItemPrice?: { quantity?: number } | null }[] | null;
  /** What the item needs (a chroma: its champion and skin), with whether each is owned. */
  dependencies?: { inventoryType: string; itemId: number; name?: string; owned?: boolean }[];
  /** E.g. "validation.item.not.enough.currency", "validation.item.owned". */
  validationErrors?: { id: string }[];
  purchaseOptions?: {
    priceDetails?: {
      itemKey: { inventoryType: string; itemId: number; subInventoryType?: string };
      price: { currencyType: string; price: number; originalPrice: number };
    }[];
  }[];
}

const WALLET_KEY: Record<Currency, string> = { IP: "lol_blue_essence", RP: "RP", ME: "lol_mythic_essence" };
/** What has to be owned first goes first: a champion before its skin, a skin before its chroma. */
const ORDER: Partial<Record<StoreCategory, number>> = { CHAMPION: 0, CHAMPION_SKIN: 1, RECOLOR: 2 };

/**
 * How a run ended: "done"; "stopped" by the user; "behind", the client no longer keeps up; "unclear",
 * it never said whether the last item was bought.
 */
export type BuyEnd = "done" | "stopped" | "behind" | "unclear";

/**
 * Buys one after another, reporting each result, at the client's pace (lib/purchasePace). A line
 * with a quantity is bought one unit at a time, up to its first refusal. A purchase that got no
 * answer may have gone through: the wallet tells, and it is never sent again.
 */
export async function buyAll(
  lines: CartLine[],
  onResult: (l: CartLine, error: unknown | null) => void,
  shouldStop: () => boolean = () => false,
  tell: { item?: (l: CartLine) => void; behind?: (behind: boolean) => void } = {},
): Promise<BuyEnd> {
  const rest = clientPace({ on: () => !shouldStop(), onBehind: tell.behind });
  /** A purchase without an answer is looked into even after Stop: it may have gone through. */
  const look = clientPace({ onBehind: tell.behind });
  let took = 0;
  let wallet = await readWallet().catch(() => null);
  let errors = 0;
  let first = true;
  for (const l of [...lines].sort((a, b) => (ORDER[a.item.category] ?? 3) - (ORDER[b.item.category] ?? 3))) {
    const key = WALLET_KEY[l.currency];
    for (let n = 0; n < lineQuantity(l); n++) {
      if (!first) {
        wallet = await rest(took);
        if (!wallet && !shouldStop()) return "behind";
      }
      if (shouldStop()) return "stopped";
      first = false;
      tell.item?.(l);
      const asked = Date.now();
      try {
        await buyItem(l).finally(() => (took = Date.now() - asked));
        errors = 0;
        onResult(l, null);
      } catch (e) {
        const status = e instanceof LcuError ? (e.status ?? 0) : 0;
        // Our own checks throw plain errors before anything is sent; no status otherwise means no answer.
        const refused = (status >= 400 && status < 500) || e instanceof NotForSaleError;
        const before = wallet?.[key];
        const after = refused ? null : await look(Infinity);
        if (after && before !== undefined && before - (after[key] ?? 0) >= l.price && l.price > 0) {
          errors = 0;
          onResult(l, null);
          continue;
        }
        onResult(l, e);
        if (!refused && !status) return "unclear";
        errors = refused && status !== 429 ? 0 : errors + 1;
        if (errors >= 2 || status === 429 || (!refused && !after)) return "behind";
        break;
      }
    }
  }
  return "done";
}
