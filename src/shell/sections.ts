// Where every page sits in the client-style shell. The League client has a top
// bar (Play button, text tabs, icon tabs) and a row of sub-tabs under it; Hexcore keeps that layout so the client's muscle
// memory works here, and puts each of its pages where the client has the
// closest thing. Pages the client has no place for are under Tools.

import { tk } from "@/i18n";
import type { PageId } from "@/stores/navigation";

export type SectionId = "play" | "home" | "tools" | "profile" | "collection" | "loot" | "store" | "yourshop" | "clash" | "pass";

export interface Section {
  label: string;
  /** Sub-tabs, in order; the first one opens when the section's top tab is clicked. */
  pages: { id: PageId; label: string }[];
}

export const SECTIONS: Record<SectionId, Section> = {
  play: {
    label: tk("Play"),
    pages: [
      { id: "lobby", label: tk("Create Lobby") },
      // Not a tab: champion select covers the window while it is open (ChampSelectOverlay).
      { id: "champselect", label: tk("Champion select") },
    ],
  },
  // The client's "LoL" hub tab.
  home: {
    label: "LoL",
    pages: [
      // The LoL tab has the client's left menu (features/home/HomeRail) instead of sub-tabs.
      { id: "patch-summary", label: tk("Patch Summary") },
      { id: "home-event", label: tk("Events") },
      { id: "patch-notes", label: tk("Patch Notes") },
    ],
  },
  tools: {
    label: tk("Tools"),
    pages: [
      // Hexcore's detailed match history and player summary.
      { id: "player-lookup", label: tk("Profile Analysis") },
      { id: "scenario", label: tk("Scenario Builder") },
      { id: "automation", label: tk("Automation") },
    ],
  },
  profile: {
    label: tk("Profile"),
    pages: [
      { id: "profile", label: tk("Overview") },
      { id: "profile-challenges", label: tk("Challenges") },
      { id: "profile-matches", label: tk("Match History") },
      { id: "profile-ranked", label: tk("Ranked") },
      // Shown only while the client has it (SubNav).
      { id: "profile-highlights", label: tk("Highlights") },
      { id: "profile-studio", label: tk("Customize") },
    ],
  },
  collection: {
    label: tk("Collection"),
    pages: [
      // The sub-tab row is the client's ten tabs (CollectionSubNav); these are the pages behind them.
      { id: "collection", label: tk("Collection") },
      { id: "runes", label: tk("Runes") },
      { id: "items", label: tk("Items") },
    ],
  },
  loot: {
    label: tk("Loot"),
    pages: [
      { id: "loot", label: tk("Crafting") },
      { id: "sanctum", label: tk("The Sanctum") },
      { id: "mythic-shop", label: tk("Mythic Shop") },
    ],
  },
  store: { label: tk("Store"), pages: [{ id: "store", label: tk("Store") }] },
  // The client's Your Shop: an icon tab left of Collection, lit only while the event is open.
  yourshop: { label: tk("Your Shop"), pages: [{ id: "yourshop", label: tk("Your Shop") }] },
  // The client's own icon tab; its sub-tabs (ClashSubNav) are views of the one page.
  clash: { label: "Clash", pages: [{ id: "clash", label: "Clash" }] },
  // The client's event pass, its own page seen through Hexcore (features/pass).
  pass: { label: tk("Event Pass"), pages: [{ id: "pass", label: tk("Event Pass") }] },
};

const BY_PAGE = new Map<PageId, SectionId>(
  (Object.entries(SECTIONS) as [SectionId, Section][]).flatMap(([sid, s]) => s.pages.map((p) => [p.id, sid] as const)),
);

/** The section a page belongs to (its top tab). */
export function sectionOf(page: PageId): SectionId {
  return BY_PAGE.get(page) ?? "home";
}

/** Every page is placed exactly once; used by the tests. */
export function placedPages(): PageId[] {
  return [...BY_PAGE.keys()];
}
