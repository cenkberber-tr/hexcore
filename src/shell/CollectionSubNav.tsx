// The Collection's sub-tab row, like the client's: Champions · Skins · Emotes ·
// Runes · Spells · Items · Icons · Wards · Chromas · Finishers. Runes and Items
// open their own pages; the rest are views of the Collection page.
import { activeCollectionTab, COLLECTION_TABS } from "@/features/collection/collectionTabs";
import { useCollectionDots } from "@/features/collection/newItems";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";

export function CollectionSubNav() {
  const page = useNav((s) => s.page);
  const active = activeCollectionTab(page, useNav((s) => s.view.collectionTab));
  const dots = useCollectionDots();
  return (
    <nav className="relative z-10 flex h-[36px] shrink-0 items-stretch pl-[28px] pr-[24px]">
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
            className="sub-tab"
          >
            {t(x.label)}
            {/* Something new in there since you last looked. */}
            <span aria-hidden className={`absolute right-[1px] top-[9px] h-[6px] w-[6px] rounded-full bg-gold-1 shadow-[0_0_6px_2px_rgb(var(--gold-3))] transition-opacity duration-200 ${dots.has(x.id) && !on ? "opacity-100" : "opacity-0"}`} />
          </button>
        );
      })}
    </nav>
  );
}
