// Starred skins you don't own are a wish list: when one of them goes on sale, Hexcore says so once
// for each sale (hooks/useSkinSales). Pure; the lists are the Store's own.
import { toStoreItems, type CatalogItem, type Sale } from "@/lib/store";

export interface SkinSale {
  skinId: number;
  name: string;
  /** RP now, and before the sale. */
  price: number;
  was: number;
  /** When it ends (epoch ms), 0 when it isn't said. */
  ends: number;
  /** The same for as long as this sale runs. */
  key: string;
}

const saleKey = (s: Sale) => `${s.item.itemId}:${s.sale.endDate}`;
const endOf = (s: Sale) => Date.parse(s.sale.endDate) || 0;

/** The starred skins on sale now that weren't told yet: worth asking for the client's big skin list. */
export function salesToLookAt(starred: number[], sales: Sale[], told: string[], now: number): Sale[] {
  const want = new Set(starred);
  return sales.filter((s) => s.item.inventoryType === "CHAMPION_SKIN" && want.has(s.item.itemId) && !(endOf(s) && endOf(s) <= now) && !told.includes(saleKey(s)));
}

/** Those of them you can buy and that really cost less, the biggest discount first. */
export function skinSales(sales: Sale[], rows: CatalogItem[]): SkinSale[] {
  const by = new Map(sales.map((s) => [s.item.itemId, s]));
  return toStoreItems("CHAMPION_SKIN", rows.filter((r) => by.has(r.itemId)), sales)
    .flatMap((i): SkinSale[] => {
      const [price, was, sale] = [i.prices.RP ?? 0, i.regular?.RP ?? 0, by.get(i.itemId)!];
      return i.owned || !price || price >= was ? [] : [{ skinId: i.itemId, name: i.name, price, was, ends: endOf(sale), key: saleKey(sale) }];
    })
    .sort((a, b) => a.price / a.was - b.price / b.was);
}

export const percentOff = (s: SkinSale) => Math.round((1 - s.price / s.was) * 100);

/** What was told, without the sales that are over. */
export function stillTold(told: string[], now: number): string[] {
  return told.filter((k) => !(Date.parse(k.slice(k.indexOf(":") + 1)) <= now));
}
