// The row of sub-tabs under the top bar (the client's "Overview · Challenges ·
// Match History" row), 34px tall, starting 40px in. The underline fades to the
// tab that is clicked (`.sub-tab` in index.css, the client's own values). Hidden for sections with a single page. Profile ›
// Overview has the client's player search at the right end (ProfileSearch).

import { useNav } from "@/stores/navigation";
import { usePlayScreen } from "@/stores/playScreen";
import { t } from "@/i18n";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { ProfileSearch } from "./ProfileSearch";
import { StoreSubNav } from "./StoreSubNav";
import { CollectionSubNav } from "./CollectionSubNav";
import { SECTIONS, sectionOf } from "./sections";

export function SubNav() {
  const page = useNav((s) => s.page);
  const go = useNav((s) => s.go);
  const sectionId = sectionOf(page);
  const section = SECTIONS[sectionId];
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
    <nav className="relative z-10 flex h-[36px] shrink-0 items-stretch pb-[4px] pl-[36px] pr-[31px]">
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
            className="sub-tab"
          >
            {t(p.label)}
          </button>
        );
      })}
      {/* The client shows its player search on Overview only. */}
      {page === "profile" && <ProfileSearch />}
    </nav>
  );
}
