// Dialogs. One look and one motion for every dialog in the app:
//
// - the backdrop dims the page in `DURATION.modal`;
// - a Modal fades in where it stands, on whole pixels (useWholePixels), and leaves the same way,
//   quicker; a MorphDialog (MorphDialog.tsx) grows out of its source instead;
// - Escape closes only the topmost dialog, focus moves into the dialog when it
//   opens and back to where it was when it closes;
// - a Drawer (Drawer.tsx) slides in from the right edge, as the client's does;
// - with Reduce motion on, all of it is instant.
//
// Layers: the shell (top bar 30) < dialogs (120) < dropdowns and popovers
// (150, so a Select inside a dialog opens over it) < toasts (180) < tooltips (200).
//
// Use a Modal when nothing on the page is the dialog's natural source (settings,
// confirmations, pickers opened from a button); use a MorphDialog when a panel
// or card opens into a bigger view of itself.
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent, type Transition } from "framer-motion";
import { DURATION, EASE, useReduceMotion, useWholePixels } from "@/components/motion";
import { GateContext, useGate } from "@/components/ready";

// ---------------------------------------------------------------------------
// Shared by Modal and MorphDialog

/** Open dialogs, oldest first; only the last one answers Escape. */
const stack: string[] = [];

/** Escape closes the dialog while it is the topmost one. */
export function useDialogEscape(id: string, open: boolean, onEscape: () => void, enabled = true) {
  const handler = useRef(onEscape);
  handler.current = onEscape;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  useEffect(() => {
    if (!open) return;
    stack.push(id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || stack[stack.length - 1] !== id || !enabledRef.current) return;
      e.stopPropagation();
      handler.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const i = stack.lastIndexOf(id);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [id, open]);
}

/** Moves focus into the dialog when it opens, and back to what had it when it closes. */
export function useDialogFocus(open: boolean, panel: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // After the first frame, so the panel exists.
    const raf = requestAnimationFrame(() => {
      const el = panel.current;
      if (!el || el.contains(document.activeElement)) return;
      const first = el.querySelector<HTMLElement>("[autofocus], input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex='-1'])");
      (first ?? el).focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [open, panel]);
}

/**
 * A dialog layer stays mounted while it fades out, and the fading backdrop covers the window. If
 * an exit ever stalled, it would swallow every click, so the layer is taken away a while after
 * closing regardless.
 */
export function useLayerAlive(open: boolean, exitSeconds: number): boolean {
  const [alive, setAlive] = useState(open);
  useEffect(() => {
    if (open) {
      setAlive(true);
      return;
    }
    const timer = window.setTimeout(() => setAlive(false), exitSeconds * 1000 + 600);
    return () => window.clearTimeout(timer);
  }, [open, exitSeconds]);
  return alive || open;
}

/** The dimmed layer behind a dialog. Once it starts leaving, clicks and scrolling go through it. */
export function DialogBackdrop({
  onDismiss,
  duration,
  z = 120,
  className = "items-center justify-center bg-black/70 p-6",
  children,
}: {
  onDismiss?: () => void;
  duration: number;
  z?: number;
  /** Where the dialog stands, and the dimming. */
  className?: string;
  children: ReactNode;
}) {
  const isPresent = useIsPresent();
  const reduce = useReduceMotion();
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      // Clicks go through at once while it fades (a stalled fade must never block the app).
      exit={{ opacity: 0, pointerEvents: "none" }}
      transition={reduce ? { duration: 0 } : { duration, ease: EASE }}
      className={`fixed inset-0 flex ${className}`}
      style={{ zIndex: z, pointerEvents: isPresent ? "auto" : "none" }}
      onMouseDown={(e) => isPresent && e.target === e.currentTarget && onDismiss?.()}
    >
      {children}
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Modal

export function Modal({
  open,
  onClose,
  label,
  dismissible = true,
  className = "w-[440px]",
  z,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Read out by screen readers. */
  label: string;
  /** False while something is running: Escape and the backdrop don't close it then. */
  dismissible?: boolean;
  /** The panel's size and frame (`lol-panel-gold` is always on). */
  className?: string;
  z?: number;
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const reduce = useReduceMotion();
  useDialogEscape(id, open, onClose, dismissible);
  useDialogFocus(open, panel);
  const alive = useLayerAlive(open, DURATION.modal);
  if (!alive) return null;
  const enter = reduce ? { duration: 0 } : { duration: DURATION.modal, ease: EASE };
  const leave = reduce ? { duration: 0 } : { duration: DURATION.modal * 0.6, ease: EASE };
  return createPortal(
    <AnimatePresence>
      {open && (
        <DialogBackdrop key="modal" duration={DURATION.modal} z={z} onDismiss={dismissible ? onClose : undefined}>
          <Panel panel={panel} label={label} enter={enter} leave={leave} className={className}>
            {children}
          </Panel>
        </DialogBackdrop>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** The longest a dialog waits for what it shows, in ms: a click must feel answered. */
const DIALOG_LIMIT = 200;

/** The dialog itself, in place once its content has its first answers (see ready.tsx). */
function Panel({ panel, label, enter, leave, className, children }: { panel: RefObject<HTMLDivElement>; label: string; enter: Transition; leave: Transition; className: string; children: ReactNode }) {
  const { ready, gate } = useGate(DIALOG_LIMIT);
  useWholePixels(panel);
  return (
    <motion.div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={ready ? { opacity: 1, transition: enter } : undefined}
      exit={{ opacity: 0, transition: leave }}
      style={{ willChange: "opacity" }}
      className={`lol-panel-gold max-h-full max-w-full outline-none ${className}`}
    >
      <GateContext.Provider value={gate}>{children}</GateContext.Provider>
    </motion.div>
  );
}
