// A hover card with any content, in the client's tooltip frame: dark face, gold edge and a pointer
// at what it belongs to. Plain texts keep using `title` (components/layout/Tooltips.tsx).
//
// Motion: it fades in after a short rest of the pointer, and follows its content's size.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { DURATION, useTransition } from "@/components/motion";

type Side = "top" | "right" | "bottom" | "left";
const GAP = 10;
const EDGE = 6;

export function HoverTip({ tip, side = "top", className = "", style, delay = 120, children }: { tip: ReactNode; side?: Side; className?: string; style?: CSSProperties; delay?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const close = useCallback(() => {
    clearTimeout(timer.current);
    setOpen(false);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span
      ref={anchor}
      className={className}
      style={style}
      onMouseEnter={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setOpen(true), delay);
      }}
      onMouseLeave={close}
      onMouseDown={close}
    >
      {children}
      {createPortal(<AnimatePresence>{open && tip && <TipCard anchor={anchor.current} side={side} tip={tip} onClose={close} />}</AnimatePresence>, document.body)}
    </span>
  );
}

/** The card itself, for a caller that shows one over many anchors (keep it in an AnimatePresence). */
export function TipCard({ anchor, side, tip, onClose }: { anchor: HTMLElement | null; side: Side; tip: ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; point: number } | null>(null);
  const fade = useTransition(DURATION.micro);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !anchor) return;
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const midX = a.left + a.width / 2;
      const midY = a.top + a.height / 2;
      const inX = (x: number) => Math.round(Math.max(EDGE, Math.min(x, window.innerWidth - w - EDGE)));
      const inY = (y: number) => Math.round(Math.max(EDGE, Math.min(y, window.innerHeight - h - EDGE)));
      if (side === "top" || side === "bottom") {
        const left = inX(midX - w / 2);
        setAt({ left, top: inY(side === "top" ? a.top - h - GAP : a.bottom + GAP), point: midX - left });
      } else {
        const top = inY(midY - h / 2);
        setAt({ left: inX(side === "left" ? a.left - w - GAP : a.right + GAP), top, point: midY - top });
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [anchor, side]);

  // The page moving under it, or its anchor going away, puts it away.
  useEffect(() => {
    window.addEventListener("blur", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("blur", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  const across = side === "top" || side === "bottom";
  const pointer = { top: "bottom-[-6px] border-b-2 border-r-2", bottom: "top-[-6px] border-l-2 border-t-2", left: "right-[-6px] border-r-2 border-t-2", right: "left-[-6px] border-b-2 border-l-2" }[side];
  return (
    <motion.div
      ref={box}
      role="tooltip"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={fade}
      className="pointer-events-none fixed z-[200] w-max border-2 border-[rgb(var(--gold-tip))] bg-[#1a1c21] text-[12px] leading-[16px] text-[#a09b8c] shadow-[0_0_14px_rgba(0,0,0,0.6)]"
      style={at ? { left: at.left, top: at.top } : { left: 0, top: 0, visibility: "hidden" }}
    >
      <span aria-hidden className={`absolute h-[10px] w-[10px] rotate-45 border-[rgb(var(--gold-tip))] bg-[#1a1c21] ${pointer}`} style={at ? { [across ? "left" : "top"]: at.point - 6 } : undefined} />
      <div className="relative">{tip}</div>
    </motion.div>
  );
}
