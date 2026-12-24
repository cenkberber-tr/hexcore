// Champion select that stopped answering, by the client's rule: a phase that is over by 6 seconds
// with nothing new from the server means the connection is lost, 40 seconds that it isn't coming
// back. The first shows a note, the second asks whether to close the client.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { WifiOff } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { EASE } from "@/components/motion";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { ChampSelectSession } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** When the note and the question are due, in ms from a session's arrival; null when time isn't running. */
export function disconnectAfter(timer: ChampSelectSession["timer"]): { note: number; question: number } | null {
  // The game starting takes as long as it takes, and an endless phase has no end to pass.
  if (!timer || timer.isInfinite || timer.phase === "GAME_STARTING" || !((timer.totalTimeInPhase ?? 0) > 0)) return null;
  const left = Math.max(0, timer.adjustedTimeLeftInPhase ?? 0);
  return { note: left + 6000, question: left + 40_000 };
}

export function Disconnected({ session }: { session: ChampSelectSession }) {
  const [state, setState] = useState<"ok" | "lost" | "gone">("ok");
  const [asked, setAsked] = useState(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    // Every new session starts the wait again.
    setState("ok");
    setAsked(false);
    const due = disconnectAfter(session.timer);
    if (!due) return;
    const ids = [window.setTimeout(() => setState("lost"), due.note), window.setTimeout(() => setState("gone"), due.question)];
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [session]);
  async function close() {
    setClosing(true);
    try {
      await lcu.post("/process-control/v1/process/quit");
    } catch (e) {
      notify.error(t("Could not close the client"), errorMessage(e));
      setClosing(false);
    }
  }
  return (
    <>
      <AnimatePresence>
        {state !== "ok" && (
          <motion.div
            role="alert"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="absolute left-[430px] top-[136px] z-20 flex w-[420px] items-center gap-[14px] border border-gold-4 bg-hex-black/95 px-[16px] py-[12px] shadow-[0_8px_30px_rgba(0,0,0,0.7)]"
          >
            <WifiOff size={22} className="shrink-0 text-[#e84057]" />
            <div className="min-w-0 text-[12px] leading-[16px] text-[#a09b8c]">
              <div className="font-display text-[14px] font-bold leading-[18px] text-gold-1">{t("Something's gone wrong")}</div>
              {t("You've lost your connection to champion select. Keep making your choices while it is being recovered.")}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ConfirmDialog
        open={state === "gone" && !asked}
        title={t("You have disconnected")}
        confirmLabel={t("Close the client")}
        cancelLabel={t("Keep waiting")}
        busy={closing}
        onCancel={() => setAsked(true)}
        onConfirm={() => void close()}
      >
        {t("Your connection could not be recovered. Close the client and queue up again.")}
      </ConfirmDialog>
    </>
  );
}
