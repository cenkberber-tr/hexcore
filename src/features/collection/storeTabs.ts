// The Store's sub-tabs, in the client's order. Kept apart from the page so the
// sub-tab row (shell/SubNav) can draw them without loading the whole store.
import { tk } from "@/i18n";

export type StoreTab = "FEATURED" | "CHAMPIONS" | "SKINS" | "LOOT" | "ACCESSORIES" | "EMPORIUM";

export const STORE_TABS: { id: StoreTab; label: string }[] = [
  { id: "FEATURED", label: tk("Featured") },
  { id: "CHAMPIONS", label: tk("Champions") },
  { id: "SKINS", label: tk("Skins") },
  { id: "LOOT", label: tk("Loot") },
  { id: "ACCESSORIES", label: tk("Accessories") },
  { id: "EMPORIUM", label: tk("Essence Emporium") },
];

/** Older links (other pages, navigation history) named catalog categories. */
const OLD: Record<string, StoreTab> = {
  SALES: "FEATURED",
  CHAMPION: "CHAMPIONS",
  STATSTONE: "CHAMPIONS",
  CHAMPION_SKIN: "SKINS",
  RECOLOR: "SKINS",
  SUMMONER_ICON: "ACCESSORIES",
  WARD_SKIN: "ACCESSORIES",
  EMOTE: "ACCESSORIES",
  ESSENCE: "EMPORIUM",
};

export function storeTabOf(v: unknown): StoreTab {
  if (typeof v === "string" && STORE_TABS.some((x) => x.id === v)) return v as StoreTab;
  return (typeof v === "string" && OLD[v]) || "FEATURED";
}
