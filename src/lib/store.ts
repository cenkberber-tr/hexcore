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

export type StoreCategory = "CHAMPION" | "CHAMPION_SKIN" | "RECOLOR" | "SUMMONER_ICON" | "WARD_SKIN" | "EMOTE" | "STATSTONE" | "MYTHIC" | "LOOT" | "EMPORIUM" | "BUNDLE";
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
  releaseDate?: number;
  prices?: { cost: number; currency: string }[];
}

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
  releaseDate: number;
  /** Current price per currency (sale price if on sale). */
  prices: Partial<Record<Currency, number>>;
  /** Regular price per currency, when on sale. */
  regular?: Partial<Record<Currency, number>>;
  saleEnds?: string;
  /** Can be bought more than once (chests, keys, orbs and bundles made only of those). */
  stackable?: boolean;
  /** Essence Emporium entries: which of its lists the item is in. */
  emporium?: EmporiumGroup;
  /** What must be owned first (a chroma's skin and champion). */
  requires?: { inventoryType: string; itemId: number }[];
  /** Mythic shop entries: where and how to buy it. */
  mythic?: { storeId: string; entryId: string; paymentKey: string; section: MythicSection; endsAt: string | null; contentId: string };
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
};

export const itemKey = (inventoryType: string, itemId: number) => `${inventoryType}:${itemId}`;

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
      releaseDate: r.releaseDate ?? 0,
      prices,
    };
    const sale = saleBy.get(item.key);
    if (sale) {
      item.regular = { ...prices };
      for (const p of sale.sale.prices) if (p.currency === "IP" || p.currency === "RP") item.prices[p.currency] = p.cost;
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

export interface ShoppeStore {
  id: string;
  type: string;
  name: string;
  rotatingStoreMetadata?: { rotationCadence: string; nextRotationStartTime: string; slots: { catalogEntryIds: string[] }[] };
  catalogEntries: {
    id: string;
    endTime?: string;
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
}

const SECTION: Record<string, MythicSection> = { PT24H: "daily", PT168H: "weekly", PT336H: "biweekly" };

/** Everything for sale for Mythic Essence right now (from GET /lol-shoppefront/v1/stores): featured items and this account's rotations. */
export function parseMythicShop(res: { data?: ShoppeStore[] }): MythicEntry[] {
  const now = Date.now();
  const out: MythicEntry[] = [];
  for (const store of res.data ?? []) {
    if (!store.name.startsWith("MYTHIC_SHOPPE")) continue;
    const rotating = store.type === "PERSONALIZED_ROTATING";
    const meta = store.rotatingStoreMetadata;
    const live = rotating ? new Set(meta?.slots.flatMap((s) => s.catalogEntryIds) ?? []) : null;
    for (const e of store.catalogEntries) {
      if (live ? !live.has(e.id) : e.endTime && Date.parse(e.endTime) < now) continue;
      const unit = e.purchaseUnits[0];
      const option = unit?.paymentOptions.find((o) => o.payments.some((p) => p.currencyId === MYTHIC_ESSENCE_ID || p.name === "lol_mythic_essence"));
      const pay = option?.payments[0];
      if (!unit || !option || !pay) continue;
      out.push({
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
  prices?: { cost: number; currency: string }[];
  localizations?: Record<string, { name: string; description?: string }>;
  bundled?: { items?: { inventoryType: string; quantity: number }[] } | null;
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
export const LOOT_CATALOG_PATH = '/lol-store/v1/catalog?inventoryType=["BUNDLES","HEXTECH_CRAFTING"]';

export function toLootItems(rows: LootCatalogItem[], locale: string): StoreItem[] {
  const out: StoreItem[] = [];
  for (const r of rows) {
    if (!r.active) continue;
    if (r.inventoryType === "BUNDLES" && r.subInventoryType !== "HEXTECH_BUNDLE") continue;
    const rp = r.prices?.find((p) => p.currency === "RP")?.cost ?? 0;
    if (rp <= 0) continue;
    const name = r.localizations?.[locale]?.name ?? Object.values(r.localizations ?? {})[0]?.name ?? String(r.itemId);
    out.push({
      key: itemKey(r.inventoryType, r.itemId),
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType ?? "",
      category: "LOOT",
      name,
      owned: false,
      // Older entries use protocol-relative URLs ("//d392…cloudfront.net/…"); a few have a bare file name, which can't be loaded.
      image: r.iconUrl?.startsWith("//") ? `https:${r.iconUrl}` : r.iconUrl?.startsWith("https://") ? r.iconUrl : undefined,
      releaseDate: r.releaseDate ? Date.parse(r.releaseDate) : 0,
      prices: { RP: rp },
      saleEnds: r.inactiveDate ?? undefined,
      stackable: isStackableLoot(r),
    });
  }
  return out;
}

/**
 * The Essence Emporium: the store catalog's Blue-Essence-only items that are
 * there for a limited time (tested 2026-12-12: 86 items, all with an
 * inactiveDate and a "sale" ending with it: titles, emotes, a banner, icons,
 * mystery icon/ward, mini icon chests, two skins and Emerald chromas). The
 * client groups them as accessories, loot, skins and chromas.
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
    if (!r.active || !r.inactiveDate || Date.parse(r.inactiveDate) < Date.now()) continue;
    const prices = r.prices ?? [];
    const ip = prices.find((p) => p.currency === "IP")?.cost ?? 0;
    if (ip <= 0 || prices.some((p) => p.currency === "RP" && p.cost > 0)) continue;
    const group: EmporiumGroup =
      r.inventoryType === "CHAMPION_SKIN" ? (r.subInventoryType === "RECOLOR" ? "chroma" : "skin") : r.inventoryType === "HEXTECH_CRAFTING" ? "loot" : "addon";
    const name = r.localizations?.[locale]?.name ?? Object.values(r.localizations ?? {})[0]?.name ?? String(r.itemId);
    out.push({
      key: itemKey(r.inventoryType, r.itemId),
      itemId: r.itemId,
      inventoryType: r.inventoryType,
      subInventoryType: r.subInventoryType ?? "",
      category: "EMPORIUM",
      name,
      owned: false,
      image: r.iconUrl?.startsWith("//") ? `https:${r.iconUrl}` : r.iconUrl?.startsWith("https://") ? r.iconUrl : undefined,
      skinId: group === "skin" ? r.itemId : undefined,
      releaseDate: r.releaseDate ? Date.parse(r.releaseDate) : 0,
      prices: { IP: ip },
      saleEnds: r.inactiveDate,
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
      saleEnds: r.sale?.endDate ?? r.inactiveDate,
      requires: r.requirements,
    });
  }
  return out;
}

/** What the client's purchase widget says about an item: its details, what it needs, and why it can't be bought now. */
export function fetchOffer(item: StoreItem): Promise<PurchasableItem> {
  return lcu.get<PurchasableItem>(`/lol-purchase-widget/v1/purchasable-item?inventoryType=${encodeURIComponent(item.inventoryType)}&itemId=${item.itemId}`);
}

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
  if (line.item.category === "LOOT" || line.item.category === "EMPORIUM" || line.item.category === "BUNDLE") {
    // Loot is sold through the same purchase widget as champions and skins
    // (GET purchasable-item lists chests, keys and Hextech bundles with RP
    // options, tested 2026-11-26). Take the item key and prices exactly as the
    // widget gives them (bundles report originalPrice 0), and stop if it no
    // longer offers the item or the price changed.
    const offer = await fetchOffer(line.item);
    const detail = offer.purchaseOptions?.flatMap((o) => o.priceDetails ?? []).find((d) => d.price.currencyType === line.currency);
    if (!detail) throw new Error("This item can't be bought with this currency any more.");
    if (detail.price.price !== line.price) throw new Error(`The price changed to ${detail.price.price} ${line.currency}; reopen the Store.`);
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

/**
 * Buys one after another, reporting each result. A line with a quantity is
 * bought one unit at a time (each a normal single purchase, checked by the
 * client), and stops at the first failure so a missing balance isn't retried.
 */
export async function buyAll(lines: CartLine[], onResult: (l: CartLine, error: unknown | null) => void): Promise<void> {
  for (const l of lines) {
    for (let n = 0; n < lineQuantity(l); n++) {
      try {
        await buyItem(l);
        onResult(l, null);
      } catch (e) {
        onResult(l, e);
        break;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}
