// The Store's cart: items picked on any store tab, bought together. It lives
// outside the page because its button sits in the sub-tab row (where the
// client has "Buy RP"), while the page shows the items and does the buying.
import { create } from "zustand";
import { lineQuantity, MAX_QUANTITY, type CartLine, type Currency, type StoreItem } from "@/lib/store";

/** A cart line with the name shown for it (champion and skin names come from game data). */
export type CartEntry = CartLine & { label: string };

export interface Buying {
  done: number;
  total: number;
  /** The item under way. */
  now?: { label: string; image?: string };
  /** The client answers slowly: the next item waits for it. */
  behind?: boolean;
}
export interface BuyResult {
  bought: string[];
  failed: { label: string; why: string }[];
  /** Units still in the cart. */
  left: number;
  /** What there is to say about the end, when it wasn't the usual one. */
  note?: string;
}

interface StoreCartState {
  lines: Map<string, CartEntry>;
  /** The "Buy n items?" confirmation is open. */
  confirm: boolean;
  /** Progress while buying. */
  buying: Buying | null;
  /** How the last run ended, until its card is closed. */
  result: BuyResult | null;
  showResult: (r: BuyResult) => void;
  closeResult: () => void;
  /** Its progress card was closed: the notifications show it. */
  away: boolean;
  putAway: () => void;
  /** Asked to stop: the item under way is finished, the rest stay in the cart. */
  stopping: boolean;
  stop: () => void;
  /** Click on a tile: add it; again removes it, or for stackable items (chests, keys…) adds one more. */
  toggle: (item: StoreItem, label: string) => void;
  /** Ctrl/Shift multi-select: put these items in the cart (once each) or take them out. */
  setMany: (items: { item: StoreItem; label: string }[], on: boolean) => void;
  setQuantity: (key: string, quantity: number) => void;
  /** One unit bought: it leaves the cart. */
  takeOne: (key: string) => void;
  /** Blue Essence ↔ RP, when the item has both prices. */
  switchCurrency: (key: string) => void;
  /** Brings the lines in step with a newer catalogue: prices, and what is owned by now leaves. */
  sync: (current: ReadonlyMap<string, StoreItem>) => void;
  /** The account it was filled on: another one starts with an empty cart. */
  owner: string | null;
  ownedBy: (puuid: string) => void;
  clear: () => void;
  setConfirm: (open: boolean) => void;
  setBuying: (b: Buying | null) => void;
}

function newLine(i: StoreItem, label: string): CartEntry {
  // Mythic items take Mythic Essence; others Blue Essence when they can, else RP.
  const currency: Currency = i.prices.ME ? "ME" : i.prices.IP ? "IP" : "RP";
  return { item: i, currency, price: i.prices[currency] ?? 0, label };
}

export const useStoreCart = create<StoreCartState>((set) => ({
  lines: new Map(),
  confirm: false,
  buying: null,
  result: null,
  showResult: (result) => set({ result }),
  closeResult: () => set({ result: null }),
  away: false,
  putAway: () => set({ away: true }),
  stopping: false,
  stop: () => set((s) => (s.buying ? { stopping: true } : s)),
  toggle: (i, label) =>
    set(({ lines }) => {
      const n = new Map(lines);
      const line = n.get(i.key);
      if (line && i.stackable) n.set(i.key, { ...line, quantity: Math.min(MAX_QUANTITY, lineQuantity(line) + 1) });
      else if (line) n.delete(i.key);
      else n.set(i.key, newLine(i, label));
      return { lines: n };
    }),
  setMany: (items, on) =>
    set(({ lines }) => {
      const n = new Map(lines);
      for (const { item: i, label } of items) {
        if (!on) n.delete(i.key);
        else if (!n.has(i.key) && !i.owned) n.set(i.key, newLine(i, label));
      }
      return { lines: n };
    }),
  setQuantity: (key, q) =>
    set(({ lines }) => {
      const n = new Map(lines);
      const l = n.get(key);
      if (!l) return {};
      if (q <= 0) n.delete(key);
      else n.set(key, { ...l, quantity: Math.min(MAX_QUANTITY, q) });
      return { lines: n };
    }),
  takeOne: (key) =>
    set(({ lines }) => {
      const l = lines.get(key);
      if (!l) return {};
      const n = new Map(lines);
      if (lineQuantity(l) > 1) n.set(key, { ...l, quantity: lineQuantity(l) - 1 });
      else n.delete(key);
      return { lines: n };
    }),
  switchCurrency: (key) =>
    set(({ lines }) => {
      const l = lines.get(key);
      if (!l || l.currency === "ME") return {};
      const other: Currency = l.currency === "IP" ? "RP" : "IP";
      const price = l.item.prices[other];
      if (!price) return {};
      return { lines: new Map(lines).set(key, { ...l, currency: other, price }) };
    }),
  sync: (current) =>
    set((s) => {
      if (s.buying) return s;
      let changed = false;
      const n = new Map(s.lines);
      for (const [key, l] of s.lines) {
        const item = current.get(key);
        if (!item || l.item.mythic) continue;
        const price = item.prices[l.currency];
        if (item.owned && !item.stackable) n.delete(key);
        // No longer sold for this currency: its other price, if it has one.
        else if (!price && (item.prices.IP || item.prices.RP)) n.set(key, { ...newLine(item, l.label), quantity: l.quantity });
        else if (price && price !== l.price) n.set(key, { ...l, item, price });
        else continue;
        changed = true;
      }
      return changed ? { lines: n } : s;
    }),
  owner: null,
  ownedBy: (puuid) => set((s) => (s.owner === puuid ? s : { owner: puuid, ...(s.owner ? { lines: new Map(), confirm: false } : {}) })),
  clear: () => set({ lines: new Map() }),
  setConfirm: (confirm) => set({ confirm }),
  // Every run begins with its card shown.
  setBuying: (buying) => set((s) => (buying ? (s.buying ? { buying } : { buying, away: false, result: null }) : { buying, stopping: false, away: false })),
}));

/** Totals per currency and the number of units in the cart. */
export function cartTotals(lines: CartEntry[]) {
  const total: Record<Currency, number> = { IP: 0, RP: 0, ME: 0 };
  for (const l of lines) total[l.currency] += l.price * lineQuantity(l);
  return { total, units: lines.reduce((n, l) => n + lineQuantity(l), 0) };
}
