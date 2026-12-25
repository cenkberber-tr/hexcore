// League-styled tooltips for the whole app. Native `title` tooltips can't be
// themed, so on hover the title is moved to `data-tip` (which also stops the
// browser's own tooltip) and shown in our own box after a short delay.
import { useEffect, useRef, useState } from "react";

interface Tip {
  text: string;
  x: number;
  y: number;
  above: boolean;
}

const DELAY = 350;

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const current = useRef<Element | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const hide = () => {
      clearTimeout(timer.current);
      current.current = null;
      setTip(null);
    };

    const onOver = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[title],[data-tip]");
      if (!el) return hide();
      // Take over the native title (React may set it again on re-render).
      const title = el.getAttribute("title");
      if (title !== null) {
        if (title) el.setAttribute("data-tip", title);
        // Emptied (title=""): nothing to say any more, e.g. while the button's own menu is open. Left
        // out altogether (undefined) it can't be told from a title already taken over.
        else el.removeAttribute("data-tip");
        el.removeAttribute("title");
      }
      if (el === current.current) return;
      hide();
      const text = el.getAttribute("data-tip");
      if (!text) return;
      current.current = el;
      timer.current = setTimeout(() => {
        if (current.current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const above = r.bottom + 60 > window.innerHeight;
        setTip({ text, x: r.left + r.width / 2, y: above ? r.top - 8 : r.bottom + 8, above });
      }, DELAY);
    };

    const onOut = (e: MouseEvent) => {
      const to = e.relatedTarget as Element | null;
      if (current.current && (!to || !current.current.contains(to))) hide();
    };

    document.addEventListener("mouseover", onOver);
    document.addEventListener("mouseout", onOut);
    document.addEventListener("mousedown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("mouseover", onOver);
      document.removeEventListener("mouseout", onOut);
      document.removeEventListener("mousedown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
      clearTimeout(timer.current);
    };
  }, []);

  if (!tip) return null;
  // Keep it on screen horizontally.
  const left = Math.min(Math.max(tip.x, 140), window.innerWidth - 140);
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-[200] max-w-[260px] whitespace-pre-line border border-gold-5 bg-hex-black/95 px-3 py-2 text-[12px] leading-snug text-gold-1 shadow-lg shadow-black/60"
      style={{ left, top: tip.y, transform: `translate(-50%, ${tip.above ? "-100%" : "0"})` }}
    >
      {tip.text}
    </div>
  );
}
