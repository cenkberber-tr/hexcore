// A dialog that grows out of the panel (or card) it belongs to and shrinks back into it when it
// closes. Both frames share one framer-motion layout id: the source unmounts as the dialog
// mounts, so the dialog animates from the source's box to its own, and the other way on close.
// Contents fade in only once the frame has settled, so they never show stretched mid-morph.
// Escape, focus, the backdrop and Reduce motion work as for every dialog (Modal.tsx).
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { DURATION, EASE, useReduceMotion } from "@/components/motion";
import { DialogBackdrop, useDialogEscape, useDialogFocus, useLayerAlive } from "@/components/Modal";
import { t } from "@/i18n";

/** How long the frame takes to grow into the dialog (and back), in seconds. */
export const MORPH_DURATION = DURATION.morph;
const MORPH_TRANSITION = { layout: { duration: MORPH_DURATION, ease: EASE } } as const;
/**
 * A shared layout id also makes framer animate every other size change of the source (a panel
 * growing with its row), scaling its content as it goes. Outside the morph back from the dialog
 * those changes apply at once.
 */
const INSTANT_LAYOUT = { layout: { duration: 0 } } as const;

export function useMorph() {
  const layoutId = `morph-${useId()}`;
  const [open, setOpen] = useState(false);
  // Only a source coming back from the dialog fades its content in, not one on a fresh page.
  const [returning, setReturning] = useState(false);
  // The source's place stays held while it is lifted out as the dialog, so the page doesn't jump.
  const slotRef = useRef<HTMLDivElement | null>(null);
  const [slotHeight, setSlotHeight] = useState<number | undefined>(undefined);
  const show = useCallback(() => {
    setSlotHeight(slotRef.current?.offsetHeight);
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    setReturning(true);
    setOpen(false);
  }, []);
  /** The source has shrunk back into place: its later size changes no longer animate. */
  const settled = useCallback(() => setReturning(false), []);
  return { layoutId, open, returning, show, hide, settled, slotRef, slotHeight };
}

export type Morph = ReturnType<typeof useMorph>;

/**
 * What the dialog grows out of. `className` goes on the slot that keeps the place in the layout
 * (grid spans and the like); `frameClassName` on the box that turns into the dialog (its border
 * and background, so those morph with it).
 */
export function MorphSource({
  morph,
  className = "",
  frameClassName = "",
  contentClassName = "",
  children,
}: {
  morph: Morph;
  className?: string;
  frameClassName?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  return (
    <div ref={morph.slotRef} className={className} style={morph.open ? { minHeight: morph.slotHeight } : undefined}>
      {!morph.open && (
        <motion.div
          layoutId={morph.layoutId}
          transition={morph.returning && !reduce ? MORPH_TRANSITION : INSTANT_LAYOUT}
          onLayoutAnimationComplete={morph.returning ? morph.settled : undefined}
          className={frameClassName}
        >
          <motion.div
            initial={morph.returning ? { opacity: 0 } : false}
            animate={{ opacity: 1, transition: { duration: 0.2, delay: MORPH_DURATION * 0.6 } }}
            className={contentClassName}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}

/** The dialog itself. Escape, the backdrop and the header's X close it through `onClose`. */
export function MorphDialog({
  morph,
  onClose,
  label,
  className = "h-[min(640px,100%)] w-[min(980px,100%)]",
  children,
}: {
  morph: Morph;
  /** Defaults to closing the dialog; pass one to clear your own state as well. */
  onClose?: () => void;
  label: string;
  /** The dialog frame's size. */
  className?: string;
  children: ReactNode;
}) {
  const close = onClose ?? morph.hide;
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const reduce = useReduceMotion();
  useDialogEscape(id, morph.open, close);
  useDialogFocus(morph.open, panel);
  // The shared layout handing over to the source can hold the backdrop's exit: see useLayerAlive.
  if (!useLayerAlive(morph.open, MORPH_DURATION)) return null;
  return createPortal(
    <AnimatePresence>
      {morph.open && (
        <DialogBackdrop key="morph-dialog" duration={MORPH_DURATION * 0.75} onDismiss={close}>
          <motion.div
            ref={panel}
            tabIndex={-1}
            layoutId={morph.layoutId}
            transition={reduce ? INSTANT_LAYOUT : MORPH_TRANSITION}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={`lol-panel-gold flex flex-col overflow-hidden shadow-2xl outline-none ${className}`}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: reduce ? { duration: 0 } : { duration: DURATION.fade, delay: MORPH_DURATION * 0.55 } }}
              exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.1 } }}
              className="flex min-h-0 flex-1 flex-col"
            >
              {children}
            </motion.div>
          </motion.div>
        </DialogBackdrop>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** The dialog's title bar: an icon, the title, anything beside it, and a close button. */
export function MorphDialogHeader({
  icon,
  title,
  extra,
  actions,
  onClose,
}: {
  icon?: ReactNode;
  title: ReactNode;
  extra?: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hex-line px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        {icon}
        <span className="lol-eyebrow">{title}</span>
        {extra && <span className="truncate text-[11px] text-grey-faint">{extra}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {actions}
        <button type="button" onClick={onClose} aria-label={t("Close")} className="p-1 text-grey-2 transition-colors hover:text-gold-1">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
