// Shared by the identity window's five tabs: the row of controls, the scrolling list, headings, the
// dot on what is new, the empty search and the hover card over many tiles.
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { Search, X } from "lucide-react";
import { TipCard } from "@/components/HoverTip";
import { challengeArtUrl } from "@/lib/assets";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcu } from "@/lib/lcu";
import { t } from "@/i18n";

/** Case-folding that works for Turkish İ/ı and English I/i. */
export const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");
export const matches = (query: string, ...texts: (string | null | undefined)[]) => {
  const q = norm(query.trim());
  return !q || texts.some((s) => s && norm(s).includes(q));
};

export const Controls = ({ children }: { children: ReactNode }) => <div className="mr-[20px] flex h-[41px] items-center justify-between border-b border-[#1e2328] pb-[10px]">{children}</div>;

export const SELECT = "w-[158px] shrink-0";
export const SELECT_BUTTON = "!h-[30px]";

export function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <span className="relative block h-[30px] w-[200px] shrink-0">
      <Search size={12} strokeWidth={3} className="pointer-events-none absolute left-[9px] top-[9px] z-10 text-gold-soft" />
      <input
        type="text"
        maxLength={50}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("Search")}
        aria-label={t("Search")}
        className="h-full w-full border border-transparent bg-black/70 pl-[27px] pr-[24px] font-body text-[12px] tracking-[0.025em] text-gold-1 outline-none transition-[background-color] placeholder:text-[#a09b8c] [border-image:linear-gradient(to_top,rgb(var(--gold-4)),rgb(var(--gold-5)))_1] focus:bg-hex-black focus:[border-image:linear-gradient(to_top,rgb(var(--gold-3)),rgb(var(--gold-4)))_1]"
      />
      <button
        type="button"
        onClick={() => onChange("")}
        disabled={!value}
        aria-label={t("Clear search")}
        className="absolute right-0 top-0 flex h-[30px] w-[24px] items-center justify-center text-[#a09b8c] transition-[opacity,color] duration-150 hover:text-gold-1 disabled:pointer-events-none disabled:opacity-0"
      >
        <X size={12} strokeWidth={2} />
      </button>
    </span>
  );
}

/** `at`: how far under the controls the list starts. The bar's space is always there. */
export const List = ({ at = 15, children }: { at?: number; children: ReactNode }) => (
  <div className="client-scroll min-h-0 w-[697px] flex-1 overflow-y-auto overflow-x-hidden" style={{ marginTop: at }}>
    {children}
  </div>
);

export const HeadingRow = ({ children, height = 41 }: { children: ReactNode; height?: number }) => (
  <h4 className="client-caps flex items-center font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-[#a09b8c]" style={{ height }}>
    {children}
  </h4>
);

export function EmptySearch({ onClear }: { onClear?: () => void }) {
  return (
    <div className="flex h-full flex-col items-center pt-[70px]">
      <p className="font-body text-[14px] leading-[20px] tracking-[0.025em] text-[#a09b8c]">{onClear ? t("Sorry, nothing matches your search.") : t("Nothing to show here yet.")}</p>
      {onClear && (
        <button type="button" className="lol-btn-ghost lol-btn-sm mt-[28px]" onClick={onClear}>
          {t("Clear search")}
        </button>
      )}
    </div>
  );
}

/** The client's glowing dot on what is new. */
export const Pip = ({ className = "" }: { className?: string }) => <span aria-hidden className={`pointer-events-none absolute h-[9px] w-[9px] rounded-full bg-[#ffd75e] shadow-[0_0_8px_2px_rgb(var(--gold-3)/0.8)] ${className}`} />;

export const art = (name: string) => challengeArtUrl(name);

// ---------------------------------------------------------------------------
// What is new since the tab was last open: the client's own record, kept with the account

export type SeenTab = "icons" | "tokens" | "titles" | "banners";
const seenPath = (tab: SeenTab) => `/lol-settings/v2/account/LCUPreferences/lol-customizer-${tab}`;

/** When a tab was last left (ms), or null while it is unknown: nothing counts as new then. */
export function useLastSeen(tab: SeenTab): [number | null, () => void] {
  const { data } = useLcuQuery<{ data?: { lastVisitTime?: number } | null }>(seenPath(tab), { retry: false });
  const [left, setLeft] = useState<number | null>(null);
  const markSeen = useCallback(() => {
    const now = Date.now();
    setLeft(now);
    void lcu.put(seenPath(tab), { schemaVersion: 1, data: { lastVisitTime: now } }).catch(() => undefined);
  }, [tab]);
  return [left ?? data?.data?.lastVisitTime ?? null, markSeen];
}

export const isNew = (acquired: number, seen: number | null) => !!seen && acquired >= seen;

/** Runs when the tab closes or another one opens. */
export function useOnLeave(run: () => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    // React mounts twice in development: only a tab that was really shown counts.
    const shown = Date.now();
    return () => {
      if (Date.now() - shown > 300) latest.current();
    };
  }, []);
}

// ---------------------------------------------------------------------------
// One hover card for a list of tiles

export function useTips(side: "top" | "right") {
  const [at, setAt] = useState<{ anchor: HTMLElement; tip: ReactNode } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setAt(null);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const over = useCallback(
    (tip: () => ReactNode) => ({
      onMouseEnter: (e: MouseEvent<HTMLElement>) => {
        const anchor = e.currentTarget;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setAt({ anchor, tip: tip() }), 120);
      },
      onMouseLeave: hide,
    }),
    [hide],
  );
  return { over, hide, card: at, side };
}

/** Drawn on the page itself: inside the window its place would be counted from the window's corner. */
export const Tips = ({ tips }: { tips: ReturnType<typeof useTips> }) =>
  createPortal(<AnimatePresence>{tips.card && <TipCard anchor={tips.card.anchor} side={tips.side} tip={tips.card.tip} onClose={tips.hide} />}</AnimatePresence>, document.body);
