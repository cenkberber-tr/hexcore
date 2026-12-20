// Click an article image to see it large: it grows out of its place on the
// page into a modal, and shrinks back when closed (Esc, the X, or a click
// outside the picture).
import { createContext, useCallback, useContext, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Maximize2, X } from "lucide-react";
import { DialogBackdrop, useDialogEscape, useDialogFocus, useLayerAlive } from "@/components/Modal";
import { DURATION, useReduceMotion } from "@/components/motion";
import { t } from "@/i18n";

interface Shown {
  /** Shared layout id: the modal image animates from the thumbnail with the same id. */
  id: string;
  src: string;
  caption?: string;
}

const OpenContext = createContext<{ open: (s: Shown) => void } | null>(null);

export function LightboxProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const close = useCallback(() => setShown(null), []);
  const dialogId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const reduce = useReduceMotion();
  // The shared dialog pieces (Modal.tsx): Escape for the topmost dialog, focus in and back,
  // the dialogs' layer (z-120) and a backdrop that never blocks clicks once it is leaving.
  useDialogEscape(dialogId, !!shown, close);
  useDialogFocus(!!shown, panel);
  const alive = useLayerAlive(!!shown, DURATION.modal);
  return (
    <OpenContext.Provider value={{ open: setShown }}>
      {children}
      {alive &&
        createPortal(
          <AnimatePresence>
            {shown && (
              <DialogBackdrop key="lightbox" duration={DURATION.modal} onDismiss={close}>
                <div
                  ref={panel}
                  role="dialog"
                  aria-modal="true"
                  aria-label={shown.caption ?? t("Image")}
                  tabIndex={-1}
                  className="flex max-h-full max-w-full flex-col items-center gap-3 outline-none"
                  onMouseDown={(e) => e.target === e.currentTarget && close()}
                >
                  <button
                    type="button"
                    className="fixed right-4 top-4 flex h-9 w-9 items-center justify-center border border-grey-3 bg-hex-black/70 text-grey-1 hover:border-gold-4 hover:text-gold-1"
                    onClick={close}
                    aria-label={t("Close")}
                  >
                    <X size={18} />
                  </button>
                  {/* Grows out of the picture on the page (shared layoutId) and shrinks back into it. */}
                  <motion.img
                    layoutId={shown.id}
                    src={shown.src}
                    alt={shown.caption ?? ""}
                    draggable={false}
                    className="max-h-[calc(100vh-120px)] max-w-[min(1600px,calc(100vw-48px))] border border-gold-5 object-contain shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 30 }}
                  />
                  {shown.caption && (
                    <motion.div
                      className="font-display text-[14px] font-semibold text-gold-1"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={reduce ? { duration: 0 } : { delay: 0.12 }}
                    >
                      {shown.caption}
                    </motion.div>
                  )}
                </div>
              </DialogBackdrop>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </OpenContext.Provider>
  );
}

/**
 * An image that opens in the lightbox. `full` is a larger copy to show there
 * (the article links one for some images). Outside a LightboxProvider it's a
 * plain image.
 */
export function ZoomImage({ src, full, caption, className = "", frameClassName = "", style }: { src: string; full?: string | null; caption?: string; className?: string; frameClassName?: string; style?: React.CSSProperties }) {
  const ctx = useContext(OpenContext);
  const id = `zoom-${useId()}`;
  if (!ctx) return <img src={src} alt={caption ?? ""} loading="lazy" draggable={false} className={className} style={style} />;
  return (
    <button
      type="button"
      className={`group relative block max-w-full cursor-zoom-in ${frameClassName}`}
      style={style}
      onClick={() => ctx.open({ id, src: full ?? src, caption })}
      aria-label={caption ? t("Enlarge: {name}", { name: caption }) : t("Enlarge image")}
    >
      <motion.img layoutId={id} src={src} alt={caption ?? ""} loading="lazy" draggable={false} className={className} />
      <span className="pointer-events-none absolute right-2 top-2 flex h-7 w-7 items-center justify-center bg-hex-black/70 text-gold-1 opacity-0 transition group-hover:opacity-100">
        <Maximize2 size={14} />
      </span>
    </button>
  );
}
