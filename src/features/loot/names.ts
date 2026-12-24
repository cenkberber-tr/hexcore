// Loot items' names, kinds and texts, shared by everything on the Loot pages.
import { t, tk } from "@/i18n";
import { HIDDEN_LOOT_IDS, knownLootName } from "@/lib/lootNames";
import type { LootItem, LootRecipe } from "@/lib/types";

export const knownName = knownLootName;
/**
 * Loot text comes in the client's language. Champion and skin shards are
 * renamed from game data in the app's language (set by the Loot page while it
 * renders); a few common items have their own translations.
 */
let localName: (i: LootItem) => string | undefined = () => undefined;
export function setLocalNames(f: (i: LootItem) => string | undefined) {
  localName = f;
}
/**
 * Names the client leaves empty, and its longer texts, come from the loot plugin's own file in
 * the app's language (CommunityDragon's rcp-fe-lol-loot trans.json, keys like
 * loot_name_chest_128), loaded by the Loot page.
 */
let lootText: Record<string, string> = {};
export function setLootText(text: Record<string, string>) {
  lootText = text;
}
/** One of the client's own texts, its {{names}} filled in; "" while it isn't loaded. */
export function clientText(key: string, values: Record<string, string | number> = {}): string {
  return (lootText[key] ?? "").replace(/\{\{(\w+)\}\}/g, (all, k: string) => (k in values ? String(values[k]) : all)).trim();
}

// Items in a craft response can be partial, so every field is read defensively.
const translated = (i: LootItem) => lootText[`loot_name_${(i.lootId ?? "").toLowerCase()}`] || lootText[`loot_name_${(i.lootName ?? "").toLowerCase()}`];
export const nameOf = (i: LootItem) =>
  localName(i) || knownName(i.lootId ?? "") || i.itemDesc || i.localizedName || translated(i) || (i.lootName || i.lootId || "").replace(/_/g, " ");

export type Category = "all" | "chests" | "champions" | "skins" | "eternals" | "emotes" | "wards" | "icons" | "other";

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "all", label: tk("All") },
  { id: "chests", label: tk("Materials") },
  { id: "champions", label: tk("Champions") },
  { id: "skins", label: tk("Skins") },
  { id: "eternals", label: tk("Eternals") },
  { id: "emotes", label: tk("Emotes") },
  { id: "wards", label: tk("Ward Skins") },
  { id: "icons", label: tk("Icons") },
  { id: "other", label: tk("Other") },
];

export function categoryOf(i: LootItem): Exclude<Category, "all"> {
  const type = i.type;
  if (type === "CHEST" || type === "MATERIAL" || i.lootId === "CURRENCY_mythic") return "chests";
  if (type.startsWith("CHAMPION")) return "champions";
  if (type.startsWith("SKIN")) return "skins";
  if (type.startsWith("STATSTONE")) return "eternals";
  if (type.startsWith("WARDSKIN")) return "wards";
  if (type.startsWith("EMOTE")) return "emotes";
  if (type.startsWith("SUMMONERICON")) return "icons";
  return "other";
}

/** Notification text per recipe: [done, failed] ("Opening complete", not "Open complete"). */
export const DONE: Record<string, [string, string]> = {
  OPEN: [tk("Opening complete"), tk("Could not open it")],
  DISENCHANT: [tk("Disenchanting complete"), tk("Could not disenchant it")],
  UPGRADE: [tk("Upgrade complete"), tk("Could not upgrade it")],
  REROLL: [tk("Reroll complete"), tk("Reroll failed")],
  FORGE: [tk("Crafting complete"), tk("Could not craft it")],
  REDEEM: [tk("Unlocked"), tk("Could not unlock it")],
};

export const RECIPE_LABEL: Record<string, string> = {
  DISENCHANT: tk("Disenchant"),
  UPGRADE: tk("Unlock"),
  OPEN: tk("Open"),
  REROLL: tk("Reroll"),
  FORGE: tk("Forge"),
};

export const isHiddenLoot = (i: Partial<LootItem>) => {
  const id = i.lootId ?? "";
  const name = i.lootName ?? "";
  if (HIDDEN_LOOT_IDS.has(id) || HIDDEN_LOOT_IDS.has(name)) return true;
  const dc = (i.displayCategories ?? "").trim().toUpperCase();
  if (dc === "NONE" || dc === "HIDDEN") return true;
  const type = i.type ?? "";
  const known = Boolean(knownName(id) || knownName(name));
  if (dc === "" && type !== "CHEST" && !known) return true;
  const cat = categoryOf({ ...i, type, lootId: id, lootName: name } as LootItem);
  if (
    cat === "other" &&
    !i.tilePath &&
    !i.itemDesc &&
    !i.localizedName &&
    !translated(i as LootItem) &&
    !known
  ) {
    return true;
  }
  return false;
};

/** "Skin Shard", "Permanent Champion"… under the item's name, as in the client's menu. */
export const SUBTITLE: Record<string, string> = {
  SKIN_RENTAL: tk("Skin Shard"),
  SKIN: tk("Permanent Skin"),
  CHAMPION_RENTAL: tk("Champion Shard"),
  CHAMPION: tk("Permanent Champion"),
  WARDSKIN_RENTAL: tk("Ward Skin Shard"),
  WARDSKIN: tk("Permanent Ward Skin"),
  EMOTE: tk("Emote"),
  SUMMONERICON: tk("Summoner Icon"),
  CHEST: tk("Chest"),
  MATERIAL: tk("Material"),
  STATSTONE_SHARD: tk("Eternals Shard"),
  STATSTONE: tk("Permanent Eternals"),
  COMPANION: tk("Little Legend"),
};
/** The item's kind in words: "Skin Shard". */
export const kindOf = (i: LootItem) => t(SUBTITLE[i.type] ?? CATEGORIES.find((c) => c.id === categoryOf(i))?.label ?? "Other");

/** The disenchant question's title per kind (the client's loot_disenchant_title_*). */
export const DISENCHANT_TITLE: Record<string, string> = {
  SKIN_RENTAL: tk("Disenchant Skin Shard"),
  SKIN: tk("Disenchant Permanent Skin"),
  CHAMPION_RENTAL: tk("Disenchant Champion Shard"),
  CHAMPION: tk("Disenchant Permanent Champion"),
  WARDSKIN_RENTAL: tk("Disenchant Ward Skin Shard"),
  WARDSKIN: tk("Disenchant Permanent Ward Skin"),
  SUMMONERICON: tk("Disenchant Summoner Icon"),
};

/** The client's text for a recipe ("Disenchant" / "and get Essence"), from the loot plugin's translations. */
export function recipeText(r: LootRecipe, kind: "name" | "desc"): string | undefined {
  const base = r.recipeName.toLowerCase();
  for (const k of [base, base.replace("_rental", "")]) {
    const v = lootText[`loot_recipe_${kind}_${k}`];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}
