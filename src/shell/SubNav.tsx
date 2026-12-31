// The row of sub-tabs under the top bar (the client's "Overview · Challenges ·
// Match History" row), 34px tall, starting 40px in. The underline fades to the
// tab that is clicked (`.sub-tab` in index.css, the client's own values). Hidden for sections with a single page. Profile ›
// Overview has the client's player search at the right end (ProfileSearch).

import { Fragment, useEffect } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { HIGHLIGHTS_CONFIG, type HighlightsConfig } from "@/lib/highlights";
import { challengesRetire } from "@/lib/rankedNotices";
import { useNav } from "@/stores/navigation";
import { useSeasonNews } from "@/stores/seasonNews";
import { localeTag, t } from "@/i18n";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { LootWallet } from "./LootWallet";
import { ProfileSearch } from "./ProfileSearch";
import { StoreSubNav } from "./StoreSubNav";
import { ClashSubNav } from "./ClashSubNav";
import { CollectionSubNav } from "./CollectionSubNav";
import { SECTIONS, sectionOf } from "./sections";

/**
 * What the Challenges tab says before the year's seasonal challenges are retired: a mark on the tab
 * until the page is opened once, and the date on hover.
 */
function useRetiring(page: string, on: boolean): { tip: string; fresh: boolean } | null {
  const { data: season } = useLcuQuery<{ seasonId: number; seasonStart: number; seasonEnd: number; metadata?: { currentSplit?: number; totalSplit?: number } }>(on ? "/lol-seasons/v1/season/product/LOL" : null, { retry: false, keep: true });
  const seen = useSeasonNews((s) => s.challenges);
  const news = on ? challengesRetire(season, Date.now()) : null;
  const id = season?.seasonId ?? 0;
  useEffect(() => {
    if (news && page === "profile-challenges" && seen !== id) useSeasonNews.getState().set({ challenges: id });
  }, [news, page, seen, id]);
  if (!news) return null;
  const date = new Date(news.date).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" });
  return {
    tip: t("The {year} seasonal challenges are retired on {date}. The {next} ones come with the new ranked season.", { year: news.year, date, next: news.year + 1 }),
    fresh: seen !== id,
  };
}

export function SubNav() {
  const page = useNav((s) => s.page);
  const go = useNav((s) => s.go);
  const sectionId = useNav((s) => sectionOf(s.page));
  const section = SECTIONS[sectionId];
  const inProfile = sectionId === "profile";
  const loot = sectionId === "loot";
  const retiring = useRetiring(page, inProfile);
  // The client too shows its Highlights tab only where the feature is on.
  const { data: highlights } = useLcuQuery<HighlightsConfig>(inProfile ? HIGHLIGHTS_CONFIG : null, { retry: false, keep: true });
  // The Store's sub-tabs are views of one page (its catalog, cart and dialogs stay loaded).
  if (sectionId === "store") return <StoreSubNav />;
  if (sectionId === "collection") return <CollectionSubNav />;
  if (sectionId === "clash") return <ClashSubNav />;
  // The LoL tab has the client's left menu instead (features/home/HomeRail).
  if (sectionId === "home") return null;
  // Create Lobby has the client's own tab row in this place; champion select covers the window.
  if (sectionId === "play" || section.pages.length < 2) return null;
  return (
    <nav className={`relative z-10 flex h-[36px] shrink-0 items-stretch pr-[31px] ${loot ? "pl-[17px] pt-[4px]" : "pb-[4px] pl-[36px]"}`}>
      {section.pages.map((p) => {
        const active = p.id === page;
        if (p.id === "profile-highlights" && !active && !highlights?.isHighlightsEnabled) return null;
        const news = p.id === "profile-challenges" ? retiring : null;
        return (
          <Fragment key={p.id}>
          <button
            type="button"
            data-sound="textClick"
            aria-current={active ? "page" : undefined}
            onClick={() => {
              // A searched player's Overview and Match History keep showing that player.
              const searched = useNav.getState().view.player as SearchedPlayer | undefined;
              go(p.id);
              if (searched && (p.id === "profile" || p.id === "profile-matches")) useNav.getState().setView("player", searched, false);
            }}
            title={news?.tip}
            className={`sub-tab relative ${loot ? "client-caps [&:lang(tr)]:normal-case" : ""}`}
          >
            {t(p.label)}
            {news?.fresh && <span aria-hidden className="absolute right-[2px] top-[6px] h-[6px] w-[6px] rotate-45 bg-gold-3" />}
          </button>
          {/* The client sets Crafting apart from the rest of Loot. */}
          {p.id === "loot" && <span aria-hidden className="mx-[20px] h-[20px] w-px self-center bg-gradient-to-t from-transparent via-gold-soft to-transparent" />}
          </Fragment>
        );
      })}
      {/* The client shows its player search on Overview only. */}
      {page === "profile" && <ProfileSearch />}
      {sectionId === "loot" && <LootWallet />}
    </nav>
  );
}
