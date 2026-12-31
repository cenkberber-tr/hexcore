// The LoL home page's left menu, like the client's: Hexcore's Patch Summary first,
// then the client's own pages (events, skins, ranked…) from
// /lol-activity-center/v1/content/client-nav, Patch Notes at the bottom. The
// selected item shows the page's picture at its left; pages not yet opened carry
// a dot, those ending within two days a clock. Without the client only Patch Summary and Patch Notes are listed.
// Hexcore's own extra: the handle on its edge slides the menu away, so the page gets its room.
import { useCallback, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, Clock, ScrollText, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { hasEnded, isEnding, type HomeNavItem } from "@/lib/homeContent";
import { useConnection } from "@/stores/connection";
import { useHomeSeen } from "@/stores/homeSeen";
import { usePatchList } from "@/features/patchnotes/usePatches";
import { useNav } from "@/stores/navigation";
import { hasUnreadPatch, usePatchSeen } from "@/stores/patchSeen";
import { t } from "@/i18n";
import { preloadHomePages } from "./preloadPages";

const MAGIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-navigation/global/default/activity-center";

export const HOME_NAV = "/lol-activity-center/v1/content/client-nav";

/** The client's pages that open inside the home page (patch notes are Hexcore's own page). */
export function useHomeNav() {
  const connected = useConnection((s) => s.status.state === "connected");
  const q = useLcuQuery<{ data?: HomeNavItem[] }>(connected ? HOME_NAV : null);
  const items = (q.data?.data ?? []).filter((i) => i.action?.type === "lc_home_tab" && i.navigationItemID && !hasEnded(i.endsAt));
  return { items, loading: connected && !q.data && !q.error, error: q.error };
}

/** The menu's width, and what is left of it (the handle's room) when it is hidden. */
const MENU_W = 214;
const HIDDEN_W = 20;

const ENTRY = "min-h-[43px] flex-[0_1_61px]";

export function HomeRail() {
  const hidden = useHomeSeen((s) => s.menuHidden);
  const toggle = useHomeSeen((s) => s.toggleMenu);
  const slide = useTransition(DURATION.size);
  const page = useNav((s) => s.page);
  const tab = useNav((s) => s.view.homeTab) as string | undefined;
  const { items } = useHomeNav();
  // No page picked yet (the tab was just opened): the first one shows, as in the client.
  const shown = items.find((i) => i.navigationItemID === tab) ?? items[0];
  const seen = useHomeSeen((s) => s.seen);
  // A patch newer than the last one read here: a dot on Patch Notes.
  const unread = usePatchSeen(hasUnreadPatch);
  const newest = usePatchList().list?.[0]?.patch;
  useEffect(() => {
    if (newest) usePatchSeen.getState().setLatest(newest);
  }, [newest]);
  // The client's 48px entries, 13px apart, close up to fit (down to 43px in all); past that the list scrolls.
  const list = useRef<HTMLDivElement>(null);
  const fadeEnds = useCallback(() => {
    const el = list.current;
    if (!el) return;
    el.style.setProperty("--top", el.scrollTop > 1 ? "24px" : "0px");
    el.style.setProperty("--end", el.scrollHeight - el.clientHeight - el.scrollTop > 1 ? "24px" : "0px");
  }, []);
  useEffect(() => {
    fadeEnds();
    window.addEventListener("resize", fadeEnds);
    return () => window.removeEventListener("resize", fadeEnds);
  }, [fadeEnds, items.length]);
  // After the open page's own pictures have had their moment.
  const ids = items.map((i) => i.navigationItemID).join("|");
  useEffect(() => {
    if (!ids) return;
    let stop = () => {};
    const id = window.setTimeout(() => (stop = preloadHomePages(ids.split("|"))), 800);
    return () => {
      window.clearTimeout(id);
      stop();
    };
  }, [ids]);
  const open = (id: string) => {
    const nav = useNav.getState();
    if (nav.page === "home-event") nav.setView("homeTab", id);
    else {
      nav.go("home-event");
      nav.setView("homeTab", id, false);
    }
  };
  return (
    <motion.div className="relative z-10 flex shrink-0" initial={false} animate={{ width: hidden ? HIDDEN_W : MENU_W }} transition={slide}>
    <div className="relative min-w-0 flex-1 overflow-hidden">
    {/* Hangs from the moving edge, so it slides off as a whole; hidden, it can't be tabbed into. */}
    <nav
      className={`home-rail absolute inset-y-0 right-0 flex flex-col pb-[40px] transition-[opacity,visibility] duration-300 ${hidden ? "invisible opacity-0" : "visible opacity-100"}`}
      style={{ width: MENU_W }}
    >
      <div ref={list} onScroll={fadeEnds} className="home-rail-list flex min-h-0 flex-1 flex-col overflow-y-auto pb-[8px] pt-[14px]">
        <RailItem className={ENTRY} active={page === "patch-summary"} onClick={() => useNav.getState().go("patch-summary")} icon={<TrendingUp size={17} strokeWidth={1.8} />} label={t("Patch Summary")} />
        {items.map((i) => (
          <RailItem
            key={i.id}
            className={ENTRY}
            active={page === "home-event" && i === shown}
            onClick={() => open(i.navigationItemID)}
            // The client's icons are cream-coloured pictures (another site's, so they can't be used as a mask).
            icon={i.icon?.url ? <img src={i.icon.url} alt="" draggable={false} className="theme-art h-[17px] w-[17px] object-contain opacity-85 transition-opacity duration-150 group-hover:opacity-100" /> : null}
            picture={i.background?.url}
            label={i.title}
            ending={isEnding(i.endsAt)}
            unseen={!seen.includes(i.navigationItemID)}
          />
        ))}
      </div>
      <div className="shrink-0">
        <div className="mx-[25px] mb-[16px] h-px bg-grey-4 opacity-50 mix-blend-screen" />
        <RailItem className="h-[32px]" active={page === "patch-notes"} onClick={() => useNav.getState().go("patch-notes")} icon={<ScrollText size={17} strokeWidth={1.8} />} label={t("Patch Notes")} unseen={unread} />
      </div>
    </nav>
    </div>
    <button
      type="button"
      aria-label={hidden ? t("Show menu") : t("Hide menu")}
      aria-expanded={!hidden}
      title={hidden ? t("Show menu") : t("Hide menu")}
      onClick={toggle}
      className="group absolute right-0 top-1/2 flex h-[72px] w-[16px] -translate-y-1/2 items-center justify-center border border-gold-5 bg-hex-black/70 text-gold-soft transition-colors duration-150 hover:border-gold-2 hover:bg-grey-4 hover:text-gold-1"
    >
      <ChevronLeft size={13} strokeWidth={2.2} className={`transition-transform duration-300 ${hidden ? "rotate-180" : ""}`} />
    </button>
    </motion.div>
  );
}

/** One entry, drawn as the client's: the picked one has its picture fading out at the left, in place of its icon, under drifting light. */
function RailItem({ active, onClick, icon, label, picture, unseen, ending, className = "" }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; picture?: string; unseen?: boolean; ending?: boolean; className?: string }) {
  const fade = useTransition(DURATION.size);
  const reduceMotion = useReduceMotion();
  const tone = active ? "text-gold-1" : "text-gold-soft group-hover:text-gold-3";
  return (
    <button type="button" onClick={onClick} className={`group relative flex w-full items-center pl-[35px] text-left ${className}`}>
      <AnimatePresence initial={false}>
        {active && (
          <motion.span key="picked" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="pointer-events-none absolute inset-x-0 top-1/2 h-[48px] -translate-y-1/2 overflow-hidden">
            {reduceMotion ? (
              <img src={`${MAGIC}/ac-navigation-tab/static_navigation_magic.png`} alt="" className="absolute left-0 top-1/2 h-[80px] w-[125%] max-w-none -translate-y-1/2 object-cover" />
            ) : (
              <video src={`${MAGIC}/navigation_magic_idle.webm`} autoPlay muted loop playsInline className="absolute left-0 top-1/2 h-[80px] w-[125%] max-w-none -translate-y-1/2 object-cover" />
            )}
            {picture && (
              <span className="absolute left-0 top-[4px] h-[40px] w-[106px] [mask-image:linear-gradient(90deg,#000_50%,transparent)]">
                <img src={picture} alt="" draggable={false} className="h-full w-full object-cover [mask-image:radial-gradient(87.63%_77.77%_at_30.21%_50%,rgba(0,0,0,0.8)_31%,rgba(0,0,0,0.2)_71%,rgba(0,0,0,0.1)_78.61%,transparent_100%)]" />
              </span>
            )}
          </motion.span>
        )}
      </AnimatePresence>
      {/* About to end: the client's clock, at the corner. Otherwise a dot on a page not opened yet. */}
      {ending ? (
        <Clock size={13} strokeWidth={2.2} className={`absolute left-[22px] top-[-2px] transition-colors duration-150 ${tone}`} />
      ) : (
        unseen && !active && <span className="notify-dot absolute left-[25px] top-[5px] h-[6px] w-[6px]" />
      )}
      <span className={`relative flex h-[20px] w-[20px] shrink-0 items-center justify-center transition-[color,opacity] duration-150 ${active && picture ? "opacity-0" : ""} ${tone}`}>{icon}</span>
      <span className={`relative ml-[8px] line-clamp-2 max-w-[140px] font-display text-[13px] font-bold leading-[16px] tracking-[0.04em] transition-colors duration-150 ${tone}`}>{label}</span>
    </button>
  );
}
