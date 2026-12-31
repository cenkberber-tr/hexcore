import { describe, expect, it } from "vitest";
import { isStackableLoot, lineQuantity, parseMythicShop, toBundleItems, toEmporiumItems, toExtraItems, toFeaturedItems, toLootItems, toStoreItems, type CatalogItem, type LootCatalogItem, type ShoppeStore } from "../store";

const ME = "8ce03930-7079-5e3f-a49b-d4721b00dbb3";
const unit = (itemId: string, price: number, owned = 0) => ({
  fulfillment: { itemId, name: itemId, ownedQuantity: owned, maxQuantity: 1 },
  paymentOptions: [{ key: "0-lol_mythic_essence", payments: [{ currencyId: ME, delta: price, finalDelta: price, name: "lol_mythic_essence" }] }],
});

describe("Featured bundles", () => {
  const bundle = (over: object) => ({ inventoryType: "BUNDLES", itemId: 1, name: "Set", ...over });
  it("measures a bundle's discount from the parts you don't own yet, as the client does", () => {
    const skin = { rp: 1350, quantity: 1 };
    const regular = (over: object) => toFeaturedItems([bundle(over)]).get("BUNDLES:1")?.regular;
    // An owned part adds nothing: the set costs what is left, so there is no discount.
    expect(regular({ rp: 1350, fullPrice: 1935, bundleItems: [skin, { rp: 585, quantity: 1, owned: true }] })).toBeUndefined();
    expect(regular({ rp: 1745, fullPrice: 2140, bundleItems: [skin, { rp: 790, quantity: 1 }] })).toEqual({ RP: 2140 });
    // Chroma bundles come without a full price.
    expect(regular({ rp: 1680, bundleItems: [skin, { rp: 290, quantity: 2 }] })).toEqual({ RP: 1930 });
  });
});

describe("Mythic Shop", () => {
  // Shapes as returned by GET /lol-shoppefront/v1/stores on patch 16.23.
  const stores: ShoppeStore[] = [
    {
      id: "daily",
      type: "PERSONALIZED_ROTATING",
      name: "MYTHIC_SHOPPE_DAILY_ROTATION_V4",
      rotatingStoreMetadata: { rotationCadence: "PT24H", nextRotationStartTime: "2026-11-25T00:00:00Z", slots: [{ catalogEntryIds: ["d1"] }] },
      catalogEntries: [
        { id: "d1", purchaseUnits: [unit("icon-a", 5)] },
        { id: "d2", purchaseUnits: [unit("icon-b", 5)] }, // not in today's slot
      ],
    },
    {
      id: "feat",
      type: "STANDARD",
      name: "MYTHIC_SHOPPE_FEATURED_25_8_V1",
      catalogEntries: [
        { id: "f1", endTime: "2999-01-01T00:00:00Z", purchaseUnits: [unit("skin-a", 150), unit("border-a", 0)] },
        { id: "f2", endTime: "2000-01-01T00:00:00Z", purchaseUnits: [unit("skin-b", 150)] }, // ended
        { id: "f3", endTime: "2999-01-01T00:00:00Z", purchaseUnits: [unit("emote-a", 25, 1)] },
      ],
    },
    { id: "pass", type: "STANDARD", name: "CLASSIC_PASS_2_TIER_1", catalogEntries: [{ id: "p1", purchaseUnits: [unit("x", 1)] }] },
  ];

  it("lists only live entries of Mythic Shop stores", () => {
    const r = parseMythicShop({ data: stores });
    expect(r.map((e) => e.entryId).sort()).toEqual(["d1", "f1", "f3"]);
  });

  it("reads section, price, payment key and ownership", () => {
    const r = parseMythicShop({ data: stores });
    const d1 = r.find((e) => e.entryId === "d1")!;
    expect(d1).toMatchObject({ section: "daily", price: 5, paymentKey: "0-lol_mythic_essence", storeId: "daily", contentId: "icon-a", owned: false });
    expect(r.find((e) => e.entryId === "f1")).toMatchObject({ section: "featured", price: 150, contentId: "skin-a" });
    expect(r.find((e) => e.entryId === "f3")!.owned).toBe(true);
  });

  it("keeps the client's order and card sizes", () => {
    const shop = (id: string, look: ShoppeStore["displayMetadata"], entries: string[]): ShoppeStore => ({
      id,
      type: "STANDARD",
      name: "MYTHIC_SHOPPE_FEATURED_X",
      displayMetadata: look,
      catalogEntries: entries.map((e) => ({ id: e, purchaseUnits: [unit(e, 5)], displayMetadata: e === "set" ? { shoppefront: { bundleType: "SKIN_WITH_BORDER_ICON" } } : {} })),
    });
    const r = parseMythicShop({
      data: [
        shop("z", {}, ["last"]),
        shop("b", { shoppefront: { storeOrder: 6, overrideTileSize: "default" }, rowMetadata: { set: { overrideTileSize: "large-square" } } }, ["set", "plain"]),
        shop("a", { shoppefront: { storeOrder: 4, overrideTileSize: "tall-tile" }, slotMetadata: { "0": { rowMetadata: { first: { overrideTileSize: "long-tile" } } } } }, ["first", "second"]),
      ],
    });
    expect(r.map((e) => [e.entryId, e.tile])).toEqual([["first", "long-tile"], ["second", "tall-tile"], ["set", "large-square"], ["plain", undefined], ["last", undefined]]);
    expect(r.find((e) => e.entryId === "set")!.withBorder).toBe(true);
  });
});

