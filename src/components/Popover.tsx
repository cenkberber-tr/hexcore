import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/**
 * A panel portaled under (or above) an anchor, right-aligned to it. Closes on an outside click,
 * Escape, window resize and page scroll (scrolls inside the panel are ignored).
 */
export function ToolbarPopover({
  open,
  anchorRef,
  onClose,
  children,
  className = "w-80",
}: {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
  /** Width classes (default w-80). */
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const anchor = anchorRef.current;
    const el = boxRef.current;
    if (!anchor || !el) return;
    const rect = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const EDGE = 8;
    const GAP = 6;
    const left = Math.max(EDGE, Math.min(rect.right - w, window.innerWidth - w - EDGE));
    const spaceBelow = window.innerHeight - rect.bottom - EDGE - GAP;
    const spaceAbove = rect.top - EDGE - GAP;
    const flipUp = spaceBelow < h && spaceAbove > spaceBelow;
    setPos({
      left,
      ...(flipUp ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
    });
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target && (anchorRef.current?.contains(target) || boxRef.current?.contains(target))) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && boxRef.current && (target === boxRef.current || boxRef.current.contains(target))) return;
      onClose();
    };
    const onResize = () => onClose();
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, anchorRef, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      ref={boxRef}
      style={
        pos
          ? { left: pos.left, top: pos.top, bottom: pos.bottom }
          : { left: -9999, top: -9999, visibility: "hidden" }
      }
      className={`fixed z-[150] ${className} max-w-[calc(100vw-16px)] border border-gold-5/70 bg-[#091428] shadow-[0_12px_32px_rgba(0,0,0,0.75)]`}
    >
      {children}
    </div>,
    document.body,
  );
}
