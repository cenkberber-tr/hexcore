// How far buying the cart is: a card at the bottom right, left of the social column, over every
// page. Its X only puts it away: buying goes on, and the notifications show the same until it ends.
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ShoppingCart, X } from "lucide-react";
import { DURATION, useTransition } from "@/components/motion";
import { useChampSelectShown } from "@/features/champselect/ChampSelectOverlay";
import { useStoreCart } from "@/stores/storeCart";
import { SOCIAL_W } from "./metrics";
import { t } from "@/i18n";

/** The count, the bar and the Stop button; nothing while nothing is bought. */
export function PurchaseBar() {
  const buying = useStoreCart((s) => s.buying);
  const stopping = useStoreCart((s) => s.stopping);
  if (!buying) return null;
  const { done, total } = buying;
  return (
    <div role="status">
      <div className="flex h-[20px] items-center gap-[10px] text-[13px]">
        <span className="min-w-0 flex-1 truncate text-gold-1">{stopping ? t("Stopping after this item…") : t("Buying the cart")}</span>
        <span className="shrink-0 tabular-nums text-grey-1">{`${done}/${total}`}</span>
        <button type="button" disabled={stopping} onClick={() => useStoreCart.getState().stop()} title={t("The item being bought is finished; the rest stay in the cart.")} className="shrink-0 text-[12px] text-gold-2 transition-colors hover:text-gold-1 disabled:opacity-40">
          {t("Stop")}
        </button>
      </div>
      <div className="mt-[7px] h-[3px] bg-hex-line">
        <div className="h-full bg-gold-2 transition-[width] duration-300 ease-out" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

export function PurchaseProgress() {
  const shown = useStoreCart((s) => !!s.buying && !s.away);
  // The draft has no room for it: the notifications have it then, too.
  const draft = useChampSelectShown();
  const fade = useTransition(DURATION.fade);
  return createPortal(
    <AnimatePresence>
      {shown && !draft && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className="lol-panel-gold fixed bottom-[16px] z-[170] flex w-[320px] items-start gap-[12px] !bg-hex-black py-[12px] pl-[14px] pr-[10px] shadow-[0_6px_24px_rgba(0,0,0,0.7)]"
          style={{ right: SOCIAL_W + 16 }}
        >
          <ShoppingCart size={16} className="mt-[2px] shrink-0 text-gold-2" />
          <div className="min-w-0 flex-1">
            <PurchaseBar />
          </div>
          <button type="button" onClick={() => useStoreCart.getState().putAway()} title={t("Hide; buying goes on, shown in the notifications")} aria-label={t("Hide; buying goes on, shown in the notifications")} className="mt-[3px] shrink-0 text-grey-2 transition-colors hover:text-gold-1">
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
