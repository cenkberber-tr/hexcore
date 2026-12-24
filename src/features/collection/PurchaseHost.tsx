// The purchase window over any page, as in the client: a lock on something you don't have opens it
// where you are. The Store has its own (it also serves the cart and items outside the catalog).
import { useEffect, useState } from "react";
import { create } from "zustand";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { itemKey, toStoreItems, type CatalogItem, type Currency, type Sale, type StoreCategory, type StoreItem } from "@/lib/store";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { PurchaseDialog, UnlockedDialog, type TileArt } from "./PurchaseDialog";

export interface PurchaseWish {
  category: Extract<StoreCategory, "CHAMPION" | "CHAMPION_SKIN" | "RECOLOR" | "SUMMONER_ICON" | "WARD_SKIN" | "EMOTE" | "STATSTONE">;
  itemId: number;
  name: string;
  art: TileArt;
}

const usePurchase = create<{ wish: PurchaseWish | null }>(() => ({ wish: null }));
/** Opens the purchase window for something the store sells. */
export const openPurchase = (wish: PurchaseWish) => usePurchase.setState({ wish });

const typeOf = (c: PurchaseWish["category"]) => (c === "RECOLOR" ? "CHAMPION_SKIN" : c);

export function PurchaseHost() {
  const wish = usePurchase((s) => s.wish);
  const [open, setOpen] = useState<{ item: StoreItem; wish: PurchaseWish } | null>(null);
  const [last, setLast] = useState<{ item: StoreItem; wish: PurchaseWish } | null>(null);
  const [unlocked, setUnlocked] = useState<StoreItem | null>(null);
  const wallet = useLcuQuery<Record<string, number>>(wish || open ? '/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence","lol_mythic_essence"]' : null);

  useEffect(() => {
    if (!wish) return;
    let alive = true;
    const type = typeOf(wish.category);
    Promise.all([lcu.get<CatalogItem[]>(`/lol-catalog/v1/items/${type}`), lcu.get<Sale[]>("/lol-store/v1/catalog/sales").catch(() => [])])
      .then(([rows, sales]) => {
        if (!alive) return;
        const item = toStoreItems(wish.category, rows.filter((r) => r.itemId === wish.itemId), sales).find((i) => i.key === itemKey(type, wish.itemId));
        if (item) {
          setOpen({ item, wish });
          setLast({ item, wish });
        } else notify.info(t("This isn't sold right now."));
      })
      .catch((e) => alive && notify.error(t("Could not open the purchase window"), errorMessage(e)))
      .finally(() => alive && usePurchase.setState({ wish: null }));
    return () => {
      alive = false;
    };
  }, [wish]);

  if (!last) return null;
  const has: Record<Currency, number> = { IP: wallet.data?.lol_blue_essence ?? 0, RP: wallet.data?.RP ?? 0, ME: wallet.data?.lol_mythic_essence ?? 0 };
  return (
    <>
      <PurchaseDialog
        item={open?.item ?? null}
        name={last.wish.name}
        art={last.wish.art}
        wallet={has}
        onClose={() => setOpen(null)}
        onBought={(i) => {
          setOpen(null);
          setUnlocked(i);
        }}
      />
      <UnlockedDialog item={unlocked} name={last.wish.name} art={last.wish.art} onClose={() => setUnlocked(null)} />
    </>
  );
}
