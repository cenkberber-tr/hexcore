// The client's drawer: a panel that slides in from the window's right edge over the dimmed page,
// with a small square X in its corner. Escape, the X and a press outside close it.
import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useReduceMotion } from "@/components/motion";
import { t } from "@/i18n";
import { DialogBackdrop, useDialogEscape, useDialogFocus, useLayerAlive } from "./Modal";

/** The client's drawer slides for 0.2 s. */
const SLIDE = 0.2;

export function Drawer({ open, onClose, label, width, children }: { open: boolean; onClose: () => void; label: string; width: number; children: ReactNode }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const reduce = useReduceMotion();
  useDialogEscape(id, open, onClose);
  useDialogFocus(open, panel);
  const alive = useLayerAlive(open, SLIDE);
  if (!alive) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <DialogBackdrop key="drawer" duration={SLIDE} onDismiss={onClose} className="justify-end overflow-hidden bg-[linear-gradient(rgba(0,0,0,0.6),rgba(0,0,0,0.8)_93%)] pt-px">
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={reduce ? { duration: 0 } : { duration: SLIDE, ease: "easeOut" }}
            className="relative h-full max-w-full bg-hex-black outline-none"
            style={{ width }}
          >
            {/* First, so it has the focus when the drawer opens. */}
            <button type="button" onClick={onClose} aria-label={t("Close")} className="absolute right-[12px] top-[12px] z-10 h-[24px] w-[24px] opacity-80 transition-opacity duration-150 hover:opacity-100">
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
                <rect width="24" height="24" rx="2" fill="#0A142B" />
                <path d="M18 7.714 13.714 12 18 16.286 16.286 18 12 13.714 7.714 18 6 16.286 10.286 12 6 7.714 7.714 6 12 10.286 16.286 6 18 7.714Z" fill="rgb(var(--gold-soft))" />
              </svg>
            </button>
            {children}
          </motion.div>
        </DialogBackdrop>
      )}
    </AnimatePresence>,
    document.body,
  );
}
