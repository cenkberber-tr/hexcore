// The row of sub-tabs under the top bar (the client's "Overview · Challenges ·
// Match History" row), 34px tall, starting 40px in. The underline slides to the
// tab that is clicked. Hidden for sections with a single page. Profile ›
// Overview has the client's player search at the right end (ProfileSearch).

import { useId } from "react";
import { motion } from "framer-motion";
import { useTransition } from "@/components/motion";
import { useNav } from "@/stores/navigation";
import { usePlayScreen } from "@/stores/playScreen";
import { t } from "@/i18n";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { ProfileSearch } from "./ProfileSearch";
import { StoreSubNav } from "./StoreSubNav";
import { CollectionSubNav } from "./CollectionSubNav";
import { SECTIONS, sectionOf } from "./sections";

export function SubNav() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const page = useNav((s) => s.page);
  const go = useNav((s) => s.go);
  const sectionId = sectionOf(page);
  const section = SECTIONS[sectionId];
  const slide = useTransition(0.28);
  // Create Lobby's game select has the client's own tab row in this place.
  const gameSelect = usePlayScreen((s) => s.shown);
  // The Store's sub-tabs are views of one page (its catalog, cart and dialogs stay loaded).
  if (sectionId === "store") return <StoreSubNav />;
  if (sectionId === "collection") return <CollectionSubNav />;
  // The LoL tab has the client's left menu instead (features/home/HomeRail).
  if (sectionId === "home") return null;
  if (section.pages.length < 2) return null;
  if (page === "lobby" && gameSelect) return null;
  return (
    <nav className="relative z-10 flex h-[36px] shrink-0 items-stretch gap-[24px] pb-[4px] pl-[48px] pr-[31px]">
      {section.pages.map((p) => {
        const active = p.id === page;
        return (
          <button
            key={p.id}
            type="button"
            data-sound="textClick"
            aria-current={active ? "page" : undefined}
            onClick={() => {
              // A searched player's Overview and Match History keep showing that player.
              const searched = useNav.getState().view.player as SearchedPlayer | undefined;
              go(p.id);
              if (searched && (p.id === "profile" || p.id === "profile-matches")) useNav.getState().setView("player", searched, false);
            }}
            className={`relative flex items-center font-display text-[12px] font-bold uppercase tracking-[0.07em] transition-colors duration-150 ${
              active ? "text-gold-1" : "text-[#cdbe91] hover:text-gold-1"
            }`}
          >
            {t(p.label)}
            {active && <motion.span layoutId={`sub-rail-${sectionId}-${rail}`} transition={slide} className="absolute inset-x-0 bottom-[2px] h-[2px] bg-gold-1/80" />}
          </button>
        );
      })}
      {/* The client shows its player search on Overview only. */}
      {page === "profile" && <ProfileSearch />}
    </nav>
  );
}
