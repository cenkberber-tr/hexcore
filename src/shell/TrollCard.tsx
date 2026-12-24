// The prank that is running, over every page and champion select, with its Stop button. Escape stops it too.
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Laugh, Square } from "lucide-react";
import { DURATION, useTransition } from "@/components/motion";
import { useChampSelectShown } from "@/features/champselect/ChampSelectOverlay";
import { TROLLS } from "@/lib/trolls";
import { useTrolls } from "@/stores/trolls";
import { t } from "@/i18n";

export function TrollCard() {
  const run = useTrolls((s) => s.run);
  const fade = useTransition(DURATION.fade);
  const on = !!run;
  // In champion select above the chat, clear of the spells; the panel's Trolls section has its own Stop button.
  const draft = useChampSelectShown();
  const tab = useTrolls((s) => s.tabOpen);
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && useTrolls.getState().stop();
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [on]);
  return createPortal(
    // Centred by layout, not with a transform: half a pixel would blur the text in the client.
    <div className={`pointer-events-none fixed inset-x-0 z-[170] flex ${draft ? "bottom-[84px] pl-[24px]" : "bottom-[14px] justify-center"}`}>
      <AnimatePresence>
        {run && (draft || !tab) && (
          <motion.div
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={fade}
            className="lol-panel-gold pointer-events-auto flex h-[52px] w-[380px] items-center gap-3 !bg-hex-black pl-4 pr-3 shadow-[0_6px_24px_rgba(0,0,0,0.7)]"
          >
            <Laugh size={20} className="shrink-0 text-gold-2" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] text-gold-1">
                {t(TROLLS[run.kind].label)}
                {run.who && <span className="text-grey-muted">{` · ${run.who}`}</span>}
              </span>
              <span className="mt-[5px] flex h-[3px] bg-hex-line">
                <span className="bg-gold-2 transition-[width] duration-300" style={{ width: `${run.total ? (run.done / run.total) * 100 : 0}%` }} />
              </span>
            </span>
            <span className="w-[44px] shrink-0 text-right text-[12px] tabular-nums text-grey-1">{run.total ? `${run.done}/${run.total}` : ""}</span>
            <button type="button" className="lol-btn lol-btn-sm shrink-0" onClick={() => useTrolls.getState().stop()}>
              <Square size={10} fill="currentColor" /> {t("Stop")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
