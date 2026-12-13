// The Collection's sub-tabs, in the client's order. Most are views of the
// Collection page; Runes and Items are pages of their own. Kept apart from the
// page so the sub-tab row (shell/SubNav) can draw them without loading it.
import { tk } from "@/i18n";
import type { PageId } from "@/stores/navigation";

export type CollectionTab = "champions" | "skins" | "emotes" | "runes" | "spells" | "items" | "icons" | "wards" | "chromas" | "finishers";

export const COLLECTION_TABS: { id: CollectionTab; label: string; page: PageId }[] = [
  { id: "champions", label: tk("Champions"), page: "collection" },
  { id: "skins", label: tk("Skins"), page: "collection" },
  { id: "emotes", label: tk("Emotes"), page: "collection" },
  { id: "runes", label: tk("Runes"), page: "runes" },
  { id: "spells", label: tk("Spells"), page: "collection" },
  { id: "items", label: tk("Items"), page: "items" },
  { id: "icons", label: tk("Icons"), page: "collection" },
  { id: "wards", label: tk("Wards"), page: "collection" },
  { id: "chromas", label: tk("Chromas"), page: "collection" },
  { id: "finishers", label: tk("Finishers"), page: "collection" },
];

/** The tab the Collection page shows for a stored value (the client opens on Champions). */
export function collectionTabOf(v: unknown): CollectionTab {
  return COLLECTION_TABS.some((x) => x.id === v && x.page === "collection") ? (v as CollectionTab) : "champions";
}

/** The sub-tab that is lit for a page and the Collection's stored tab. */
export function activeCollectionTab(page: PageId, view: unknown): CollectionTab {
  return COLLECTION_TABS.find((x) => x.page === page && x.page !== "collection")?.id ?? collectionTabOf(view);
}
