// The Store's sub-tab row, like the client's: Featured · Champions · Skins ·
// Loot · Accessories · Essence Emporium, and at the right end Buy RP and Redeem Codes (Riot's
// own payment page, lib/payments.ts) and Hexcore's cart (pick items on any tab, buy them together).
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { History, Minus, Plus, ShoppingCart, Ticket, Trash2, X } from "lucide-react";
import { DURATION, useTransition } from "@/components/motion";
import { Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { formatNumber } from "@/lib/format";
import { ESSENCE_ICON } from "@/lib/assets";
import { openPayments, usePayments, type PaymentPage } from "@/lib/payments";
import { lineQuantity, MAX_QUANTITY, type Currency } from "@/lib/store";
import { PurchaseHistory } from "@/features/collection/PurchaseHistory";
import { STORE_TABS, storeTabOf } from "@/features/collection/storeTabs";
import { useNav } from "@/stores/navigation";
import { cartTotals, useStoreCart } from "@/stores/storeCart";
import { t } from "@/i18n";

export const CURRENCY_ICON: Record<Currency, string> = {
  RP: ESSENCE_ICON.rp,
  IP: ESSENCE_ICON.blue,
  ME: ESSENCE_ICON.mythic,
};
const WALLET = '/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence","lol_mythic_essence"]';

export function StoreSubNav() {
  const tab = storeTabOf(useNav((s) => s.view.storeTab));
  return (
    <nav className="relative z-10 flex h-[36px] shrink-0 items-stretch pl-[28px] pr-[24px]">
      {STORE_TABS.map((x) => {
        const active = x.id === tab;
        return (
          <button
            key={x.id}
            type="button"
            data-sound="textClick"
            aria-current={active ? "page" : undefined}
            onClick={() => {
              // The active tab again: back to its start (closes an opened Featured banner).
              if (active) useNav.getState().setView("storeBanner", null);
              else useNav.getState().setView("storeTab", x.id);
            }}
            className="sub-tab gap-[5px]"
          >
            {x.id === "EMPORIUM" && <img src={CURRENCY_ICON.IP} alt="" className="h-[12px] w-[12px]" draggable={false} />}
            {t(x.label)}
          </button>
        );
      })}
      <div className="ml-auto flex items-center gap-[8px]">
        <HistoryButton />
        <PaymentButton page="rp" label={t("Buy RP")} />
        <PaymentButton page="codes" label={t("Redeem Codes")} />
        <CartButton />
      </div>
    </nav>
  );
}

/** What was bought, and giving it back (the client has it on its Store's account page). */
function HistoryButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-sound="button"
        onClick={() => setOpen(true)}
        title={t("Purchase History")}
        aria-label={t("Purchase History")}
        className="flex h-[28px] w-[32px] items-center justify-center border border-gold-5 text-gold-soft transition-colors duration-150 hover:border-gold-2 hover:text-gold-1"
      >
        <History size={14} />
      </button>
      <PurchaseHistory open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** A picture only: with its words the row is wider than the window beside the friends list. */
function PaymentButton({ page, label }: { page: PaymentPage; label: string }) {
  const opening = usePayments((s) => s.opening);
  return (
    <button
      type="button"
      data-sound="button"
      disabled={opening !== null}
      onClick={() => void openPayments(page)}
      title={`${label}\n${t("Opens Riot's own payment page")}`}
      aria-label={label}
      className="flex h-[28px] w-[32px] items-center justify-center border border-gold-5 text-gold-soft transition-colors duration-150 hover:border-gold-2 hover:text-gold-1 disabled:opacity-60"
    >
      {opening === page ? <Spinner size={13} /> : page === "rp" ? <img src={ESSENCE_ICON.rp} alt="" className="h-[13px] w-[13px]" draggable={false} /> : <Ticket size={14} />}
    </button>
  );
}

function CartButton() {
  const lines = [...useStoreCart((s) => s.lines).values()];
  const buying = useStoreCart((s) => s.buying);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pop = useTransition(DURATION.micro);
  const { units } = cartTotals(lines);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative flex items-center">
      <button
        type="button"
        data-sound="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`flex h-[28px] items-center gap-[7px] border-2 bg-grey-4 px-[14px] font-display text-[12px] font-bold uppercase tracking-[0.07em] text-gold-1 transition-colors duration-150 hover:border-gold-2 ${
          open ? "border-gold-2" : "border-gold-4"
        }`}
      >
        {buying ? <Spinner size={12} /> : <ShoppingCart size={13} />}
        {t("Cart")}
        <AnimatePresence initial={false}>
          {units > 0 && (
            <motion.span
              key="n"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={pop}
              className="flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[rgb(var(--badge))] px-[4px] font-body text-[10.5px] font-bold text-grey-4"
            >
              {units}
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={pop}
            className="lol-panel-gold absolute right-0 top-[calc(100%+4px)] z-[150] w-[320px] origin-top-right"
          >
            <CartBody onBuy={() => setOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CartBody({ onBuy }: { onBuy: () => void }) {
  const cart = useStoreCart();
  const lines = [...cart.lines.values()];
  const { data: w } = useLcuQuery<Record<string, number>>(WALLET);
  const wallet: Record<Currency, number> = { IP: w?.lol_blue_essence ?? 0, RP: w?.RP ?? 0, ME: w?.lol_mythic_essence ?? 0 };
  const { total } = cartTotals(lines);
  const short = (["IP", "RP", "ME"] as const).filter((c) => total[c] > wallet[c]);
  const busy = !!cart.buying;
  const shortText = t("Not enough {currency}", { currency: short.map((c) => (c === "IP" ? t("Blue Essence") : c === "ME" ? t("Mythic Essence") : "RP")).join(", ") });
  return (
    <div className="flex flex-col">
      <div className="border-b border-gold-5 px-4 py-2.5">
        <span className="lol-eyebrow">{t("Cart")}</span>
        <div className="mt-0.5 text-[11px] text-grey-faint">{t("Ctrl + click an item, or press the cart on its picture, to add it. Buy them together here.")}</div>
      </div>
      {lines.length === 0 ? (
        <p className="px-4 py-5 text-center text-[12px] text-grey-faint">{t("The cart is empty.")}</p>
      ) : (
        <div className="flex max-h-[300px] flex-col gap-[6px] overflow-y-auto px-4 py-3">
          {lines.map((l) => (
            <div key={l.item.key} className="flex items-center gap-1.5 text-[12px]">
              <span className="min-w-0 flex-1 truncate text-grey-1" title={l.label}>
                {l.label}
              </span>
              {l.item.stackable && (
                <span className="flex shrink-0 items-center gap-1">
                  <button className="text-grey-2 hover:text-gold-1" disabled={busy} onClick={() => cart.setQuantity(l.item.key, lineQuantity(l) - 1)} aria-label={t("One fewer")}>
                    <Minus size={11} />
                  </button>
                  <span className="w-5 text-center font-semibold text-gold-1">{lineQuantity(l)}</span>
                  <button
                    className="text-grey-2 hover:text-gold-1 disabled:opacity-40"
                    disabled={busy || lineQuantity(l) >= MAX_QUANTITY}
                    onClick={() => cart.setQuantity(l.item.key, lineQuantity(l) + 1)}
                    aria-label={t("One more")}
                  >
                    <Plus size={11} />
                  </button>
                </span>
              )}
              <button
                className="flex shrink-0 items-center gap-[4px] text-gold-1 disabled:cursor-default"
                disabled={busy || l.currency === "ME" || !l.item.prices[l.currency === "IP" ? "RP" : "IP"]}
                title={t("Pay with the other currency")}
                onClick={() => cart.switchCurrency(l.item.key)}
              >
                <img src={CURRENCY_ICON[l.currency]} alt="" className="h-[12px] w-[12px]" draggable={false} />
                {formatNumber(l.price * lineQuantity(l))}
              </button>
              <button className="shrink-0 text-grey-2 hover:text-loss" disabled={busy} onClick={() => cart.setQuantity(l.item.key, 0)} aria-label={t("Remove")}>
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      {lines.length > 0 && (
        <div className="flex flex-col gap-[3px] border-t border-hex-line px-4 py-2.5 text-[12px]">
          {(["IP", "RP", "ME"] as const)
            .filter((c) => total[c] > 0)
            .map((c) => (
              <div key={c} className="flex items-center justify-between">
                <span className="text-grey-muted">{t("Total")}</span>
                <span className={`flex items-center gap-[4px] font-semibold ${total[c] > wallet[c] ? "text-loss" : "text-gold-1"}`}>
                  <img src={CURRENCY_ICON[c]} alt="" className="h-[12px] w-[12px]" draggable={false} />
                  {formatNumber(total[c])}
                </span>
              </div>
            ))}
        </div>
      )}
      {short.length > 0 && <p className="px-4 pb-2.5 text-[12px] text-loss">{shortText}</p>}
      <div className="flex items-stretch gap-2 border-t border-hex-line px-3 py-2.5">
        {busy ? (
          <button className="lol-btn-ghost lol-btn-sm shrink-0" disabled={cart.stopping} onClick={cart.stop} title={t("The item being bought is finished; the rest stay in the cart.")}>
            {t("Stop")}
          </button>
        ) : (
          <button className="lol-btn-ghost lol-btn-sm shrink-0 !px-2.5" disabled={lines.length === 0} onClick={cart.clear} title={t("Clear")} aria-label={t("Clear")}>
            <Trash2 size={13} />
          </button>
        )}
        <button
          className="lol-btn lol-btn-sm min-w-0 flex-1 whitespace-nowrap"
          disabled={busy || lines.length === 0 || short.length > 0}
          onClick={() => {
            onBuy();
            cart.setConfirm(true);
          }}
        >
          {cart.buying ? <Spinner size={12} /> : <ShoppingCart size={13} />} {cart.buying ? `${cart.buying.done}/${cart.buying.total}` : t("Buy")}
        </button>
      </div>
    </div>
  );
}
