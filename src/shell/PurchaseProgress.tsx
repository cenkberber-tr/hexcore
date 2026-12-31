// Buying the cart: a card at the bottom right, left of the social column, over every page. It shows
// what is bought and how far it is, and how it ended. Closed while it goes on, the notifications
// have the same until the end.
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ShoppingCart, TriangleAlert } from "lucide-react";
import { AutoHeight, DURATION, FadeSwitch, useTransition } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { useChampSelectShown } from "@/features/champselect/ChampSelectOverlay";
import { useStoreCart, type BuyResult } from "@/stores/storeCart";
import { SOCIAL_W } from "./metrics";
import { t } from "@/i18n";

/** The item under way, the count, the bar and what the client is at; nothing while nothing is bought. */
export function PurchaseBar() {
  const buying = useStoreCart((s) => s.buying);
  const stopping = useStoreCart((s) => s.stopping);
  if (!buying) return null;
  const { done, total, now, behind } = buying;
  return (
    <div role="status" className="flex items-center gap-[12px]">
      <span className="relative h-[44px] w-[44px] shrink-0 overflow-hidden border border-gold-5 bg-hex-black">
        {now?.image ? <GameImage key={now.image} src={now.image} alt="" className="h-full w-full object-cover" /> : <ShoppingCart size={18} className="absolute inset-0 m-auto text-gold-3" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-[10px]">
          <span className="min-w-0 flex-1 truncate text-[13px] leading-[18px] text-gold-1">{now?.label ?? t("Buying the cart")}</span>
          <span className="shrink-0 text-[12px] font-bold tabular-nums text-gold-2">{`${done} / ${total}`}</span>
        </div>
        <div className="mt-[6px] h-[4px] bg-hex-line">
          <div className={`h-full transition-[width,background-color] duration-300 ease-out ${behind ? "bg-grey-2" : "bg-gold-2"}`} style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <div className="mt-[5px] flex h-[14px] items-center gap-[6px] text-[11px] leading-[14px] text-grey-1">
          <Spinner size={9} />
          <span className="truncate">{stopping ? t("Stopping after this item…") : behind ? t("The client is slow; waiting for it…") : t("Buying one by one, at the client's pace")}</span>
        </div>
      </div>
    </div>
  );
}

/** Stop, for the card and the notifications. */
export function StopBuying({ className = "" }: { className?: string }) {
  const stopping = useStoreCart((s) => s.stopping);
  return (
    <button type="button" disabled={stopping} onClick={() => useStoreCart.getState().stop()} title={t("The item being bought is finished; the rest stay in the cart.")} className={`lol-btn lol-btn-sm ${className}`}>
      {t("Stop")}
    </button>
  );
}

const ROWS = 3;
/** Names, the first few; the rest are counted. */
function Names({ list }: { list: string[] }) {
  return (
    <>
      {list.slice(0, ROWS).map((x, i) => (
        <div key={i} className="truncate" title={x}>
          {x}
        </div>
      ))}
      {list.length > ROWS && <div className="text-grey-faint">{t("and {n} more", { n: list.length - ROWS })}</div>}
    </>
  );
}

function Outcome({ r }: { r: BuyResult }) {
  return (
    <div className="flex flex-col gap-[12px] text-[12px] leading-[17px] text-grey-1">
      {r.bought.length > 0 && (
        <div className="flex gap-[10px]">
          <Check size={15} strokeWidth={2.6} className="mt-[1px] shrink-0 text-win" />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-gold-1">{t("Bought {n} items", { n: r.bought.length })}</div>
            <Names list={r.bought} />
          </div>
        </div>
      )}
      {r.failed.length > 0 && (
        <div className="flex gap-[10px]">
          <TriangleAlert size={15} className="mt-[1px] shrink-0 text-loss" />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-gold-1">{t("Could not buy {n} items", { n: r.failed.length })}</div>
            <Names list={r.failed.map((f) => `${f.label}: ${f.why}`)} />
          </div>
        </div>
      )}
      {(r.note || r.left > 0) && (
        <div className="border-t border-hex-line pt-[10px]">
          {r.note} {r.left > 0 && t("{n} items are still in the cart.", { n: r.left })}
        </div>
      )}
      {!r.bought.length && !r.failed.length && !r.note && <div>{t("Stopped before anything was bought.")}</div>}
    </div>
  );
}

function Card({ title, buttons, children }: { title: string; buttons: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="flex h-[38px] items-center gap-[9px] border-b border-gold-5 px-[14px]">
        <ShoppingCart size={14} className="text-gold-2" />
        <span className="lol-eyebrow">{title}</span>
      </div>
      <div className="px-[14px] py-[13px]">{children}</div>
      <div className="flex gap-[8px] px-[14px] pb-[14px]">{buttons}</div>
    </>
  );
}

export function PurchaseProgress() {
  const buying = useStoreCart((s) => !!s.buying && !s.away);
  const result = useStoreCart((s) => s.result);
  // The draft has no room for it: the notifications have it then, too.
  const draft = useChampSelectShown();
  const fade = useTransition(DURATION.fade);
  return createPortal(
    <AnimatePresence>
      {(buying || result) && !draft && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className="lol-panel-gold fixed bottom-[16px] z-[170] w-[340px] !bg-hex-black shadow-[0_6px_24px_rgba(0,0,0,0.7)]"
          style={{ right: SOCIAL_W + 16 }}
        >
          <AutoHeight>
            <FadeSwitch id={result ? "result" : "buying"}>
              {result ? (
                <Card
                  title={result.note || !result.bought.length || result.failed.length ? t("Buying the cart ended") : t("The cart is bought")}
                  buttons={
                    <button type="button" className="lol-btn lol-btn-sm flex-1" onClick={() => useStoreCart.getState().closeResult()}>
                      {t("Close")}
                    </button>
                  }
                >
                  <Outcome r={result} />
                </Card>
              ) : (
                <Card
                  title={t("Buying the cart")}
                  buttons={
                    <>
                      <StopBuying className="flex-1" />
                      <button type="button" className="lol-btn-ghost lol-btn-sm flex-1" title={t("Hide; buying goes on, shown in the notifications")} onClick={() => useStoreCart.getState().putAway()}>
                        {t("Close")}
                      </button>
                    </>
                  }
                >
                  <PurchaseBar />
                </Card>
              )}
            </FadeSwitch>
          </AutoHeight>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
