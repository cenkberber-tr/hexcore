import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { noShiftTextSelect, useRangeSelect } from "@/hooks/useRangeSelect";
import { createPortal } from "react-dom";
import { Box, ExternalLink, Check, Plus, CheckSquare, CircleUserRound, Flame, Gem, LayoutGrid, Search, Smile, Sparkles, Swords, VenetianMask, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { RequiresClient } from "@/components/league";
import { ConfirmDialog, EmptyState, GameImage, InlineError, PageHeader, Select, Spinner, useEscape } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { ESSENCE_ICON, essenceIconOf, lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { useSkinNames } from "@/lib/gameData";
import { useChampions } from "@/hooks/useGameData";
import { errorMessage, formatNumber } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { LootItem, LootRecipe } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { HIDDEN_LOOT_IDS, knownLootName, loadLootText } from "@/lib/lootNames";
import { openChampion, openSkin } from "@/lib/links";
import { useNav } from "@/stores/navigation";
import { MythicShop } from "@/features/collection/MythicShop";
import { t, tk, useLang } from "@/i18n";
import { DURATION, EASE, FadeSwitch, useTransition } from "@/components/motion";
import { useSessionState } from "@/stores/sessionState";
import { RerollCrafter } from "./RerollCrafter";

/* ---------------------------------------------------------------- */
/* Naming & categories                                               */
/* ---------------------------------------------------------------- */

const knownName = knownLootName;
/**
 * Loot text comes in the client's language. Champion and skin shards are
 * renamed from game data in the app's language (set by the Loot page while it
 * renders); a few common items have their own translations.
 */
let localName: (i: LootItem) => string | undefined = () => undefined;
/**
 * Names the client leaves empty come from the loot plugin's own text in the
 * app's language (CommunityDragon's rcp-fe-lol-loot trans.json, keys like
 * loot_name_chest_128), loaded by the Loot page.
 */
let lootText: Record<string, string> = {};
// Items in a craft response can be partial, so every field is read defensively.
const translated = (i: LootItem) => lootText[`loot_name_${(i.lootId ?? "").toLowerCase()}`] || lootText[`loot_name_${(i.lootName ?? "").toLowerCase()}`];
const nameOf = (i: LootItem) =>
  localName(i) || knownName(i.lootId ?? "") || i.itemDesc || i.localizedName || translated(i) || (i.lootName || i.lootId || "").replace(/_/g, " ");

type Category = "all" | "chests" | "champions" | "skins" | "eternals" | "emotes" | "wards" | "icons" | "other";

const CATEGORIES: { id: Category; label: string }[] = [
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

const CATEGORY_ICON: Record<Category, typeof Box> = {
  all: LayoutGrid,
  chests: Box,
  champions: Swords,
  skins: VenetianMask,
  eternals: Flame,
  wards: Flame,
  emotes: Smile,
  icons: CircleUserRound,
  other: Sparkles,
};

/** The client's category icons for the rail (others keep a drawn icon). */
const CATEGORY_ART: Partial<Record<Category, string>> = {
  all: "all.png",
  chests: "chest.png",
  champions: "champion.png",
  skins: "skin.png",
  eternals: "eternals.png",
  wards: "wardskin.png",
  emotes: "emote.png",
  icons: "summonericon.png",
};

type LootSort = "alpha" | "value" | "rarity" | "champion" | "redeemable" | "count";
/** The client's loot sort options (Alphabetical, Value, Rarity, Champion, Redeemable), plus Quantity. */
const SORTS: { id: LootSort; label: string }[] = [
  { id: "alpha", label: tk("Alphabetical") },
  { id: "value", label: tk("Value") },
  { id: "rarity", label: tk("Rarity") },
  { id: "champion", label: tk("Champion") },
  { id: "redeemable", label: tk("Redeemable") },
  { id: "count", label: tk("Quantity") },
];
const RARITY_ORDER = ["ULTIMATE", "MYTHIC", "LEGENDARY", "EPIC", "DEFAULT"];
const isRedeemable = (i: LootItem) => i.redeemableStatus === "REDEEMABLE" || i.redeemableStatus === "REDEEMABLE_RENTAL";

/**
 * One number in the bottom bar: icon above, count below. Keys and chests show even at 0, as in
 * the client, so `icon` stands in when the player has none; `mask` draws the icon in the bar's
 * colour (the client's outline chest).
 */
function BarCount({ item, count, label, icon, mask }: { item: LootItem | undefined; count?: number; label?: string; icon?: string; mask?: string }) {
  if (!item && !icon && !mask) return null;
  // Essences get the client's tray icons, not their loot tiles.
  const src = icon ?? (item && essenceIconOf(item.lootId)) ?? lcuAssetUrl(item?.tilePath);
  return (
    <div className="flex w-[50px] shrink-0 flex-col items-center gap-[3px]" title={label ?? (item ? nameOf(item) : undefined)}>
      {mask ? (
        <span aria-hidden className="h-[22px] w-[22px] bg-grey-1" style={{ mask: `url(${mask}) center / contain no-repeat`, WebkitMask: `url(${mask}) center / contain no-repeat` }} />
      ) : (
        <GameImage src={src} alt="" className="h-[24px] w-[24px] object-contain" />
      )}
      <span className="font-display text-[13px] font-bold tracking-[0.05em] text-grey-1">{count ?? item?.count ?? 0}</span>
    </div>
  );
}

function categoryOf(i: LootItem): Exclude<Category, "all"> {
  const type = i.type;
  if (type === "CHEST" || type === "MATERIAL") return "chests";
  if (type.startsWith("CHAMPION")) return "champions";
  if (type.startsWith("SKIN")) return "skins";
  if (type.startsWith("STATSTONE")) return "eternals";
  if (type.startsWith("WARDSKIN")) return "wards";
  if (type.startsWith("EMOTE")) return "emotes";
  if (type.startsWith("SUMMONERICON")) return "icons";
  return "other";
}

/** Notification text per recipe: [done, failed] ("Opening complete", not "Open complete"). */
const DONE: Record<string, [string, string]> = {
  OPEN: [tk("Opening complete"), tk("Could not open it")],
  DISENCHANT: [tk("Disenchanting complete"), tk("Could not disenchant it")],
  UPGRADE: [tk("Upgrade complete"), tk("Could not upgrade it")],
  REROLL: [tk("Reroll complete"), tk("Reroll failed")],
  FORGE: [tk("Crafting complete"), tk("Could not craft it")],
  REDEEM: [tk("Unlocked"), tk("Could not unlock it")],
};

const RECIPE_LABEL: Record<string, string> = {
  DISENCHANT: tk("Disenchant"),
  UPGRADE: tk("Unlock"),
  OPEN: tk("Open"),
  REROLL: tk("Reroll"),
  FORGE: tk("Forge"),
};

const essenceValue = (n: number, lootName: string) =>
  lootName === "CURRENCY_cosmetic" ? t("{n} Orange Essence", { n: formatNumber(n) }) : t("{n} Blue Essence", { n: formatNumber(n) });

/* ---------------------------------------------------------------- */
/* Recipes                                                           */
/* ---------------------------------------------------------------- */

interface PlannedCraft {
  recipe: LootRecipe;
  label: string;
  body: string[]; // non-currency inputs sent to the craft endpoint
  costs: { lootId: string; quantity: number; have: number }[];
  affordable: boolean;
  supported: boolean;
  reason?: string;
}

const isCurrency = (id: string) => id.startsWith("CURRENCY_");
const isHiddenLoot = (i: Partial<LootItem>) => {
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

/**
 * Only plan recipes we can fill unambiguously: every non-currency slot needs
 * one item of a single known kind. Anything else (e.g. rerolls that need you
 * to choose 3 items) is left to the client.
 */
function plan(recipe: LootRecipe, item: LootItem, inventory: Map<string, LootItem>): PlannedCraft {
  const body: string[] = [];
  const costs: PlannedCraft["costs"] = [];
  let supported = true;
  let reason: string | undefined;

  for (const slot of recipe.slots) {
    const ids = slot.lootIds;
    if (ids.length === 1 && isCurrency(ids[0]!)) {
      costs.push({ lootId: ids[0]!, quantity: slot.quantity, have: inventory.get(ids[0]!)?.count ?? 0 });
      continue;
    }
    // Since patch 16.23 the client sends some slots with an empty list. For a
    // chest that slot is its key (Hextech chests open with MATERIAL_key);
    // anywhere else the server fills it, so it's left out of the request.
    if (ids.length === 0) {
      if (recipe.type === "OPEN" && item.type === "CHEST" && item.lootId === "CHEST_generic") {
        body.push("MATERIAL_key");
        costs.push({ lootId: "MATERIAL_key", quantity: slot.quantity, have: inventory.get("MATERIAL_key")?.count ?? 0 });
      }
      continue;
    }
    const pick = ids.includes(item.lootId) && !body.includes(item.lootId) ? item.lootId : ids.length === 1 ? ids[0]! : null;
    if (!pick || slot.quantity !== 1) {
      supported = false;
      reason = t("Needs you to choose several items; use the client for this one.");
      continue;
    }
    body.push(pick);
    costs.push({ lootId: pick, quantity: 1, have: inventory.get(pick)?.count ?? 0 });
  }

  const need = new Map<string, number>();
  for (const c of costs) need.set(c.lootId, (need.get(c.lootId) ?? 0) + c.quantity);
  const affordable = [...need.entries()].every(([id, q]) => (inventory.get(id)?.count ?? 0) >= q);
  if (supported && !affordable) {
    const missing = [...need.entries()].find(([id, q]) => (inventory.get(id)?.count ?? 0) < q)?.[0];
    reason = missing === "MATERIAL_key" ? t("Needs a Hextech Key.") : t("Not enough {item}.", { item: missing ? (knownName(missing) ?? missing) : "" });
  }

  return { recipe, label: RECIPE_LABEL[recipe.type] ? t(RECIPE_LABEL[recipe.type]!) : recipe.type, body, costs, affordable, supported, reason };
}

/**
 * Make the loot plugin reload the player's loot from the server. Without
 * force=true it answers TOO_FREQUENT and keeps its copy (tested on patch 16.24).
 */
const forceLootRefresh = () => lcu.post<string>("/lol-loot/v1/refresh?force=true").catch(() => undefined);

/** Response of POST /lol-loot/v1/recipes/{name}/craft (fields read defensively). */
interface CraftResult {
  added?: { deltaCount?: number; playerLoot?: Partial<LootItem> }[];
  redeemed?: { deltaCount?: number; playerLoot?: Partial<LootItem> }[];
}

/** One thing a craft gave, and how many. */
export interface Gain {
  item: LootItem;
  count: number;
}

/**
 * What a craft gave. The response's added and redeemed items come first
 * (redeemed ones, like icons that go straight to the account, never show up in
 * the loot list); then anything whose count went up between the two loot lists,
 * because some recipes (a single chest, icon bundles) report little or nothing.
 */
export function gainsOf(res: CraftResult | null | undefined, before: LootItem[] | null, after: LootItem[] | null): Gain[] {
  const out = new Map<string, Gain>();
  const afterById = new Map((after ?? []).map((i) => [i.lootId, i]));
  const add = (raw: Partial<LootItem> | undefined, count: number) => {
    const id = raw?.lootId || raw?.lootName;
    if (!id || count <= 0 || HIDDEN_LOOT_IDS.has(id)) return;
    const full = { ...(afterById.get(id) ?? {}), ...raw, lootId: id } as LootItem;
    if (!full.tilePath) full.tilePath = afterById.get(id)?.tilePath ?? "";
    const prev = out.get(id);
    out.set(id, { item: full, count: (prev?.count ?? 0) + count });
  };
  for (const a of res?.added ?? []) add(a.playerLoot, a.deltaCount ?? 1);
  for (const a of res?.redeemed ?? []) add(a.playerLoot, Math.abs(a.deltaCount ?? 1) || 1);
  if (before && after) {
    const was = new Map(before.map((i) => [i.lootId, i.count]));
    for (const i of after) {
      if (isHiddenLoot(i)) continue;
      const delta = i.count - (was.get(i.lootId) ?? 0);
      if (delta > 0 && !out.has(i.lootId)) out.set(i.lootId, { item: i, count: delta });
    }
  }
  return [...out.values()];
}

/** Shows what a chest, an icon bundle, a forge or a reroll produced. */
function CraftResultDialog({ gains, onClose }: { gains: Gain[] | null; onClose: () => void }) {
  const got = gains ?? [];
  return (
    <ConfirmDialog open={gains !== null} title={t("You got")} confirmLabel={t("OK")} wide={got.length > 3} onCancel={onClose} onConfirm={onClose}>
      {got.length === 0 ? (
        <div>{t("The client didn't report what was added. Check your loot list.")}</div>
      ) : (
        <div className={`grid max-h-[60vh] gap-3 overflow-y-auto pr-1 ${got.length > 3 ? "grid-cols-4" : "grid-cols-3"}`}>
          {got.map(({ item, count }) => (
            <div key={item.lootId} className="lol-card cursor-default text-left">
              <GameImage src={lcuAssetUrl(item.tilePath)} alt={nameOf(item)} className="aspect-square w-full object-cover object-top" />
              <div className="px-2 py-1.5">
                <div className="truncate text-[12px] text-gold-1" title={nameOf(item)}>
                  {nameOf(item)}
                </div>
                <div className="text-[11px] text-grey-faint">×{formatNumber(count)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </ConfirmDialog>
  );
}

/** The client's own loot art (context-menu and category icons). */
const LOOT_ASSETS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default/assets";
/** The client's outline chest, used on "+ chest" and the chest count. */
const CHEST_ICON = `${LOOT_ASSETS}/category_icons/chest.png`;
const MENU_ICON: Record<string, string> = {
  DISENCHANT: "disenchant.png",
  REROLL: "reroll.png",
  UPGRADE: "upgrade.png",
  OPEN: "open.png",
  FORGE: "forge.png",
  REDEEM: "redeem.png",
};

/** "Skin Shard", "Permanent Champion"… under the item's name, as in the client's menu. */
const SUBTITLE: Record<string, string> = {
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

/** The badge over an item: owned, redeemable, or its champion missing (red, as in the client). */
function statusOf(item: LootItem): { label: string; cls: string; bad: boolean } | null {
  if (item.itemStatus === "OWNED" || item.redeemableStatus === "ALREADY_OWNED") return { label: t("Already owned"), cls: "bg-[#6b1f1f] text-[#f0e6d2]", bad: true };
  if (item.redeemableStatus === "REDEEMABLE_RENTAL" || item.redeemableStatus === "REDEEMABLE") return { label: t("Redeemable"), cls: "bg-[#0b3d4e] text-[#cdfafa]", bad: false };
  if (item.redeemableStatus === "CHAMPION_NOT_OWNED") return { label: t("Champion not owned"), cls: "bg-[#6b1f1f] text-[#f0e6d2]", bad: true };
  return null;
}

/** The item's rarity from its tags ("rarity_epic"), as the client reads it: the gem under the tile. */
const RARITY_NAME: Record<string, string> = { rarity_epic: tk("Epic"), rarity_legendary: tk("Legendary"), rarity_mythic: tk("Mythic"), rarity_ultimate: tk("Ultimate") };
const rarityTagOf = (i: LootItem) => i.tags?.toLowerCase().split(",").find((x) => RARITY_NAME[x]) ?? null;

/**
 * A tile as in the client (rcp-fe-lol-loot .loot-item-visual): teal border and a blue wash for a
 * shard, gold for a permanent, with the lit border on hover; then the rarity gem and legacy mark.
 */
function LootTileArt({ item, name, lit }: { item: LootItem; name: string; lit: boolean }) {
  const border = `${LOOT_ASSETS}/border_images/${item.isRental ? "shard" : "permanent"}`;
  const rarity = rarityTagOf(item);
  const mark = item.tags?.toLowerCase().split(",").find((x) => x === "legacy" || x === "exclusive");
  return (
    <>
      <GameImage src={lcuAssetUrl(item.tilePath)} alt={name} className="absolute inset-0 h-full w-full object-cover" />
      <span aria-hidden className={`absolute inset-0 bg-black transition-opacity duration-150 ${lit ? "opacity-0" : "opacity-0 group-hover/tile:opacity-25"}`} />
      <img src={`${border}.png`} alt="" draggable={false} className={`absolute left-1/2 top-1/2 w-[70px] max-w-none -translate-x-1/2 -translate-y-1/2 ${lit ? "opacity-0" : "group-hover/tile:opacity-0"}`} />
      <img src={`${border}_hover.png`} alt="" draggable={false} className={`absolute left-1/2 top-1/2 w-[70px] max-w-none -translate-x-1/2 -translate-y-1/2 ${lit ? "" : "opacity-0 group-hover/tile:opacity-100"}`} />
      {/* Over the border too: the wash is what makes the grey shard border teal. */}
      {item.isRental && (
        <span
          aria-hidden
          className="absolute inset-0 bg-[#1b9eb0] opacity-70 mix-blend-color"
          style={{ WebkitMaskImage: "radial-gradient(circle closest-side at 50% 50%, rgba(0,0,0,.6) 100%, #fff 0)", maskImage: "radial-gradient(circle closest-side at 50% 50%, rgba(0,0,0,.6) 100%, #fff 0)" }}
        />
      )}
      {rarity && <img src={`${LOOT_ASSETS}/rarity_icons/${rarity}.png`} alt="" draggable={false} className="absolute -bottom-[30px] left-1/2 h-[32px] w-[67px] max-w-none -translate-x-1/2 -translate-y-1/2" />}
      {mark && <img src={`${LOOT_ASSETS}/tag_icons/${mark}.png`} alt="" draggable={false} className="absolute -bottom-[3px] -left-[3px] h-[20px] w-[20px]" />}
    </>
  );
}

/** Splash art for champions and skins (centered splash), else the item's tile. */
function artOf(item: LootItem): string | null {
  const id = item.storeItemId ?? 0;
  if (id > 0 && (item.type.startsWith("SKIN") || item.type.startsWith("CHAMPION"))) return skinSplashUrl(item.type.startsWith("CHAMPION") ? id * 1000 : id);
  return lcuAssetUrl(item.tilePath);
}

/**
 * The client's hover card (rcp-fe-lol-loot .loot-item-tooltip): art with the name over its foot,
 * the status banner on its top edge, the store value, and what the shard gives or costs.
 */
function LootHoverCard({ item, anchor }: { item: LootItem; anchor: DOMRect }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; arrow: number; flip: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const middle = anchor.top + anchor.height / 2;
    const flip = anchor.right + 16 + el.offsetWidth > window.innerWidth - 8;
    const left = flip ? Math.max(8, anchor.left - el.offsetWidth - 16) : anchor.right + 16;
    const top = Math.max(24, Math.min(middle - el.offsetHeight / 2, window.innerHeight - el.offsetHeight - 8));
    setPos({ left, top, arrow: middle - top, flip });
  }, [anchor]);
  const status = statusOf(item);
  const rarity = rarityTagOf(item);
  const legacy = item.tags?.split(",").includes("legacy");
  const champion = item.type.startsWith("CHAMPION");
  const essence = item.disenchantLootName === "CURRENCY_cosmetic" ? "currency_cosmetic.png" : "currency_champion.png";
  const square = /^(WARDSKIN|EMOTE|SUMMONERICON)/.test(item.type);
  const kind = SUBTITLE[item.type] ? t(SUBTITLE[item.type]!) : t(CATEGORIES.find((c) => c.id === categoryOf(item))?.label ?? "Other");
  const line = (label: string, amount: number) => (
    <div className="flex items-center justify-between leading-[20px]">
      <span>{label}</span>
      <span className="flex w-[54px] items-center justify-between">
        <img src={`${LOOT_ASSETS}/context_menu/${essence}`} alt="" className="h-[11px] object-contain" />
        {amount > 0 ? `+${amount}` : amount}
      </span>
    </div>
  );
  return createPortal(
    <motion.div
      ref={box}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: DURATION.micro }}
      className="pointer-events-none fixed z-[200] w-[304px] border-2 border-[#785a28] bg-[#1a1c21] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c] shadow-[0_0_20px_rgba(0,0,0,0.6)]"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
    >
      {/* The pointer to the tile, with the border on its two sides. */}
      <span
        aria-hidden
        className={`absolute h-[15px] w-[15px] -translate-y-1/2 rotate-45 border-[#785a28] bg-[#0b141d] ${pos?.flip ? "-right-[9px] border-r-2 border-t-2" : "-left-[9px] border-b-2 border-l-2"}`}
        style={{ top: pos?.arrow ?? 0 }}
      />
      {status && (
        <span className={`absolute inset-x-0 -top-[13px] z-10 flex justify-center`}>
          <span className={`h-[24px] px-[2px] leading-[22px] ${status.bad ? "text-[#be1e37]" : "text-[#a09b8c]"}`} style={{ borderStyle: "solid", borderWidth: 1, borderImage: `url(${LOOT_ASSETS}/tooltips/action-banner.png) 49% fill / 50% 24px / 0 20px` }}>
            {status.label}
          </span>
        </span>
      )}
      <div className={`relative overflow-hidden bg-[#010a13] ${square ? "h-[300px]" : "h-[200px]"}`}>
        <GameImage src={artOf(item)} alt="" className="h-full w-full object-cover object-[center_20%]" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(0deg, #010a13 15%, rgba(1,10,19,0) 55%)" }} />
        <div className="absolute inset-x-[16px] bottom-0">
          <div className="mb-[6px] flex items-center justify-between gap-[8px]">
            <span className="min-w-0 truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-[#f0e6d2]">{nameOf(item)}</span>
            {item.value > 0 && item.type !== "CHEST" && item.type !== "MATERIAL" && (
              <span className="flex w-[50px] shrink-0 items-center justify-between" title={t("Store value")}>
                <img src={champion ? `${LOOT_ASSETS}/context_menu/currency_champion.png` : ESSENCE_ICON.rp} alt="" className="h-[12px] w-[12px] object-contain" />
                {item.value}
              </span>
            )}
          </div>
          <div className="mb-[10px] flex items-center justify-between">
            <span className="flex items-center">
              {rarity && <img src={`${LOOT_ASSETS}/tooltips/${rarity}.png`} alt="" className="mr-[3px] h-[12px] object-contain" />}
              {rarity ? t("{rarity} {kind}", { rarity: t(RARITY_NAME[rarity]!), kind }) : kind}
            </span>
            <span className="flex items-center gap-[8px]">
              {legacy && <span>{t("Legacy content")}</span>}
              {item.count > 1 && <span>×{item.count}</span>}
            </span>
          </div>
        </div>
      </div>
      {(item.disenchantValue > 0 || item.upgradeEssenceValue > 0) && (
        <div className="border-t border-[#1e2328] px-[16px] py-[10px]">
          {item.disenchantValue > 0 && line(t("Disenchant for essence"), item.disenchantValue)}
          {item.upgradeEssenceValue > 0 && line(t("Upgrade to permanent"), -item.upgradeEssenceValue)}
        </div>
      )}
    </motion.div>,
    document.body,
  );
}

/** The client's text for a recipe ("Disenchant" / "and get Essence"), from the loot plugin's translations. */
function recipeText(r: LootRecipe, kind: "name" | "desc"): string | undefined {
  const base = r.recipeName.toLowerCase();
  for (const k of [base, base.replace("_rental", "")]) {
    const v = lootText[`loot_recipe_${kind}_${k}`];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}

/**
 * The client's loot context menu: opens next to the clicked tile with the
 * item's name, kind and status, then one row per recipe (icon, verb, what you
 * get, essence gained or spent). A row runs straight away, like the client;
 * Reroll switches to picking three shards.
 */
function LootMenu({
  item,
  anchor,
  inventory,
  onClose,
  onCrafted,
  onReroll,
  championName,
  championOwned,
}: {
  /** The skin's champion, for "Unlock champion" when you don't have it. */
  championName?: string;
  /** Whether that champion is owned now (it may have been bought after the loot loaded). */
  championOwned?: boolean;
  item: LootItem;
  anchor: DOMRect;
  inventory: Map<string, LootItem>;
  onClose: () => void;
  /** After a craft: the response, the loot list before it, and whether to show what it gave (chests, bundles, forging). */
  onCrafted: (res: CraftResult | null, before: LootItem[], show: boolean) => void;
  onReroll: (i: LootItem) => void;
}) {
  const [recipes, setRecipes] = useState<LootRecipe[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pop = useTransition(DURATION.micro);
  useEscape(onClose);

  // Bumped to ask for the recipes again after the loot plugin reloads.
  const [reload, setReload] = useState(0);
  const reloaded = useRef(false);
  useEffect(() => {
    let alive = true;
    lcu
      .get<LootRecipe[]>(`/lol-loot/v1/recipes/initial-item/${encodeURIComponent(item.lootId)}`)
      .then((r) => alive && setRecipes(r))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
    // The recipes change with the shard's status (no Upgrade while its champion isn't owned).
  }, [item.lootId, item.redeemableStatus, reload]);
  // A skin shard whose champion was bought after the loot loaded: the plugin
  // leaves Upgrade out of its recipes until it reloads the loot. Reload once.
  useEffect(() => {
    if (!recipes || reloaded.current || !championOwned || !item.type.startsWith("SKIN")) return;
    if (recipes.some((r) => r.type === "UPGRADE" || r.type === "REDEEM")) return;
    reloaded.current = true;
    void forceLootRefresh().then(() => setReload((n) => n + 1));
  }, [recipes, championOwned, item.type]);

  // Right of the tile, or left of it when there's no room; kept inside the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = anchor.right + 6;
    if (left + w > window.innerWidth - 8) left = Math.max(8, anchor.left - w - 6);
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min(anchor.top, window.innerHeight - h - 8));
    setPos({ left, top });
  }, [anchor, recipes, error]);

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  // Same order as the client's menu.
  const ORDER = ["REROLL", "DISENCHANT", "UPGRADE", "REDEEM", "OPEN", "FORGE"];
  const rank = (type: string) => (ORDER.indexOf(type) + 1 || 99);
  const plans = (recipes ?? []).map((r) => plan(r, item, inventory)).sort((a, b) => rank(a.recipe.type) - rank(b.recipe.type));
  const maxRepeat = (p: PlannedCraft) => {
    let n = item.count;
    for (const c of p.costs) if (c.quantity > 0) n = Math.min(n, Math.floor(c.have / c.quantity));
    return Math.max(0, n);
  };
  const owned = item.itemStatus === "OWNED" || item.redeemableStatus === "ALREADY_OWNED";
  const status = statusOf(item);

  async function craft(p: PlannedCraft, repeat: number) {
    setBusy(p.recipe.recipeName + repeat);
    try {
      const before = [...inventory.values()];
      const send = () => lcu.post<CraftResult>(`/lol-loot/v1/recipes/${encodeURIComponent(p.recipe.recipeName)}/craft?repeat=${repeat}`, p.body);
      let res: CraftResult;
      try {
        res = await send();
      } catch (e) {
        // A skin shard whose champion was bought after the loot loaded: the
        // plugin still thinks it isn't owned. Reload the loot and try once more.
        if ((p.recipe.type !== "UPGRADE" && p.recipe.type !== "REDEEM") || !(item.parentStoreItemId && item.parentStoreItemId > 0)) throw e;
        await forceLootRefresh();
        res = await send();
      }
      notify.success(t(DONE[p.recipe.type]?.[0] ?? "Done"), nameOf(item));
      // The page shows what came out of chests, icon bundles and forging. The
      // menu closes either way: a single chest leaves the list, and the menu with it.
      onCrafted(res ?? null, before, p.recipe.type === "OPEN" || p.recipe.type === "FORGE");
      onClose();
    } catch (e) {
      notify.error(t(DONE[p.recipe.type]?.[1] ?? "Could not do that"), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const currencyIcon = (lootId: string) => (lootId === "CURRENCY_cosmetic" ? "currency_cosmetic.png" : lootId === "CURRENCY_champion" ? "currency_champion.png" : null);

  return createPortal(
    // As wide as its rows, like the client's menu; it grows out of the tile's side.
    <motion.div
      ref={box}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={pos ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.96 }}
      transition={pop}
      className="fixed z-[150] max-h-[calc(100vh-16px)] w-max min-w-[250px] max-w-[360px] origin-top-left overflow-y-auto border-2 border-[#785a28] bg-[#010a13] shadow-[0_8px_30px_rgba(0,0,0,0.8)]"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
        <div className="flex items-start gap-2 border-b border-gold-5/60 px-[12px] py-[10px]">
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-[#f0e6d2]">{nameOf(item)}</div>
            <div className="text-[12px] text-grey-1">
              {SUBTITLE[item.type] ? t(SUBTITLE[item.type]!) : t(CATEGORIES.find((c) => c.id === categoryOf(item))?.label ?? "Other")}
              {item.count > 1 && ` · ×${item.count}`}
            </div>
            {/* Champion and skin shards: their card in Champion Info. */}
            {(item.storeItemId ?? 0) > 0 && (item.type.startsWith("CHAMPION") || item.type.startsWith("SKIN")) && (
              <button
                type="button"
                className="mt-1 flex items-center gap-1 whitespace-nowrap text-[11px] text-gold-2 hover:text-gold-1"
                onClick={() => {
                  onClose();
                  if (item.type.startsWith("SKIN")) openSkin(item.storeItemId!);
                  else openChampion(item.storeItemId!);
                }}
              >
                <ExternalLink size={11} /> {t("Open in Champion Info")}
              </button>
            )}
          </div>
          {status && <span className={`-mr-[12px] -mt-[10px] shrink-0 px-[10px] py-[5px] text-[12px] font-semibold ${status.cls}`}>{status.label}</span>}
        </div>
        <div className="py-1">
          {error && <div className="px-4 py-2 text-[12px] text-loss">{error}</div>}
          {!recipes && !error && (
            <div className="flex h-12 items-center justify-center">
              <Spinner size={14} />
            </div>
          )}
          {recipes && plans.length === 0 && <div className="px-4 py-3 text-[12px] text-grey-2">{t("Nothing can be crafted from this item.")}</div>}
          {plans.flatMap((p) => {
            const reroll = p.recipe.type === "REROLL";
            // Upgrading or redeeming something you already own does nothing.
            const pointless = owned && (p.recipe.type === "UPGRADE" || p.recipe.type === "REDEEM");
            const disabled = !!busy || pointless || (!reroll && (!p.supported || !p.affordable));
            const gain = p.recipe.type === "DISENCHANT" ? p.recipe.outputs?.find((o) => o.lootName.startsWith("CURRENCY_")) : undefined;
            const cost = p.costs.find((c) => c.lootId.startsWith("CURRENCY_"));
            const icon = MENU_ICON[p.recipe.type];
            const row = (repeat: number, key: string) => (
              <button
                key={key}
                disabled={disabled}
                onClick={() => (reroll ? onReroll(item) : void craft(p, repeat))}
                title={!reroll && (!p.supported || !p.affordable) ? p.reason : undefined}
                className="group flex w-full items-center gap-[8px] px-[12px] py-[8px] text-left transition-colors enabled:hover:bg-gold-6/30 disabled:opacity-45"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                  {busy === p.recipe.recipeName + repeat ? (
                    <Spinner size={14} />
                  ) : icon ? (
                    // The client's menu icons hold two 18×18 frames side by side (normal, hover).
                    <span
                      aria-hidden
                      className="block h-[18px] w-[18px] bg-[length:200%_100%] bg-left bg-no-repeat group-enabled:group-hover:bg-right"
                      style={{ backgroundImage: `url(${LOOT_ASSETS}/context_menu/${icon})` }}
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 text-[13px] leading-[17px] text-grey-1">
                  <span className="font-bold text-[#f0e6d2]">
                    {repeat > 1 ? t("{action} ×{n}", { action: recipeText(p.recipe, "name") ?? p.label, n: repeat }) : (recipeText(p.recipe, "name") ?? p.label)}
                  </span>{" "}
                  {recipeText(p.recipe, "desc")}
                </span>
                {gain && (
                  <span className="flex shrink-0 items-center gap-1.5 font-display text-[14px] font-bold tracking-[0.075em] text-grey-1">
                    +{gain.quantity * repeat}
                    {currencyIcon(gain.lootName) && <GameImage src={`${LOOT_ASSETS}/context_menu/${currencyIcon(gain.lootName)}`} alt="" className="h-4 w-4 object-contain" />}
                  </span>
                )}
                {!gain && cost && (
                  <span className={`flex shrink-0 items-center gap-1.5 font-display text-[14px] font-bold tracking-[0.075em] ${cost.have >= cost.quantity * repeat ? "text-[#e84057]" : "text-[#e84057]/60"}`}>
                    -{cost.quantity * repeat}
                    {currencyIcon(cost.lootId) && <GameImage src={`${LOOT_ASSETS}/context_menu/${currencyIcon(cost.lootId)}`} alt="" className="h-4 w-4 object-contain" />}
                  </span>
                )}
              </button>
            );
            const many = (p.recipe.type === "OPEN" || p.recipe.type === "FORGE" || p.recipe.type === "DISENCHANT") && maxRepeat(p) > 1;
            return many ? [row(1, p.recipe.recipeName), row(maxRepeat(p), p.recipe.recipeName + "-all")] : [row(1, p.recipe.recipeName)];
          })}
          {item.redeemableStatus === "CHAMPION_NOT_OWNED" && championName && (
            // As in the client: a skin for a champion you don't have offers to unlock that champion (in the Store).
            <button
              onClick={() => {
                onClose();
                useNav.getState().go("store");
                useNav.getState().setView("storeTab", "CHAMPIONS", false);
                useNav.getState().setView("storeSearch", championName, false);
              }}
              className="group flex w-full items-center gap-[8px] px-[12px] py-[8px] text-left transition-colors hover:bg-gold-6/30"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                <span
                  aria-hidden
                  className="h-[18px] w-[18px] bg-[#c8aa6e]"
                  style={{ mask: `url(${LOOT_ASSETS}/category_icons/champion.png) center / contain no-repeat`, WebkitMask: `url(${LOOT_ASSETS}/category_icons/champion.png) center / contain no-repeat` }}
                />
              </span>
              <span className="text-[13px] font-bold text-[#f0e6d2]">{t("Unlock {champion}", { champion: championName })}</span>
            </button>
          )}
        </div>
      </motion.div>,
    document.body,
  );
}

/* ---------------------------------------------------------------- */
/* Bulk disenchant (KBotExt-style)                                   */
/* ---------------------------------------------------------------- */

function BulkDisenchantDialog({ items, open, onClose, onDone }: { items: LootItem[]; open: boolean; onClose: () => void; onDone: () => void }) {
  const [understood, setUnderstood] = useState(false);
  const [progress, setProgress] = useState<{ done: number; failed: number } | null>(null);
  const total = items.length;
  const running = progress !== null;

  const gains = useMemo(() => {
    const g = new Map<string, number>();
    for (const i of items) g.set(i.disenchantLootName, (g.get(i.disenchantLootName) ?? 0) + i.disenchantValue * i.count);
    return [...g.entries()];
  }, [items]);
  const shards = items.reduce((n, i) => n + i.count, 0);

  async function run() {
    let done = 0;
    let failed = 0;
    setProgress({ done, failed });
    for (const i of items) {
      try {
        // Same per-item recipe the client uses; repeat covers duplicates.
        await lcu.post(`/lol-loot/v1/recipes/${encodeURIComponent(i.disenchantRecipeName)}/craft?repeat=${i.count}`, [i.lootId]);
        done++;
      } catch {
        failed++;
      }
      setProgress({ done, failed });
    }
    if (failed) notify.error(t("Disenchanted {done} items, {failed} failed", { done, failed }));
    else notify.success(t("Disenchanted {done} items", { done }));
    setProgress(null);
    setUnderstood(false);
    onDone();
    onClose();
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("Disenchant {n} items?", { n: total })}
      confirmLabel={t("Disenchant")}
      danger
      busy={running}
      confirmDisabled={!understood || total === 0}
      onCancel={() => {
        if (running) return;
        setUnderstood(false);
        onClose();
      }}
      onConfirm={() => void run()}
    >
      <div className="text-left">
        <p>{t("{items} items ({shards} shards) will be turned into essence:", { items: total, shards })}</p>
        <ul className="mt-2 space-y-0.5">
          {gains.map(([loot, value]) => (
            <li key={loot} className="text-teal-soft">
              + {formatNumber(value)} {knownName(loot) ?? loot}
            </li>
          ))}
        </ul>
        <label className="mt-4 flex items-center gap-2 text-gold-1">
          <input type="checkbox" checked={understood} disabled={running} onChange={(e) => setUnderstood(e.target.checked)} />
          {t("I understand this can't be undone.")}
        </label>
        {progress && (
          <div className="mt-3">
            <div className="h-1 bg-hex-line">
              <div className="h-full bg-loss transition-all" style={{ width: `${((progress.done + progress.failed) / Math.max(1, total)) * 100}%` }} />
            </div>
            <div className="mt-1 text-[12px]">{t("{done} of {total} disenchanted", { done: progress.done, total })}</div>
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

function Loot() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { data: rawData, error, loading, refetch } = useLcuQuery<LootItem[]>("/lol-loot/v1/player-loot", { refetchOn: ["/lol-loot/v1/player-loot"] });
  // Owned champions, kept live: buying a champion (here or in the client) changes them.
  const ownedQ = useLcuQuery<{ id: number; ownership?: { owned?: boolean } }[]>("/lol-champions/v1/owned-champions-minimal", {
    refetchOn: ["/lol-champions/v1/owned-champions-minimal", "/lol-champions/v1/inventories/", "/lol-inventory/v1/"],
  });
  const ownedChamps = useMemo(() => new Set((ownedQ.data ?? []).filter((c) => c.ownership?.owned).map((c) => c.id)), [ownedQ.data]);
  // The loot plugin works out "champion not owned" when it loads the loot and
  // keeps it after the champion is bought, so the shard stays locked. Such a
  // shard is shown without the red badge, and the plugin is made to reload.
  const staleIds = useMemo(
    () => (rawData ?? []).filter((i) => i.redeemableStatus === "CHAMPION_NOT_OWNED" && ownedChamps.has(i.parentStoreItemId ?? 0)).map((i) => i.lootId),
    [rawData, ownedChamps],
  );
  const data = useMemo(() => {
    if (!rawData || staleIds.length === 0) return rawData;
    const stale = new Set(staleIds);
    return rawData.map((i) => (stale.has(i.lootId) ? { ...i, redeemableStatus: "UNKNOWN" } : i));
  }, [rawData, staleIds]);
  const staleKey = staleIds.join(",");
  const refreshedFor = useRef("");
  useEffect(() => {
    // Once per set of stale shards, so a plugin that still disagrees doesn't loop.
    if (!staleKey || refreshedFor.current === staleKey) return;
    refreshedFor.current = staleKey;
    void forceLootRefresh().then(() => refetch());
  }, [staleKey, refetch]);
  const skinNames = useSkinNames();
  const champions = useChampions();
  const lang = useLang();
  const [textReady, setTextReady] = useState(0);
  useEffect(() => {
    let alive = true;
    void loadLootText(lang).then((j) => {
      if (!alive) return;
      lootText = j;
      setTextReady((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [lang]);
  localName = (i) => {
    const id = i.storeItemId ?? 0;
    const type = i.type ?? "";
    if (!id) return undefined;
    if (type.startsWith("SKIN")) return skinNames?.get(id);
    if (type.startsWith("CHAMPION")) return champions?.get(id)?.name;
    return undefined;
  };
  const barFade = useTransition(DURATION.micro);
  const crafterFade = useTransition(DURATION.size);
  const [category, setCategory] = useSessionState<Category>("loot.category", "all");
  const [query, setQuery] = useSessionState("loot.query", "");
  const [sort, setSort] = useSessionState<LootSort>("loot.sort", "alpha");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [hover, setHover] = useState<{ id: string; rect: DOMRect } | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [bulkOpen, setBulkOpen] = useState(false);
  // Pick mode: "disenchant" picks any number of shards; "reroll" three of one kind (the client's reroll crafter).
  const [mode, setMode] = useState<"disenchant" | "reroll" | null>(null);
  const picking = mode !== null;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkItems, setBulkItems] = useState<LootItem[]>([]);
  const [rerollOpen, setRerollOpen] = useState(false);
  const [rerollBusy, setRerollBusy] = useState(false);
  // What the last chest, bundle, forge or reroll gave. Shown by the page, so it stays when the item leaves the list.
  const [gains, setGains] = useState<Gain[] | null>(null);
  async function showGains(res: CraftResult | null, before: LootItem[]) {
    const after = await lcu.get<LootItem[]>("/lol-loot/v1/player-loot").catch(() => null);
    setGains(gainsOf(res, before, after));
  }

  const inventory = useMemo(() => new Map((data ?? []).map((i) => [i.lootId, i])), [data]);
  const owned = useMemo(() => {
    void textReady;
    return (data ?? []).filter((i) => i.type !== "CURRENCY" && i.count > 0 && !isHiddenLoot(i));
  }, [data, textReady]);
  const counts = useMemo(() => {
    const c = new Map<Category, number>([["all", owned.length]]);
    for (const i of owned) c.set(categoryOf(i), (c.get(categoryOf(i)) ?? 0) + 1);
    return c;
  }, [owned]);
  const items = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    return owned
      .filter((i) => i.lootId !== "MATERIAL_key" && i.lootId !== "MATERIAL_key_fragment")
      .filter((i) => category === "all" || categoryOf(i) === category)
      .filter((i) => !q || nameOf(i).toLocaleLowerCase("tr").includes(q))
      .sort((a, b) => {
        const byName = nameOf(a).localeCompare(nameOf(b), "tr");
        switch (sort) {
          case "value":
            return b.value - a.value || byName;
          case "rarity":
            return (RARITY_ORDER.indexOf(a.rarity) + 1 || 99) - (RARITY_ORDER.indexOf(b.rarity) + 1 || 99) || byName;
          case "champion": {
            // Skins and champion shards grouped by their champion.
            const champ = (i: LootItem) => champions?.get(i.parentStoreItemId && i.parentStoreItemId > 0 ? i.parentStoreItemId : (i.type.startsWith("CHAMPION") ? (i.storeItemId ?? 0) : 0))?.name ?? "~";
            return champ(a).localeCompare(champ(b), "tr") || byName;
          }
          case "redeemable":
            return Number(isRedeemable(b)) - Number(isRedeemable(a)) || byName;
          case "count":
            return b.count - a.count || byName;
          default:
            return byName;
        }
      });
    // Names change once the app-language game data arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owned, category, query, sort, skinNames, champions]);
  // Shards that can be disenchanted in the current view (not chests, keys or materials).
  const canDisenchant = (i: LootItem) => !!i.disenchantRecipeName && i.disenchantValue > 0 && categoryOf(i) !== "chests";
  const disenchantable = items.filter(canDisenchant);
  // In the order they were picked (the reroll crafter fills its slots left to right).
  const ownedById = new Map(owned.map((i) => [i.lootId, i]));
  const pickedItems = [...picked].map((id) => ownedById.get(id)).filter((i): i is LootItem => !!i);
  const allPicked = disenchantable.length > 0 && disenchantable.every((i) => picked.has(i.lootId));
  const togglePick = (i: LootItem) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(i.lootId)) n.delete(i.lootId);
      else n.add(i.lootId);
      return n;
    });
  // The grid's sections, as shown.
  const groups = useMemo(
    () =>
      (category === "all"
        ? CATEGORIES.filter((c) => c.id !== "all").map((c) => ({ c, list: items.filter((i) => categoryOf(i) === c.id) }))
        : [{ c: CATEGORIES.find((c) => c.id === category)!, list: items }]
      ).filter((g) => g.list.length > 0 || (category === "all" && !query.trim() && g.c.id !== "other")),
    // As in the client, "All" keeps the title of a kind you have none of.
    [category, items, query],
  );
  // Disenchant picking: Shift + click picks (or clears) every shard between two, in the order shown.
  const multi = useRangeSelect<string>(
    mode === "disenchant" ? groups.flatMap((g) => g.list).filter(canDisenchant).map((i) => i.lootId) : [],
    (id) => picked.has(id),
    (ids, on) =>
      setPicked((s) => {
        const n = new Set(s);
        for (const id of ids) if (on) n.add(id); else n.delete(id);
        return n;
      }),
  );
  // Reroll: exactly three shards of one kind (skins or champions), like the client.
  const rerollKind = pickedItems.length === 3 && new Set(pickedItems.map(categoryOf)).size === 1 ? categoryOf(pickedItems[0]!) : null;
  const canReroll = rerollKind === "skins" || rerollKind === "champions";
  async function reroll() {
    setRerollBusy(true);
    try {
      const recipes = await lcu.get<LootRecipe[]>(`/lol-loot/v1/recipes/initial-item/${encodeURIComponent(pickedItems[0]!.lootId)}`);
      const recipe = recipes.find((r) => r.type === "REROLL" && r.slots.length === 3);
      if (!recipe) throw new Error(t("These shards can't be rerolled together."));
      const before = data ?? [];
      const res = await lcu.post<CraftResult>(`/lol-loot/v1/recipes/${encodeURIComponent(recipe.recipeName)}/craft?repeat=1`, pickedItems.map((i) => i.lootId));
      notify.success(t("Reroll complete"));
      await showGains(res ?? null, before);
      stopPicking();
      void refetch();
    } catch (e) {
      notify.error(t("Reroll failed"), errorMessage(e));
    } finally {
      setRerollBusy(false);
      setRerollOpen(false);
    }
  }
  const stopPicking = () => {
    setMode(null);
    setPicked(new Set());
  };
  // Reroll takes three shards of the same kind (champions or skins), like the client.
  const rerollable = (i: LootItem) => {
    const kind = categoryOf(i);
    if (kind !== "champions" && kind !== "skins") return false;
    if (picked.has(i.lootId)) return true;
    if (pickedItems.length >= 3) return false;
    return pickedItems.length === 0 || categoryOf(pickedItems[0]!) === kind;
  };
  const selected = selectedId ? inventory.get(selectedId) : undefined;

  if (error) return <InlineError message={error} />;
  if (!data)
    return (
      <div className="flex h-60 items-center justify-center">
        {loading && <Spinner size={26} />}
      </div>
    );

  // As in the client: Hextech chests only (capsules and mystery items are separate tiles).
  const chestCount = inventory.get("CHEST_generic")?.count ?? 0;
  const keyCount = inventory.get("MATERIAL_key")?.count ?? 0;
  const fragmentCount = inventory.get("MATERIAL_key_fragment")?.count ?? 0;
  const goLootStore = () => {
    useNav.getState().go("store");
    useNav.getState().setView("storeTab", "LOOT", false);
  };

  return (
    // Full bleed under the sub-tabs, measured on the client at 1280×720: the category rail
    // (62px), then the 321px list with search and sort, the bottom bar under it.
    <div className="relative -mx-6 -my-5 flex h-[calc(100vh-118px)] min-h-[560px]">
      <div className="flex w-[383px] shrink-0 flex-col pt-[8px]">
        <div className="flex min-h-0 flex-1">
          {/* Category rail, in the client's order. */}
          <nav className="flex w-[62px] shrink-0 flex-col items-center">
            {CATEGORIES.map((c, idx) => {
              const Icon = CATEGORY_ICON[c.id];
              const empty = c.id !== "all" && !counts.get(c.id);
              return (
                <div key={c.id} className="contents">
                  {idx === CATEGORIES.length - 1 && <span className="my-[6px] h-px w-[22px] bg-grey-3" />}
                  <button
                    className={`relative flex h-[41px] w-full shrink-0 items-center justify-center transition-colors duration-150 ${category === c.id ? "text-gold-1" : empty ? "text-grey-3" : "text-grey-1 hover:text-gold-1"}`}
                    title={`${t(c.label)} (${counts.get(c.id) ?? 0})`}
                    disabled={empty}
                    onClick={() => setCategory(c.id)}
                  >
                    {category === c.id && (
                      <motion.span layoutId={`loot-category-rail-${rail}`} className="absolute inset-y-[6px] left-[3px] w-[3px] bg-gold-3" transition={{ duration: DURATION.size, ease: EASE }} />
                    )}
                    {CATEGORY_ART[c.id] ? (
                      <span
                        aria-hidden
                        className="h-[20px] w-[20px] bg-current"
                        style={{ mask: `url(${LOOT_ASSETS}/category_icons/${CATEGORY_ART[c.id]}) center / contain no-repeat`, WebkitMask: `url(${LOOT_ASSETS}/category_icons/${CATEGORY_ART[c.id]}) center / contain no-repeat` }}
                      />
                    ) : (
                      <Icon size={20} strokeWidth={1.8} />
                    )}
                  </button>
                </div>
              );
            })}
          </nav>

          <div className="flex w-[321px] shrink-0 flex-col">
            {/* Search and sort. */}
            <div className="flex gap-[4px]">
              <label className="flex h-[32px] w-[200px] items-center gap-[6px] border border-[#785a28] bg-[#010a13] px-[8px] transition-colors focus-within:border-gold-3">
                <Search size={13} className="shrink-0 text-gold-1" />
                <input
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-gold-1 outline-none placeholder:text-grey-2"
                  placeholder={t("Search")}
                  spellCheck={false}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label={t("Clear")} className="text-grey-2 hover:text-gold-1">
                    <X size={12} />
                  </button>
                )}
              </label>
              <Select
                size="sm"
                className="w-[117px] shrink-0"
                buttonClassName="!h-[32px]"
                value={sort}
                onChange={(v) => setSort(v as LootSort)}
                options={SORTS.map((s) => ({ value: s.id, label: t(s.label) }))}
                aria-label={t("Sort")}
              />
            </div>

            {/* Grouped grid. */}
            <div className="-mr-[14px] mt-[14px] min-h-0 flex-1 overflow-y-auto pr-[10px]" onScroll={() => selectedId && setSelectedId(null)}>
              <FadeSwitch id={category}>
              {items.length === 0 ? (
                <EmptyState icon={<Gem size={26} />} title={t("No loot here")} detail={t("Earn chests, shards and keys by playing; they show up here.")} />
              ) : (
                groups.map(({ c, list }) => (
                    <section key={c.id} className={`mr-[1px] ${list.length ? "mb-[19px]" : "mb-[16px]"}`}>
                      <div className={`${list.length ? "mb-[16px]" : ""} border-b border-[#785a28] pb-[5px] font-display text-[13px] font-bold leading-[18px] tracking-[0.05em] text-grey-1`}>{t(c.label)}</div>
                      <div className="ml-[2px] grid grid-cols-[repeat(4,69px)] gap-x-[14px] gap-y-[16px]">
                        {list.map((i) => {
                          const pickable = mode === "reroll" ? rerollable(i) : picking && canDisenchant(i);
                          const isPicked = picked.has(i.lootId);
                          const selectedTile = picking ? isPicked : i.lootId === selectedId;
                          const value = i.disenchantValue > 0 ? ` · ${essenceValue(i.disenchantValue, i.disenchantLootName)}` : "";
                          const note = i.itemStatus === "OWNED" ? ` · ${t("Owned")}` : i.redeemableStatus === "CHAMPION_NOT_OWNED" ? ` · ${t("Champion not owned")}` : "";
                          return (
                            <button
                              key={i.lootId}
                              aria-label={`${nameOf(i)}${value}${note}`}
                              className={`group/tile relative isolate h-[69px] w-[69px] bg-hex-black transition-[box-shadow,opacity] duration-150 ${selectedTile ? "shadow-[0_0_14px_rgba(240,230,210,0.45)]" : ""} ${picking && !pickable ? "opacity-35" : ""}`}
                              onMouseDown={noShiftTextSelect}
                              onMouseEnter={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                clearTimeout(hoverTimer.current);
                                hoverTimer.current = setTimeout(() => setHover({ id: i.lootId, rect }), 350);
                              }}
                              onMouseLeave={() => {
                                clearTimeout(hoverTimer.current);
                                setHover(null);
                              }}
                              onClick={(e) => {
                                clearTimeout(hoverTimer.current);
                                setHover(null);
                                if (mode === "disenchant") return pickable && multi.click(e, i.lootId);
                                if (picking) return pickable && togglePick(i);
                                if (i.lootId === selectedId) return setSelectedId(null);
                                setAnchor(e.currentTarget.getBoundingClientRect());
                                setSelectedId(i.lootId);
                              }}
                            >
                              <LootTileArt item={i} name={nameOf(i)} lit={selectedTile} />
                              {mode === "reroll" && isPicked ? (
                                // The client's mark for a shard put in the crafter: its count, then (-1).
                                <span className="absolute bottom-[3px] right-[5px] font-display text-[13px] font-medium leading-[16px] tracking-[0.075em] text-[#cdbe91] [text-shadow:0_0_3px_#000,0_0_3px_#000]">
                                  {i.count} (<span className="text-[#e84057]">-1</span>)
                                </span>
                              ) : (
                                i.count > 1 && <span className="absolute bottom-[3px] right-[5px] font-display text-[13px] font-medium leading-[16px] tracking-[0.075em] text-[#cdbe91] [text-shadow:0_0_3px_#000,0_0_3px_#000]">{i.count}</span>
                              )}
                              {picking && pickable && mode !== "reroll" && (
                                <span className={`absolute left-[3px] top-[3px] flex h-[16px] w-[16px] items-center justify-center border ${isPicked ? "border-gold-2 bg-gold-3 text-hex-black" : "border-grey-1 bg-hex-black/70"}`}>
                                  {isPicked && <Check size={11} strokeWidth={3} />}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))
              )}
              </FadeSwitch>
            </div>
          </div>
        </div>

        {/* Bottom bar as in the client: "+ chest", then orange essence, keys and chests on one
            line. Select and Disenchant all are Hexcore's own, at the end of the line. */}
        <div className="ml-[62px] flex h-[80px] w-[321px] shrink-0 items-center border-t border-[#785a28]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode === "disenchant" ? "disenchant" : "idle"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={barFade}
              className="flex w-full items-center gap-[6px] [&>button]:h-[35px]"
            >
              {mode === "disenchant" ? (
                <>
                  {/* Select all, or (when everything is already picked) clear the selection. */}
                  <button className="lol-btn-ghost lol-btn-sm flex-1 justify-center !px-2" onClick={() => setPicked(allPicked ? new Set() : new Set(disenchantable.map((i) => i.lootId)))}>
                    <CheckSquare size={12} /> {allPicked ? t("Deselect all") : t("Select all")}
                  </button>
                  <button
                    className="lol-btn-danger lol-btn-sm flex-1 justify-center !px-2"
                    disabled={pickedItems.length === 0}
                    onClick={() => {
                      setBulkItems(pickedItems);
                      setBulkOpen(true);
                    }}
                  >
                    <Sparkles size={12} /> {t("Disenchant ({n})", { n: pickedItems.length })}
                  </button>
                  <button className="lol-btn-ghost lol-btn-sm justify-center !px-3" onClick={stopPicking}>
                    {t("Cancel")}
                  </button>
                </>
              ) : (
                <>
                  {/* "+ chest", like the client's button: the loot section of the Store. */}
                  <button
                    className="flex w-[68px] shrink-0 items-center justify-center gap-[2px] border border-gold-4 bg-hex-black/60 text-gold-1 transition-colors hover:border-gold-2"
                    onClick={goLootStore}
                    title={t("Get chests and keys in the Store")}
                    aria-label={t("Get chests and keys in the Store")}
                  >
                    <Plus size={15} strokeWidth={2.5} />
                    <span aria-hidden className="h-[20px] w-[20px] bg-current" style={{ mask: `url(${CHEST_ICON}) center / contain no-repeat`, WebkitMask: `url(${CHEST_ICON}) center / contain no-repeat` }} />
                  </button>
                  <BarCount item={inventory.get("CURRENCY_cosmetic")} />
                  <BarCount item={inventory.get("MATERIAL_key")} count={keyCount} label={t("Keys")} mask={`${LOOT_ASSETS}/tray_icons/material_key.png`} />
                  {fragmentCount > 0 && <BarCount item={inventory.get("MATERIAL_key_fragment")} />}
                  <BarCount item={inventory.get("CHEST_generic")} count={chestCount} label={t("Chests")} mask={CHEST_ICON} />
                  <span className="ml-auto flex gap-[4px]">
                    <button
                      className="flex h-[32px] w-[32px] items-center justify-center border border-hex-line text-grey-1 transition-colors hover:border-gold-4 hover:text-gold-1 disabled:opacity-40"
                      disabled={disenchantable.length === 0}
                      onClick={() => setMode("disenchant")}
                      title={t("Choose which shards to disenchant")}
                      aria-label={t("Select")}
                    >
                      <CheckSquare size={15} />
                    </button>
                    <button
                      className="flex h-[32px] w-[32px] items-center justify-center border border-[#8b2c2c] text-[#e06c6c] transition-colors hover:border-[#c94444] hover:text-[#ff8a8a] disabled:opacity-40"
                      disabled={disenchantable.length === 0}
                      onClick={() => {
                        setBulkItems(disenchantable);
                        setBulkOpen(true);
                      }}
                      title={`${t("Disenchant every shard shown here")} (${disenchantable.length})`}
                      aria-label={t("Disenchant all ({n})", { n: disenchantable.length })}
                    >
                      <Sparkles size={15} />
                    </button>
                  </span>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-center">
        <AnimatePresence>
          {mode === "reroll" && (
            <motion.div key="reroll" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={crafterFade}>
              <RerollCrafter
                slots={pickedItems.map((i) => ({ id: i.lootId, name: nameOf(i), tile: lcuAssetUrl(i.tilePath) }))}
                ready={canReroll}
                busy={rerollBusy}
                onRemove={(id) => {
                  const i = inventory.get(id);
                  if (i) togglePick(i);
                }}
                onClose={stopPicking}
                onCraft={() => setRerollOpen(true)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {hover && !selected && inventory.get(hover.id) && <LootHoverCard item={inventory.get(hover.id)!} anchor={hover.rect} />}
      {selected && anchor && (
        <LootMenu
          key={selected.lootId}
          item={selected}
          anchor={anchor}
          inventory={inventory}
          onClose={() => setSelectedId(null)}
          onCrafted={(res, before, show) => {
            if (show) void showGains(res, before).finally(() => void refetch());
            else void refetch();
          }}
          championName={champions?.get(selected.parentStoreItemId ?? 0)?.name}
          championOwned={ownedChamps.has(selected.parentStoreItemId ?? 0)}
          onReroll={(i) => {
            // As in the client: Reroll opens the crafter with this shard in the first slot.
            setSelectedId(null);
            setMode("reroll");
            setPicked(new Set([i.lootId]));
          }}
        />
      )}
      <ConfirmDialog
        open={rerollOpen}
        title={t("Reroll these 3 shards?")}
        confirmLabel={t("Reroll")}
        busy={rerollBusy}
        onCancel={() => setRerollOpen(false)}
        onConfirm={() => void reroll()}
      >
        <ul className="space-y-0.5 text-left">
          {pickedItems.map((i) => (
            <li key={i.lootId}>• {nameOf(i)}</li>
          ))}
        </ul>
        <div className="mt-3">{t("You get one random permanent item of the same kind.")}</div>
        <div className="mt-2 text-loss">{t("This can't be undone.")}</div>
      </ConfirmDialog>
      <CraftResultDialog gains={gains} onClose={() => setGains(null)} />
      <BulkDisenchantDialog
        items={bulkItems}
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        onDone={() => {
          stopPicking();
          void refetch();
        }}
      />
    </div>
  );
}

export default function LootPage() {
  return (
    <>
      <RequiresClient fallbackHeader={<PageHeader title={t("Crafting")} subtitle={t("Your Hextech loot and essences. Click an item to see what it can be crafted into.")} />}>
        <Loot />
      </RequiresClient>
    </>
  );
}

/** Loot › Mythic Shop: its own sub-tab, as in the client. */
function MythicShopView() {
  const { data, refetch } = useLcuQuery<LootItem[]>("/lol-loot/v1/player-loot", { refetchOn: ["/lol-loot/v1/player-loot"] });
  const mythic = data?.find((i) => i.lootId === "CURRENCY_mythic");
  return (
    <div className="h-[calc(100vh-158px)] min-h-[520px]">
      <MythicShop balance={mythic?.count ?? 0} mythicIcon={ESSENCE_ICON.mythic} onBought={() => void refetch()} />
    </div>
  );
}

export function MythicShopPage() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("Mythic Shop")} subtitle={t("Spend Mythic Essence on the client's rotating items.")} />}>
      <MythicShopView />
    </RequiresClient>
  );
}
