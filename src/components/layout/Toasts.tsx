import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useNotifications } from "@/stores/notifications";
import { t } from "@/i18n";

const ICONS = { info: Info, success: CheckCircle2, error: AlertTriangle };
const COLORS = { info: "text-teal-2", success: "text-gold-2", error: "text-loss" };

export function Toasts() {
  const { toasts, dismissToast } = useNotifications();
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[180] flex w-80 flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = ICONS[toast.kind];
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.18 }}
              className="lol-panel-gold pointer-events-auto flex items-start gap-3 px-4 py-3"
            >
              <Icon size={16} className={`mt-0.5 shrink-0 ${COLORS[toast.kind]}`} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-gold-1">{toast.title}</div>
                {toast.detail && <div className="mt-0.5 break-words text-[12px] text-grey-faint">{toast.detail}</div>}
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