describe("catalog items", () => {
  const row = (x: Partial<CatalogItem>): CatalogItem => ({ itemId: 1, inventoryType: "CHAMPION_SKIN", name: "x", owned: false, active: true, prices: [{ cost: 975, currency: "RP" }], ...x });

  it("splits skins and chromas and drops unpriced or inactive rows", () => {
    const rows = [row({ itemId: 1 }), row({ itemId: 2, subInventoryType: "RECOLOR" }), row({ itemId: 3, prices: [] }), row({ itemId: 4, active: false })];
    expect(toStoreItems("CHAMPION_SKIN", rows, []).map((i) => i.itemId)).toEqual([1]);
    expect(toStoreItems("RECOLOR", rows, []).map((i) => i.itemId)).toEqual([2]);
  });

  it("applies sale prices and keeps the regular ones", () => {
    const [i] = toStoreItems("CHAMPION_SKIN", [row({ itemId: 1 })], [
      { item: { inventoryType: "CHAMPION_SKIN", itemId: 1 }, sale: { endDate: "2026-11-30", prices: [{ cost: 487, currency: "RP", discount: 0.5 }] } },
    ]);
    expect(i!.prices.RP).toBe(487);
    expect(i!.regular?.RP).toBe(975);
  });
});

describe("Store loot", () => {
  const row = (over: Partial<LootCatalogItem>): LootCatalogItem => ({
    itemId: 1,
    inventoryType: "BUNDLES",
    subInventoryType: "HEXTECH_BUNDLE",
    active: true,
    prices: [{ cost: 195, currency: "RP" }],
    localizations: { tr_TR: { name: "1 Hextech Seti" } },
    ...over,
  });

  it("lets chests, keys, orbs and bundles made only of them be bought more than once", () => {
    expect(isStackableLoot({ inventoryType: "HEXTECH_CRAFTING" })).toBe(true);
    expect(isStackableLoot({ inventoryType: "BUNDLES", bundled: { items: [{ inventoryType: "HEXTECH_CRAFTING", quantity: 5 }, { inventoryType: "HEXTECH_CRAFTING", quantity: 5 }] } })).toBe(true);
    // A Little Legend, an icon or an event pass can be owned once.
    expect(isStackableLoot({ inventoryType: "BUNDLES", bundled: { items: [{ inventoryType: "COMPANION", quantity: 1 }, { inventoryType: "CURRENCY", quantity: 1 }] } })).toBe(false);
    expect(isStackableLoot({ inventoryType: "BUNDLES", bundled: { items: [{ inventoryType: "EVENT_PASS", quantity: 1 }] } })).toBe(false);
    expect(isStackableLoot({ inventoryType: "BUNDLES", bundled: null })).toBe(false);
  });

  it("keeps priced Hextech items, fixes protocol-relative pictures and drops free and skin bundles", () => {
    const items = toLootItems(
      [
        row({ iconUrl: "//d392eissrffsyf.cloudfront.net/a.png", bundled: { items: [{ inventoryType: "HEXTECH_CRAFTING", quantity: 1 }] } }),
        row({ itemId: 2, subInventoryType: "SKIN_BUNDLE" }),
        row({ itemId: 3, inventoryType: "HEXTECH_CRAFTING", subInventoryType: "CHEST", prices: [{ cost: 0, currency: "RP" }] }),
        row({ itemId: 4, iconUrl: "g-m.jpg" }),
      ],
      "tr_TR",
    );
    expect(items.map((i) => i.itemId)).toEqual([1, 4]);
    expect(items[0]).toMatchObject({ name: "1 Hextech Seti", image: "https://d392eissrffsyf.cloudfront.net/a.png", prices: { RP: 195 }, stackable: true, category: "LOOT" });
    expect(items[1]!.image).toBeUndefined();
  });

  it("counts one for items that can't stack, whatever the cart says", () => {
    const base = toLootItems([row({ bundled: { items: [{ inventoryType: "HEXTECH_CRAFTING", quantity: 1 }] } })], "tr_TR")[0]!;
    expect(lineQuantity({ item: base, currency: "RP", price: 195, quantity: 3 })).toBe(3);
    expect(lineQuantity({ item: { ...base, stackable: false }, currency: "RP", price: 195, quantity: 3 })).toBe(1);
  });
});

