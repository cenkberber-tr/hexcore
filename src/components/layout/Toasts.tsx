import { useState } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useChampSelectShown } from "@/features/champselect/ChampSelectOverlay";
import { useNotifications } from "@/stores/notifications";
import { t } from "@/i18n";

const ICONS = { info: Info, success: CheckCircle2, error: AlertTriangle };
const COLORS = { info: "text-teal-2", success: "text-gold-2", error: "text-loss" };

/** Pushed this far to the right, or this fast (px/s), a toast is closed; else it slides back. */
const FAR = 90;
const FAST = 500;

/** The notices at the bottom right. The X closes one, or holding it and pushing it out to the right. */
export function Toasts() {
  const { toasts, dismissToast, hold, release } = useNotifications();
  // In champion select above the bar with Quit and the tools.
  const draft = useChampSelectShown();
  const [pushed, setPushed] = useState<number | null>(null);
  return (
    <div className={`pointer-events-none fixed ${draft ? "bottom-[72px]" : "bottom-5"} right-5 z-[180] flex w-80 flex-col gap-2`}>
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = ICONS[toast.kind];
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              // One pushed out goes on out of the window, from where it was let go.
              exit={{ opacity: 0, x: pushed === toast.id ? 360 : 24 }}
              transition={{ duration: 0.18 }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0, right: 1 }}
              dragMomentum={false}
              dragTransition={{ bounceStiffness: 700, bounceDamping: 50 }}
              onDragStart={() => hold(toast.id)}
              onDragEnd={(_, { offset, velocity }) => {
                release(toast.id);
                if (offset.x < FAR && (velocity.x < FAST || offset.x < 20)) return;
                // Drawn before it goes: what leaves keeps the exit it had last.
                flushSync(() => setPushed(toast.id));
                dismissToast(toast.id);
              }}
              className="lol-panel-gold pointer-events-auto flex cursor-grab select-none active:cursor-grabbing items-start gap-3 px-4 py-3"
            >
              <Icon size={16} className={`mt-0.5 shrink-0 ${COLORS[toast.kind]}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-gold-1">{toast.title}</div>
                {toast.detail && <div className="mt-0.5 line-clamp-3 break-words text-[12px] text-grey-faint">{toast.detail}</div>}
              </div>
              <button className="text-grey-2 hover:text-gold-1" onClick={() => dismissToast(toast.id)} aria-label={t("Dismiss")}>
                <X size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
