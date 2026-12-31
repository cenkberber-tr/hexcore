// The client's purchase window and its "Item unlocked!" window.
//
// A tile opens the purchase window: champions and skins show their splash art
// above the name (the client's tall layout), everything else a picture beside
// it. The price buttons buy straight away, as in the client; the client's
// purchase widget is asked first what the item needs and whether it can be
// bought, and its answer is shown the way the client shows it ("Not enough
// BE"). Hexcore adds "Add to cart" for buying several things at once.
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Eye, ShoppingCart, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { GameImage, Spinner } from "@/components/ui";
import { DURATION, useReduceMotion } from "@/components/motion";
import { errorMessage, formatNumber } from "@/lib/format";
import { buyItem, fetchOffer, type Currency, type PurchasableItem, type StoreItem } from "@/lib/store";
import { CURRENCY_ICON } from "@/shell/StoreSubNav";
import { useStoreCart } from "@/stores/storeCart";
import { t } from "@/i18n";

/** The short names the client uses on buttons and balances ("651 BE"). */
export const shortCurrency = (c: Currency) => (c === "IP" ? t("BE") : c === "ME" ? t("ME") : "RP");

export interface TileArt {
  src: string | null;
  /** Splash art that fills the frame (champions, skins), rather than a picture inside it. */
  cover: boolean;
  /** A figure that nearly fills its tile (chromas). */
  large?: boolean;
}