// Shapes and prices as the client had them on 2026-12-22.
describe("Store bundles, boosts and the Emporium's chromas", () => {
  const bundle = (over: Partial<LootCatalogItem>): LootCatalogItem => ({ itemId: 9, inventoryType: "BUNDLES", subInventoryType: null, active: true, localizations: { tr_TR: { name: "b" } }, ...over });
  const part = (inventoryType: string, itemId: number, cost: number, discount = 0, quantity = 1) => ({ inventoryType, itemId, quantity, discountPrices: [{ cost, currency: "RP", discount }] });
  const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const volibear = bundle({
    subInventoryType: "CHROMA_BUNDLE",
    bundled: {
      flexible: true,
      items: [part("CHAMPION", 106, 292, 0.5), part("CHAMPION_SKIN", 106038, 1350), part("CHAMPION_SKIN", 106039, 290), ...[40, 41, 42, 43, 44, 45, 46].map((n) => part("CHAMPION_SKIN", 106000 + n, 165, 0.43))],
      minimumPrices: [{ cost: 0, currency: "RP" }],
    },
  });

  it("prices a flexible bundle by its unowned parts, as the client does", () => {
    const [i] = toBundleItems([volibear], "tr_TR", new Set(["CHAMPION:106"]), new Map());
    expect(i).toMatchObject({ prices: { RP: 2795 }, regular: { RP: 3670 }, owned: false, bundleTabs: ["skin"], bundleFor: { championId: 106, skinId: 106038 } });
  });

  it("never goes under the minimum price, and counts a bundle with nothing left as owned", () => {
    const b = bundle({ bundled: { flexible: true, items: [part("CHAMPION", 99, 260), part("SUMMONER_ICON", 1430, 12, 0.95), part("WARD_SKIN", 69, 640)], minimumPrices: [{ cost: 700, currency: "RP" }] } });
    const [i] = toBundleItems([b], "tr_TR", new Set(["CHAMPION:99"]), new Map());
    expect(i).toMatchObject({ prices: { RP: 700 }, regular: { RP: 890 }, bundleTabs: ["champion", "accessory"] });
    expect(toBundleItems([b], "tr_TR", new Set(["CHAMPION:99", "SUMMONER_ICON:1430", "WARD_SKIN:69"]), new Map())[0]!.owned).toBe(true);
  });

  it("leaves out TFT bundles and those of the loot tab", () => {
    const tft = bundle({ subInventoryType: "SKIN_BUNDLE", bundled: { flexible: true, items: [part("TFT_MAP_SKIN", 9, 966)] } });
    expect(toBundleItems([tft, { ...volibear, subInventoryType: "HEXTECH_BUNDLE" }], "tr_TR", new Set(), new Map())).toEqual([]);
  });

  it("lists boosts with their sale, Clash tickets and the rune page, but no TFT currency", () => {
    const items = toExtraItems(
      [
        bundle({ itemId: 3, inventoryType: "BOOST", duration: 7, tags: ["XP"], prices: [{ cost: 1020, currency: "RP" }], sale: { endDate: soon, prices: [{ cost: 510, currency: "RP" }] } }),
        bundle({ itemId: 1, inventoryType: "CURRENCY", subInventoryType: "lol_clash_tickets", prices: [{ cost: 975, currency: "IP" }, { cost: 195, currency: "RP" }] }),
        bundle({ itemId: 3, inventoryType: "CURRENCY", subInventoryType: "tft_star_fragments", prices: [{ cost: 625, currency: "RP" }] }),
        bundle({ itemId: 1, inventoryType: "SPELL_BOOK_PAGE", prices: [{ cost: 590, currency: "RP" }] }),
      ],
      "tr_TR",
    );
    expect(items.map((i) => i.category)).toEqual(["BOOST", "CLASH", "RUNE_PAGE"]);
    expect(items[0]).toMatchObject({ prices: { RP: 510 }, regular: { RP: 1020 }, boost: { unit: "day", amount: 7 } });
    expect(items[1]!.prices).toEqual({ RP: 195, IP: 975 });
  });

  it("sells chromas for Blue Essence only while the Emporium is open", () => {
    const chroma = (endDate: string) => bundle({ itemId: 32009, inventoryType: "CHAMPION_SKIN", subInventoryType: "RECOLOR", prices: [{ cost: 290, currency: "RP" }], sale: { endDate, prices: [{ cost: 2000, currency: "IP" }] } });
    expect(toEmporiumItems([chroma(soon)], "tr_TR")[0]).toMatchObject({ prices: { IP: 2000, RP: 290 }, emporium: "chroma" });
    expect(toEmporiumItems([chroma("2020-01-01T00:00:00Z")], "tr_TR")).toEqual([]);
  });

  it("doesn't call an added Blue Essence price a sale", () => {
    const row: CatalogItem = { itemId: 32009, inventoryType: "CHAMPION_SKIN", subInventoryType: "RECOLOR", name: "x", owned: false, active: true, prices: [{ cost: 290, currency: "RP" }] };
    const [i] = toStoreItems("RECOLOR", [row], [{ item: { inventoryType: "CHAMPION_SKIN", itemId: 32009 }, sale: { endDate: soon, prices: [{ cost: 2000, currency: "IP", discount: 0 }] } }]);
    expect(i).toMatchObject({ prices: { RP: 290, IP: 2000 } });
    expect(i!.regular).toBeUndefined();
  });
});
