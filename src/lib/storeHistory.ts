// The Store's purchase history and refunds (src-tauri/src/storefront.rs): what was bought, what of it
// can still be given back, and what the store says when it refuses. Pure, but for the two calls.
import { invoke } from "@tauri-apps/api/core";
import { t, tk } from "@/i18n";

export interface StorePurchase {
  transactionId: string | number;
  inventoryType?: string;
  itemId?: number;
  amountSpent?: number | string;
  /** "RP", "IP" (Blue Essence), "ME" (Mythic Essence) or "Loot". */
  currencyType?: string;
  datePurchased?: string;
  datePurchasedIso8601?: string;
  quantity?: number;
  refundable?: boolean;
  refundMessage?: string;
  /** Costs one of the account's refunds; so it does unless the store says no. */
  requiresToken?: boolean;
  tags?: string[];
}
export interface StoreHistory {
  transactions?: StorePurchase[] | null;
  refundCreditsRemaining?: number;
}

export const storeHistory = () => invoke<StoreHistory>("store_history");
export const refundPurchase = (p: StorePurchase) => invoke<unknown>("store_refund", { transactionId: p.transactionId, inventoryType: p.inventoryType ?? "" });

export const canRefund = (p: StorePurchase) => !!p.refundable && !p.tags?.includes("non-refundable") && !!p.inventoryType;

/** A purchase's currency in words; null for what came from Loot. */
export const currencyOf = (p: StorePurchase) => (p.currencyType === "Loot" ? null : p.currencyType === "IP" ? t("Blue Essence") : p.currencyType === "ME" ? t("Mythic Essence") : (p.currencyType ?? ""));

const TYPES: Record<string, string> = {
  CHAMPION: tk("Champion"),
  CHAMPION_SKIN: tk("Skin"),
  RECOLOR: tk("Chroma"),
  SUMMONER_ICON: tk("Summoner Icon"),
  WARD_SKIN: tk("Ward Skin"),
  EMOTE: tk("Emote"),
  STATSTONE: tk("Eternals"),
};
const OTHER = tk("Store item");
/** What kind of thing was bought. */
export const typeOf = (p: StorePurchase) => t(TYPES[p.inventoryType ?? ""] ?? OTHER);

const FRESH_MS = 10 * 60_000;
/** Just bought: the store says no at first and takes it back a few minutes later (seen 2026-12-29). */
export function refundPending(p: StorePurchase, now = Date.now()): boolean {
  const age = now - Date.parse(p.datePurchasedIso8601 ?? "");
  return !canRefund(p) && !p.tags?.includes("non-refundable") && !/REFUNDED/.test(p.refundMessage ?? "") && Math.abs(age) < FRESH_MS;
}

/** Why a purchase has no refund button. */
export function refundState(p: StorePurchase, now = Date.now()): string {
  if (refundPending(p, now)) return t("Not refundable yet");
  return p.refundMessage?.includes("ALREADY_REFUNDED") || p.refundMessage?.includes("REFUNDED_TEXT") ? t("Refunded") : t("Not Refundable");
}

/** The store's refusal, in the client's words. */
export function refundError(raw: string): string {
  if (/inventoryTypeNotRefundable|NONREFUNDABLE/i.test(raw)) return t("Not Refundable");
  if (/alreadyRefunded|ALREADY_REFUNDED/i.test(raw)) return t("Already refunded");
  if (/queue/i.test(raw)) return t("Unable to refund an item while in game queue.");
  if (/cooldown/i.test(raw)) return t("Please wait a few minutes before trying to refund this item.");
  return t("There appears to be a problem with your refund, please retry in a few minutes or contact player support for assistance.");
}