export function PurchaseDialog({
  item,
  name,
  art,
  wallet,
  onClose,
  onBought,
  onPreview,
}: {
  item: StoreItem | null;
  name: string;
  art: TileArt;
  wallet: Record<Currency, number>;
  onClose: () => void;
  onBought: (item: StoreItem) => void;
  onPreview?: () => void;
}) {
  // Kept while the dialog closes, so its content doesn't vanish mid-animation.
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);
  const it = item ?? shown;
  const [offer, setOffer] = useState<PurchasableItem | null>(null);
  const [busy, setBusy] = useState<Currency | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<Currency | null>(null);
  const inCart = useStoreCart((s) => (it ? s.lines.has(it.key) : false));

  useEffect(() => {
    if (!item) return;
    setOffer(null);
    setError(null);
    setHover(null);
    let alive = true;
    fetchOffer(item)
      .then((o) => alive && setOffer(o))
      .catch(() => alive && setOffer({}));
    return () => {
      alive = false;
    };
  }, [item]);

  if (!it) return null;
  const currencies = (["RP", "IP", "ME"] as const).filter((c) => it.prices[c]);
  // A bundle costs what its unowned parts cost: the client's answer counts, the tile's price until then.
  const priceOf = (c: Currency) =>
    (it.category === "BUNDLE" && offer?.purchaseOptions?.flatMap((o) => o.priceDetails ?? []).find((d) => d.price.currencyType === c)?.price.price) || (it.prices[c] ?? 0);
  const parts = offer?.bundledItems ?? [];
  const missing = (offer?.dependencies ?? []).filter((d) => d.owned === false);
  const refused = (offer?.validationErrors ?? []).map((v) => v.id).filter((id) => id !== "validation.item.not.enough.currency");
  const owned = it.owned || refused.includes("validation.item.owned") || offer?.item?.owned === true;
  const canAfford = (c: Currency) => priceOf(c) <= wallet[c];
  const blocked = owned || missing.length > 0;
  const focus = hover ?? currencies.find(canAfford) ?? currencies[0] ?? null;
  const wide = art.cover;

  async function buy(c: Currency) {
    setBusy(c);
    setError(null);
    try {
      await buyItem({ item: it!, currency: c, price: priceOf(c) });
      onBought(it!);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const notes = (
    <>
      {it.category === "BUNDLE" && (
        // What is in it, owned parts dimmed, two side by side where they are many; its place is kept
        // while the client answers.
        <div
          className={`w-full content-start overflow-y-auto overflow-x-hidden text-[12px] leading-[18px] text-gold-1 ${wide ? "text-center" : ""} ${(it.parts ?? 0) > 4 ? "grid grid-cols-2 gap-x-[12px]" : ""}`}
          style={{ height: it.parts ? Math.min(8, it.parts > 4 ? Math.ceil(it.parts / 2) : it.parts) * 18 + 2 : 74 }}
        >
          {parts.map((p) => (
            <div key={`${p.inventoryType}:${p.itemId}`} title={p.name} className={`truncate ${p.owned ? "text-grey-2" : ""}`}>
              {p.name}
              {(p.bundledItemPrice?.quantity ?? 1) > 1 && ` ×${p.bundledItemPrice!.quantity}`}
              {p.owned && ` (${t("Owned")})`}
            </div>
          ))}
        </div>
      )}
      {owned && <p className="text-[12px] text-teal-soft">{t("You already own this.")}</p>}
      {missing.map((d) => (
        <p key={`${d.inventoryType}:${d.itemId}`} className="text-[12px] text-loss">
          * {t("Requires {name}", { name: d.name ?? `${d.inventoryType} ${d.itemId}` })}
        </p>
      ))}
    </>
  );

  const buttons = (
    <div className={`flex flex-col gap-[8px] ${wide ? "items-center" : "items-start"}`}>
      <p className="text-[12px] text-grey-1">{t("This purchase grants a license to this digital content.")}</p>
      <div className="flex flex-wrap gap-[10px]">
        {currencies.map((c) => {
          const ok = canAfford(c) && !blocked;
          return (
            <button
              key={c}
              type="button"
              data-sound="purchase"
              disabled={!ok || !!busy || !offer}
              onMouseEnter={() => setHover(c)}
              onMouseLeave={() => setHover(null)}
              onClick={() => void buy(c)}
              className="flex h-[38px] min-w-[128px] items-center justify-center gap-[8px] border-2 border-gold-4 bg-grey-4 px-[16px] font-display text-[15px] font-bold text-gold-1 transition-colors duration-150 enabled:hover:border-gold-2 enabled:hover:bg-[#28323a] disabled:border-grey-3 disabled:text-grey-2"
            >
              {busy === c ? <Spinner size={14} /> : <img src={CURRENCY_ICON[c]} alt="" className={`h-[15px] w-[15px] ${ok ? "" : "opacity-50 grayscale"}`} draggable={false} />}
              {formatNumber(priceOf(c))}
            </button>
          );
        })}
      </div>
      <div className="h-[16px] text-[11px] font-bold uppercase tracking-[0.06em]">
        {error ? (
          <span className="normal-case tracking-normal text-loss">{error}</span>
        ) : focus && !blocked && canAfford(focus) ? (
          <span className="text-grey-1">
            {t("New balance:")} <span className="text-gold-1">{formatNumber(wallet[focus] - priceOf(focus))} {shortCurrency(focus)}</span>
          </span>
        ) : focus && !blocked ? (
          <span className="text-[12px] font-normal normal-case tracking-normal text-loss">{t("Not enough {currency}", { currency: hover || currencies.some(canAfford) ? shortCurrency(focus) : currencies.map(shortCurrency).join(" / ") })}</span>
        ) : null}
      </div>
      {/* Hexcore's own: collect items and buy them together from the cart. */}
      {!owned && (
        <div className="flex items-center gap-[14px] text-[12px]">
          <button
            type="button"
            className="flex items-center gap-[5px] text-gold-2 transition-colors hover:text-gold-1"
            onClick={() => {
              useStoreCart.getState().toggle(it, name);
              onClose();
            }}
          >
            <ShoppingCart size={12} /> {inCart ? t("Remove from cart") : t("Add to cart")}
          </button>
          {onPreview && (
            <button type="button" className="flex items-center gap-[5px] text-grey-1 transition-colors hover:text-gold-1" onClick={onPreview}>
              <Eye size={12} /> {t("Show the art")}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <Modal open={!!item} onClose={onClose} label={name} dismissible={!busy} className={`relative ${wide ? "w-[540px]" : "w-[600px]"}`}>
      <button
        type="button"
        onClick={onClose}
        disabled={!!busy}
        aria-label={t("Close")}
        className="absolute right-[10px] top-[10px] z-10 flex h-[26px] w-[26px] items-center justify-center rounded-full border border-gold-4 bg-hex-black/80 text-gold-1 transition-colors hover:border-gold-2"
      >
        <X size={14} />
      </button>
      {wide ? (
        <div className="flex flex-col">
          <div className="relative h-[290px] overflow-hidden">
            <GameImage src={art.src} alt={name} className="h-full w-full object-cover" />
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-hex-black to-transparent" />
          </div>
          <div className="-mt-[46px] flex flex-col items-center gap-[4px] px-[24px] pb-[20px] text-center [&>*]:relative">
            <h2 className="font-display text-[24px] font-bold text-gold-1">{name}</h2>
            {offer?.item?.description && <p className="text-[12px] text-grey-1">{offer.item.description}</p>}
            {notes}
            <div className="my-[12px] w-full border-t border-hex-line" />
            {buttons}
          </div>
        </div>
      ) : (
        <div className="flex gap-[24px] p-[28px] pr-[44px]">
          <div className="relative flex h-[156px] w-[156px] shrink-0 items-center justify-center overflow-hidden border border-grey-3 bg-hex-black">
            <span aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgb(var(--teal-2)/0.14),transparent_65%)]" />
            <GameImage src={art.src} alt={name} className="relative h-full w-full object-contain p-[12px]" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
            <h2 className="font-display text-[22px] font-bold leading-[26px] text-gold-1">{name}</h2>
            {offer?.item?.description && <p className="text-[12px] text-grey-1">{offer.item.description}</p>}
            {notes}
            <div className="my-[10px] border-t border-hex-line" />
            {buttons}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** The client's "Item unlocked!" window, after a purchase. */
export function UnlockedDialog({ item, name, art, onClose }: { item: StoreItem | null; name: string; art: TileArt; onClose: () => void }) {
  const reduce = useReduceMotion();
  return (
    <Modal open={!!item} onClose={onClose} label={t("Item unlocked!")} className="w-[440px]">
      <div className="flex flex-col items-center gap-[14px] px-[28px] pb-[26px] pt-[30px] text-center">
        <motion.h2
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: DURATION.size, delay: 0.1 }}
          className="font-display text-[26px] font-bold uppercase tracking-[0.06em] text-gold-1"
        >
          {t("Item unlocked!")}
        </motion.h2>
        <div className="relative flex h-[220px] w-[220px] items-center justify-center">
          {/* Light turning slowly behind the item. */}
          <motion.span
            aria-hidden
            className="absolute inset-[-20px] rounded-full bg-[conic-gradient(from_0deg,transparent,rgb(var(--gold-1)/0.16),transparent_30%,rgb(var(--teal-2)/0.14),transparent_60%,rgb(var(--gold-1)/0.16),transparent_85%)] blur-[2px]"
            animate={reduce ? undefined : { rotate: 360 }}
            transition={{ duration: 18, ease: "linear", repeat: Infinity }}
          />
          <span aria-hidden className="absolute inset-[10px] rounded-full bg-[radial-gradient(circle,rgb(var(--gold-2)/0.28),transparent_70%)]" />
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 220, damping: 18, delay: 0.15 }}
            className={`relative overflow-hidden ${art.cover ? "h-[180px] w-[180px] rounded-full border-2 border-gold-3" : "h-[170px] w-[170px]"}`}
          >
            <GameImage src={art.src} alt={name} className={`h-full w-full ${art.cover ? "object-cover" : "object-contain"}`} />
          </motion.div>
        </div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="text-[15px] text-gold-1">
          {name}
        </motion.p>
        <button type="button" className="lol-btn mt-[6px] min-w-[150px]" onClick={onClose} autoFocus>
          {t("Done")}
        </button>
      </div>
    </Modal>
  );
}
