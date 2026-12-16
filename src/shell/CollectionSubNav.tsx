// The Collection's sub-tab row, like the client's: Champions · Skins · Emotes ·
// Runes · Spells · Items · Icons · Wards · Chromas · Finishers. Runes and Items
// open their own pages; the rest are views of the Collection page.
import { useId } from "react";
import { motion } from "framer-motion";
import { useTransition } from "@/components/motion";
import { activeCollectionTab, COLLECTION_TABS } from "@/features/collection/collectionTabs";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";

export function CollectionSubNav() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const page = useNav((s) => s.page);
  const active = activeCollectionTab(page, useNav((s) => s.view.collectionTab));
  const slide = useTransition(0.28);
  return (
    <nav className="relative z-10 flex h-[36px] shrink-0 items-stretch gap-[26px] pl-[40px] pr-[24px]">
      {COLLECTION_TABS.map((x) => {
        const on = x.id === active;
        return (
          <button
            key={x.id}
            type="button"
            data-sound="textClick"
            aria-current={on ? "page" : undefined}
            onClick={() => {
              const nav = useNav.getState();
              if (x.page !== "collection") nav.go(x.page);
              else if (nav.page !== "collection") {
                nav.go("collection");
                nav.setView("collectionTab", x.id, false);
              } else nav.setView("collectionTab", x.id);
            }}
            className={`relative flex items-center font-display text-[12px] font-bold uppercase tracking-[0.07em] transition-colors duration-150 ${
              on ? "text-gold-1" : "text-[#cdbe91] hover:text-gold-1"
            }`}
          >
            {t(x.label)}
            {on && <motion.span layoutId={`sub-rail-collection-${rail}`} transition={slide} className="absolute inset-x-0 bottom-[6px] h-[2px] bg-gold-1/80" />}
          </button>
        );
      })}
    </nav>
  );
}
