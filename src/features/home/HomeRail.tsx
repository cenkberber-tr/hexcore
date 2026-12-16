// The LoL home page's left menu, like the client's: Hexcore's Overview first,
// then the client's own pages (events, skins, ranked…) from
// /lol-activity-center/v1/content/client-nav, Patch Notes at the bottom. The
// selected item shows the page's picture behind it; pages not yet opened carry
// a dot. Without the client only Overview and Patch Notes are listed.
import { useId } from "react";
import { motion } from "framer-motion";
import { LayoutDashboard, ScrollText } from "lucide-react";
import type { ReactNode } from "react";
import { useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import type { HomeNavItem } from "@/lib/homeContent";
import { useConnection } from "@/stores/connection";
import { useHomeSeen } from "@/stores/homeSeen";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";

export const HOME_NAV = "/lol-activity-center/v1/content/client-nav";

/** The client's pages that open inside the home page (patch notes are Hexcore's own page). */
export function useHomeNav() {
  const connected = useConnection((s) => s.status.state === "connected");
  const q = useLcuQuery<{ data?: HomeNavItem[] }>(connected ? HOME_NAV : null);
  return (q.data?.data ?? []).filter((i) => i.action?.type === "lc_home_tab" && i.navigationItemID);
}

export function HomeRail() {
  const page = useNav((s) => s.page);
  const tab = useNav((s) => s.view.homeTab) as string | undefined;
  const items = useHomeNav();
  const seen = useHomeSeen((s) => s.seen);
  const open = (id: string) => {
    const nav = useNav.getState();
    if (nav.page === "home-event") nav.setView("homeTab", id);
    else {
      nav.go("home-event");
      nav.setView("homeTab", id, false);
    }
  };
  return (
    <nav className="home-rail relative z-10 flex w-[216px] shrink-0 flex-col pb-[25px] pt-[10px]">
      <RailItem active={page === "dashboard"} onClick={() => useNav.getState().go("dashboard")} icon={<LayoutDashboard size={17} strokeWidth={1.8} />} label={t("Overview")} />
      {items.map((i) => (
        <RailItem
          key={i.id}
          active={page === "home-event" && tab === i.navigationItemID}
          onClick={() => open(i.navigationItemID)}
          // The client's icons are cream-coloured pictures (another site's, so they can't be used as a mask).
          icon={i.icon?.url ? <img src={i.icon.url} alt="" draggable={false} className="h-[17px] w-[17px] object-contain opacity-85 transition-opacity duration-150 group-hover:opacity-100" /> : null}
          picture={i.background?.url}
          label={i.title}
          unseen={!seen.includes(i.navigationItemID)}
        />
      ))}
      {/* The client has no line above Patch Notes: it just sits at the bottom. */}
      <div className="mt-auto pt-[8px]">
        <RailItem active={page === "patch-notes"} onClick={() => useNav.getState().go("patch-notes")} icon={<ScrollText size={17} strokeWidth={1.8} />} label={t("Patch Notes")} />
      </div>
    </nav>
  );
}

function RailItem({ active, onClick, icon, label, picture, unseen }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; picture?: string; unseen?: boolean }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const slide = useTransition(0.28);
  return (
    <button type="button" onClick={onClick} className="group relative flex min-h-[60px] items-center gap-[9px] py-[6px] pl-[35px] pr-[14px] text-left">
      {active && (
        <motion.span layoutId={`home-rail-active-${rail}`} transition={slide} className="absolute inset-y-[3px] left-0 right-0 overflow-hidden">
          {picture ? <img src={picture} alt="" draggable={false} className="h-full w-full object-cover object-left opacity-90" /> : <span className="block h-full w-full bg-gradient-to-r from-[#1e2328] to-transparent" />}
          <span className="absolute inset-0 bg-gradient-to-r from-[#010a13]/30 via-[#010a13]/55 to-transparent" />
          <span className="absolute inset-y-0 left-0 w-[2px] bg-gold-2" />
        </motion.span>
      )}
      {unseen && !active && <span className="notify-dot absolute left-[19px] top-1/2 h-[6px] w-[6px] -translate-y-1/2" />}
      <span className={`relative flex h-[18px] w-[18px] shrink-0 items-center justify-center transition-colors duration-150 ${active ? "text-gold-1" : "text-[#cdbe91] group-hover:text-gold-1"}`}>{icon}</span>
      <span className={`relative line-clamp-2 max-w-[128px] font-display text-[13px] font-bold leading-[16px] tracking-[0.04em] transition-colors duration-150 ${active ? "text-gold-1" : "text-[#f0e6d2]/90 group-hover:text-[#f0e6d2]"}`}>{label}</span>
    </button>
  );
}
