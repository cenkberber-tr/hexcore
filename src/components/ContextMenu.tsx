// A small menu at the pointer, in the client's look: an optional heading and a list of actions.
// It closes on a choice, a press outside it, Escape, a scroll or a resize.
//
// Motion: the menu fades in at the pointer, where it stays, and keeps inside the window.
import { wholePixel } from "@/lib/wholePixel";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { DURATION, useTransition } from "@/components/motion";

export interface MenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  /** Can't be used now: stays in the list, dimmed. */
  disabled?: boolean;
  /** In red: takes something away. */
  danger?: boolean;
  onPick: () => void;
}
export interface MenuAt {
  x: number;
  y: number;
  title?: string;
  items: MenuItem[];
}

const EDGE = 6;

export function ContextMenu({ at, onClose }: { at: MenuAt | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const pop = useTransition(DURATION.micro);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    // On whole screen pixels at every window size (CLAUDE.md, invariant 15).
    setPos({
      left: wholePixel(Math.max(EDGE, Math.min(at.x, window.innerWidth - el.offsetWidth - EDGE))),
      top: wholePixel(Math.max(EDGE, Math.min(at.y, window.innerHeight - el.offsetHeight - EDGE))),
    });
    el.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus({ preventScroll: true });
  }, [at]);

  useLayoutEffect(() => {
    if (!at) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    // Taken before anything under the menu hears it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const onScroll = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [at, onClose]);

  return createPortal(
    <AnimatePresence>
      {at && (
        <motion.div
          ref={ref}
          key={`${at.x}:${at.y}`}
          role="menu"
          style={{ left: pos.left, top: pos.top }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: DURATION.micro * 0.7 } }}
          transition={pop}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-[150] min-w-[200px] max-w-[320px] origin-top-left border border-gold-4 bg-[#1a1c21] py-[2px] shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
        >
          {at.title && <div className="border-b border-[#3c3c41] px-[12px] py-[8px] text-[12px] leading-[16px] text-[#a09b8c]">{at.title}</div>}
          {at.items.map((i) => (
            <button
              key={i.key}
              type="button"
              role="menuitem"
              disabled={i.disabled}
              onClick={() => {
                onClose();
                i.onPick();
              }}
              className={`flex min-h-[32px] w-full items-center gap-[10px] px-[12px] py-[6px] text-left text-[13px] leading-[16px] outline-none transition-colors duration-100 enabled:hover:bg-teal-1/[0.08] focus-visible:bg-teal-1/[0.08] disabled:cursor-default disabled:opacity-40 ${
                i.danger ? "text-[#e84057]" : "text-gold-soft enabled:hover:text-gold-1"
              }`}
            >
              {i.icon && <span className="flex w-[16px] shrink-0 justify-center">{i.icon}</span>}
              {i.label}
            </button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
