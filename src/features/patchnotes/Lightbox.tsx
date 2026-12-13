// Click an article image to see it large: it grows out of its place on the
// page into a modal, and shrinks back when closed (Esc, the X, or a click
// outside the picture).
import { createContext, useCallback, useContext, useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Maximize2, X } from "lucide-react";
import { useEscape } from "@/components/ui";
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
  useEscape(close, !!shown);
  return (
    <OpenContext.Provider value={{ open: setShown }}>
      {children}
      <AnimatePresence>
        {shown && (
          <motion.div
            key="lightbox"
            className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-hex-black/85 p-6 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onMouseDown={(e) => e.target === e.currentTarget && close()}
            role="dialog"
            aria-modal="true"
            aria-label={shown.caption ?? t("Image")}
          >
            <button className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center border border-grey-3 bg-hex-black/70 text-grey-1 hover:border-gold-4 hover:text-gold-1" onClick={close} aria-label={t("Close")}>
              <X size={18} />
            </button>
            <motion.img
              layoutId={shown.id}
              src={shown.src}
              alt={shown.caption ?? ""}
              draggable={false}
              className="max-h-[calc(100vh-120px)] max-w-[min(1600px,calc(100vw-48px))] border border-gold-5 object-contain shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
              transition={{ type: "spring", stiffness: 260, damping: 30 }}
              onMouseDown={(e) => e.stopPropagation()}
            />
            {shown.caption && (
              <motion.div className="font-display text-[14px] font-semibold text-gold-1" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: 0.12 }}>
                {shown.caption}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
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
