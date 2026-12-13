// Names for loot items the client leaves unnamed (chests, capsules,
// currencies), shared by the Loot Manager and the Accounts page.
import { useEffect, useState } from "react";
import { t, tk, useLang } from "@/i18n";

const KNOWN_NAMES: Record<string, string> = {
  CURRENCY_champion: tk("Blue Essence"),
  CURRENCY_cosmetic: tk("Orange Essence"),
  CURRENCY_mythic: tk("Mythic Essence"),
  CURRENCY_RP: tk("RP"),
  MATERIAL_key: tk("Hextech Key"),
  MATERIAL_key_fragment: tk("Key Fragment"),
  MATERIAL_clashtickets: tk("Clash Tickets"),
  CHEST_generic: tk("Hextech Chest"),
  CHEST_champion_mastery: tk("Masterwork Chest"),
  CHEST_723: tk("Mystery Icon"),
  // Level-up capsules: the client sends no name for these (seen on patch 16.23).
  CHEST_128: tk("Champion Capsule"),
  CHEST_129: tk("Glorious Champion Capsule"),
};

/**
 * Loot left over from old events that the client still lists but that is empty and nameless
 * ("MATERIAL_240", shown as "Other"): hidden everywhere loot is listed.
 */
export const HIDDEN_LOOT_IDS: ReadonlySet<string> = new Set(["MATERIAL_240"]);

/** Our own name for a common item, in the app's language. */
export const knownLootName = (id: string) => (KNOWN_NAMES[id] ? t(KNOWN_NAMES[id]!) : undefined);

/**
 * The loot plugin's own texts in the app's language (CommunityDragon's
 * rcp-fe-lol-loot trans.json, keys like loot_name_chest_128): names the
 * client leaves empty. Loaded once per language.
 */
const cache = new Map<string, Promise<Record<string, string>>>();
export function loadLootText(lang: string): Promise<Record<string, string>> {
  let p = cache.get(lang);
  if (!p) {
    p = fetch(`https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/${lang === "tr" ? "tr_tr" : "default"}/trans.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
      .catch(() => ({}));
    cache.set(lang, p);
  }
  return p;
}

export function useLootText(): Record<string, string> {
  const lang = useLang();
  const [text, setText] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    void loadLootText(lang).then((x) => alive && setText(x));
    return () => {
      alive = false;
    };
  }, [lang]);
  return text;
}

/** The loot plugin's name for an id ("CHEST_128" → "Şampiyon Kapsülü"), if it has one. */
export const lootTextName = (text: Record<string, string>, id: string) => text[`loot_name_${id.toLowerCase()}`] || undefined;

/** Champion, skin and ward items named the way the crafting page labels them: "Zeri Kristali", "Kalıcı Zeri". */
const SHARD_TYPES = new Set(["CHAMPION_RENTAL", "SKIN_RENTAL", "WARDSKIN_RENTAL"]);
const PERMANENT_TYPES = new Set(["CHAMPION", "SKIN", "WARDSKIN"]);

/**
 * A saved loot item's name for the Accounts page: our own name, the loot
 * plugin's text when the client left it empty ("CHEST_128"), and shards and
 * permanents marked as such.
 */
export function savedLootName(l: { lootId: string; type: string; name: string }, text: Record<string, string>): string {
  const base = knownLootName(l.lootId) ?? (/^[A-Z0-9_ ]+$/.test(l.name) ? (lootTextName(text, l.lootId) ?? l.name) : l.name);
  if (SHARD_TYPES.has(l.type)) return t("{name} Shard", { name: base });
  if (PERMANENT_TYPES.has(l.type)) return t("Permanent {name}", { name: base });
  return base;
}
