// Store: the client's catalog by category, this week's sales and the Mythic
// Shop, with search, filters and a cart that buys several items in one go
// (lib/store.ts), without opening the client's heavy store window.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Check, ChevronLeft, Clock, Eye, Search, ShoppingCart } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { openChampion, openSkin } from "@/lib/links";
import { RequiresClient } from "@/components/RequiresClient";
import { ConfirmDialog, GameImage, InlineError, PageHeader, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { usePageActive } from "@/components/PageActive";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isMultiClick, noShiftTextSelect, useRangeSelect } from "@/hooks/useRangeSelect";
import { BOOST_ICON, championIconUrl, lcuAssetUrl, profileIconUrl, RUNE_PAGE_ICON, skinSplashUrl } from "@/lib/assets";
import { errorMessage, formatNumber } from "@/lib/format";
import { useGameData, useSkinNames } from "@/lib/gameData";
import { useSessionState } from "@/stores/sessionState";
import {
  buyAll,
  CATALOG_TYPE,
  lineQuantity,
  toStoreItems,
  pickCatalog,
  pickLoot,
  pickSales,
  type CatalogItem,
  type Currency,
  type Sale,
  LOOT_CATALOG_PATH,
  EMPORIUM_CATALOG_PATH,
  toEmporiumItems,
  toFeaturedItems,
  type FeaturedPage,
  type EmporiumCatalogItem,
  type EmporiumGroup,
  toLootItems,
  type LootCatalogItem,
  toBundleItems,
  toExtraItems,
  type BundleTab,
  type StoreCategory,
  type StoreItem,
} from "@/lib/store";
import type { CurrentSummoner } from "@/lib/types";
import { useNav, useNavState, usePageView } from "@/stores/navigation";
import { cartTotals, useStoreCart, type CartEntry } from "@/stores/storeCart";
import { CURRENCY_ICON } from "@/shell/StoreSubNav";
import { storeTabOf, type StoreTab } from "./storeTabs";
import { PurchaseDialog, UnlockedDialog, type TileArt } from "./PurchaseDialog";
import { useNotifications } from "@/stores/notifications";
import { useChampSelectShown } from "@/features/champselect/ChampSelectOverlay";
import { readWallet, untilQuick } from "@/lib/purchasePace";
import { keepQuiet } from "@/lib/quietTime";
import { EssenceHelper } from "./EssencePage";
import { localeTag, t, tk } from "@/i18n";
import { DURATION, FadeSwitch, useTransition } from "@/components/motion";
import { fold } from "@/lib/searchText";
import { english } from "@/components/EnglishWords";


/** The categories on a tab's left (the client's diamond list); empty for tabs without one. */
type CategoryId = StoreCategory | "B_CHAMPION" | "B_SKIN" | "B_ACCESSORY" | "E_ALL" | "E_ADDON" | "E_LOOT" | "E_SKIN" | "E_CHROMA" | "E_HELPER";
const TAB_CATEGORIES: Record<StoreTab, { id: CategoryId; label: string }[]> = {
  FEATURED: [],
  CHAMPIONS: [
    { id: "CHAMPION", label: tk("Champions") },
    { id: "STATSTONE", label: tk("Eternals") },
    { id: "B_CHAMPION", label: tk("Bundles") },
  ],
  SKINS: [
    { id: "CHAMPION_SKIN", label: tk("Skins") },
    { id: "RECOLOR", label: tk("Chromas") },
    { id: "B_SKIN", label: tk("Bundles") },
  ],
  LOOT: [{ id: "LOOT", label: tk("Loot") }],
  ACCESSORIES: [
    { id: "EMOTE", label: tk("Emotes") },
    { id: "CLASH", label: tk("Clash tickets") },
    { id: "WARD_SKIN", label: tk("Ward skins") },
    { id: "SUMMONER_ICON", label: tk("Summoner icons") },
    { id: "BOOST", label: tk("Boosts") },
    { id: "RUNE_PAGE", label: tk("Rune pages") },
    { id: "B_ACCESSORY", label: tk("Bundles") },
  ],
  // The client's lists, plus Hexcore's Blue Essence Helper (what to spend it on, what is coming).
  EMPORIUM: [
    { id: "E_ALL", label: tk("All") },
    { id: "E_ADDON", label: tk("Accessories") },
    { id: "E_LOOT", label: tk("Loot") },
    { id: "E_SKIN", label: tk("Skins") },
    { id: "E_CHROMA", label: tk("Chromas") },
    { id: "E_HELPER", label: tk("Blue Essence Helper") },
  ],
};
const EMPORIUM_GROUP: Partial<Record<CategoryId, EmporiumGroup>> = { E_ADDON: "addon", E_LOOT: "loot", E_SKIN: "skin", E_CHROMA: "chroma" };
const BUNDLE_TAB: Partial<Record<CategoryId, BundleTab>> = { B_CHAMPION: "champion", B_SKIN: "skin", B_ACCESSORY: "accessory" };
const CATALOG_CATEGORIES: StoreCategory[] = ["CHAMPION", "STATSTONE", "CHAMPION_SKIN", "RECOLOR", "EMOTE", "WARD_SKIN", "SUMMONER_ICON"];

/** The tick boxes under the sort, per list, as in the client. */
type Filter = "assassin" | "fighter" | "mage" | "marksman" | "support" | "tank" | "ownedChampion" | "ownedSkin" | "limited" | "legendary" | "ultimate" | "sale" | "be" | "afford";
const FILTER_LABEL: Record<Filter, string> = {
  assassin: tk("Assassin"),
  fighter: tk("Fighter"),
  mage: tk("Mage"),
  marksman: tk("Marksman"),
  support: tk("Support"),
  tank: tk("Tank"),
  ownedChampion: tk("Owned champion"),
  ownedSkin: tk("Owned skin"),
  limited: tk("Limited time"),
  legendary: tk("Legendary"),
  ultimate: tk("Ultimate"),
  sale: tk("On sale"),
  be: tk("Buyable with Blue Essence"),
  afford: tk("Within my balance"),
};
const ROLES: Filter[] = ["assassin", "fighter", "mage", "marksman", "support", "tank"];
const FILTERS: Partial<Record<CategoryId, Filter[]>> = {
  CHAMPION: [...ROLES, "sale", "be", "afford"],
  STATSTONE: [...ROLES, "sale", "afford"],
  B_CHAMPION: ["limited", "sale", "afford"],
  CHAMPION_SKIN: ["ownedChampion", "limited", "legendary", "ultimate", "sale", "be", "afford"],
  RECOLOR: ["ownedChampion", "ownedSkin", "sale", "be", "afford"],
  B_SKIN: ["limited", "sale", "afford"],
  LOOT: ["be", "afford"],
  CLASH: ["afford"],
  BOOST: ["afford"],
  RUNE_PAGE: ["afford"],
  EMOTE: ["sale", "be", "afford"],
  WARD_SKIN: ["sale", "be", "afford"],
  SUMMONER_ICON: ["sale", "be", "afford"],
  B_ACCESSORY: ["limited", "sale", "afford"],
  E_ALL: ["ownedChampion", "ownedSkin", "afford"],
  E_ADDON: ["afford"],
  E_LOOT: ["afford"],
  E_SKIN: ["ownedChampion", "ownedSkin", "afford"],
  E_CHROMA: ["ownedChampion", "ownedSkin", "afford"],
};
const NO_FILTERS: Filter[] = [];

/** The client's sort list: each order both ways. */
type Sort = "new" | "old" | "rpHigh" | "rpLow" | "beHigh" | "beLow" | "az" | "za" | "longest" | "shortest";
const SORTS: { value: Sort; label: string }[] = [
  { value: "new", label: tk("Release date ↓") },
  { value: "old", label: tk("Release date ↑") },
  { value: "rpHigh", label: tk("Price (RP) ↓") },
  { value: "rpLow", label: tk("Price (RP) ↑") },
  { value: "beHigh", label: tk("Price (Blue Essence) ↓") },
  { value: "beLow", label: tk("Price (Blue Essence) ↑") },
  { value: "az", label: tk("Alphabetical ↓") },
  { value: "za", label: tk("Alphabetical ↑") },
];
/** XP boosts are sorted by how long they last, as in the client. */
const BOOST_SORTS: { value: Sort; label: string }[] = [
  { value: "longest", label: tk("Duration ↓") },
  { value: "shortest", label: tk("Duration ↑") },
];
const PAGE = 48;
/** The client opens the Emporium on its most expensive items. */
const DEFAULT_SORT: Partial<Record<StoreTab, Sort>> = { EMPORIUM: "beHigh" };

const currencyName = (c: Currency) => (c === "IP" ? t("Blue Essence") : c === "ME" ? t("Mythic Essence") : "RP");

/**
 * Sale discount in percent, from the regular and sale price (the sales list's
 * own "discount" field was 0 for every item on patch 16.23).
 */
function discount(item: StoreItem): number {
  for (const c of ["RP", "IP"] as const) {
    const was = item.regular?.[c];
    const now = item.prices[c];
    if (was && now && now < was) return Math.round((1 - now / was) * 100);
  }
  return 0;
}

/** "6 hours" / "3 days" / "5 weeks" until a date, like the client's tiles; nothing once it is past. */
function timeLeft(iso: string | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  if (!(ms > 0)) return null;
  const h = Math.ceil(ms / 3_600_000);
  const d = Math.floor(h / 24);
  return h < 48 ? t("{n} hours##left", { n: h }) : d < 14 ? t("{n} days##left", { n: d }) : t("{n} weeks##left", { n: Math.floor(d / 7) });
}

function TilePrice({ item, currency }: { item: StoreItem; currency: Currency }) {
  const now = item.prices[currency];
  if (!now) return null;
  const was = item.regular?.[currency];
  return (
    <span className="flex items-center gap-[4px] whitespace-nowrap">
      <img src={CURRENCY_ICON[currency]} alt="" className="h-[12px] w-[12px]" draggable={false} />
      {formatNumber(now)}
      {was && was !== now && <span className="text-[11px] font-normal italic text-grey-2 line-through">{formatNumber(was)}</span>}
    </span>
  );
}

/** A store tile like the client's: the picture fills it, name and price at the bottom, sale and time left on top. */
function StoreTile({
  item,
  name,
  index,
  art,
  onOpen,
  onPreview,
  onMulti,
}: {
  item: StoreItem;
  name: string;
  index: number;
  art: TileArt;
  onOpen: () => void;
  onPreview: (() => void) | null;
  /** Ctrl/Shift + click: add to or take out of the cart instead of opening the item. */
  onMulti: (e: MouseEvent | KeyboardEvent, viaCartButton?: boolean) => void;
}) {
  const line = useStoreCart((s) => s.lines.get(item.key));
  const busy = useStoreCart((s) => !!s.buying);
  const inCart = !!line;
  const count = line ? lineQuantity(line) : 0;
  const img = art.src;
  const cover = art.cover;
  const preview = onPreview;
  const off = item.regular ? discount(item) : 0;
  const left = timeLeft(item.saleEnds);
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.24, delay: Math.min(index % PAGE, 16) * 0.018, ease: [0.22, 1, 0.36, 1] }}
      // Opens the purchase window, as in the client; owned items only show their art.
      aria-disabled={item.owned}
      onMouseDown={noShiftTextSelect}
      onClick={(e) => {
        if (item.owned) return onPreview?.();
        if (busy) return;
        if (isMultiClick(e)) return onMulti(e);
        onOpen();
      }}
      className={`group relative block aspect-square w-full overflow-hidden border bg-hex-black text-left transition-[border-color,box-shadow] duration-200 ${
        inCart ? "border-gold-1 shadow-[inset_0_0_0_1px_rgb(var(--gold-1))]" : "border-grey-3 hover:border-gold-4"
      } ${item.owned ? "cursor-default" : ""}`}
    >
      {/* Zoomed by a box with a colour of its own (see "Hover zooms" in index.css). */}
      <span className="absolute inset-0 bg-hex-black transition-transform duration-500 ease-out group-hover:scale-[1.04]">
        {!cover && <span aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgb(var(--teal-2)/0.14),transparent_62%)]" />}
        <GameImage
          src={img}
          alt={name}
          className={`absolute inset-0 h-full w-full ${cover ? "object-cover" : art.large ? "object-contain p-[5%] pb-[15%]" : "object-contain p-[14%] pb-[26%]"} ${item.owned ? "opacity-45 saturate-[0.5]" : ""}`}
        />
      </span>
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-hex-black via-hex-black/75 to-transparent" />
      {off > 0 && (
        <span className="absolute left-[7px] top-[7px] rounded-full bg-[#c8262f] px-[7px] py-[1px] text-[11px] font-bold text-white">{t("-{n}%", { n: off })}</span>
      )}
      <span className="absolute right-[7px] top-[7px] flex items-center gap-[5px]">
        {left && !inCart && (
          <span className="flex items-center gap-[4px] rounded-full bg-hex-black/85 px-[7px] py-[1px] text-[11px] font-bold text-gold-1">
            <Clock size={11} /> {left}
          </span>
        )}
        {inCart && (
          <motion.span
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex h-[20px] min-w-[20px] items-center justify-center rounded-full bg-gold-1 px-[5px] text-[11px] font-bold text-hex-black"
          >
            {count > 1 ? `×${count}` : <Check size={12} strokeWidth={3} />}
          </motion.span>
        )}
      </span>
      {!item.owned && !busy && (
        <span
          role="button"
          tabIndex={0}
          title={inCart ? t("Remove from cart") : t("Add to cart")}
          aria-label={inCart ? t("Remove from cart") : t("Add to cart")}
          onClick={(e) => {
            e.stopPropagation();
            onMulti(e, true);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            e.stopPropagation();
            onMulti(e, true);
          }}
          className={`absolute ${left || inCart ? "top-[32px]" : "top-[7px]"} ${preview ? "right-[36px]" : "right-[7px]"} flex h-[24px] w-[24px] items-center justify-center rounded-full border border-gold-4 bg-hex-black/85 text-gold-1 opacity-0 transition-opacity duration-200 hover:border-gold-2 focus-visible:opacity-100 group-hover:opacity-100`}
        >
          <ShoppingCart size={12} />
        </span>
      )}
      {preview && (
        <span
          role="button"
          tabIndex={0}
          title={t("Show the art")}
          aria-label={t("Show the art")}
          onClick={(e) => {
            e.stopPropagation();
            preview();
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            e.stopPropagation();
            preview();
          }}
          className={`absolute right-[7px] ${left || inCart ? "top-[32px]" : "top-[7px]"} flex h-[24px] w-[24px] items-center justify-center rounded-full border border-gold-4 bg-hex-black/85 text-gold-1 opacity-0 transition-opacity duration-200 hover:border-gold-2 focus-visible:opacity-100 group-hover:opacity-100`}
        >
          <Eye size={12} />
        </span>
      )}
      <span className="absolute inset-x-[8px] bottom-[8px] flex flex-col items-center gap-[2px] text-center">
        <span className="line-clamp-2 text-[13px] leading-[16px] text-gold-1 [text-shadow:0_1px_2px_#000]">{name}</span>
        {item.owned ? (
          <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-teal-soft">{t("Owned")}</span>
        ) : (
          <span className="flex flex-wrap items-center justify-center gap-x-[10px] text-[13px] font-bold text-gold-1">
            <TilePrice item={item} currency="RP" />
            <TilePrice item={item} currency="IP" />
            <TilePrice item={item} currency="ME" />
          </span>
        )}
      </span>
    </motion.button>
  );
}

interface SkinData {
  id: number;
  name: string;
  tilePath?: string;
  contentId?: string;
  chromas?: { id: number; name: string; chromaPath?: string; contentId?: string }[];
}

// The lists take the client seconds to put together (16 MB): the last ones show meanwhile.
const CATALOG = { disk: true, pick: pickCatalog };
const LOOT_LIST = { disk: true, pick: pickLoot };

function Store() {
  const walletQ = useLcuQuery<Record<string, number>>('/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence","lol_mythic_essence"]');
  const salesQ = useLcuQuery<Sale[]>("/lol-store/v1/catalog/sales", { disk: true, pick: pickSales });
  const lootQ = useLcuQuery<LootCatalogItem[]>(LOOT_CATALOG_PATH, LOOT_LIST);
  const emporiumQ = useLcuQuery<EmporiumCatalogItem[]>(EMPORIUM_CATALOG_PATH, LOOT_LIST);
  const featuredQ = useLcuQuery<FeaturedPage>("/lol-store/v1/featured", { disk: true });
  const champQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/CHAMPION", CATALOG);
  const skinQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/CHAMPION_SKIN", CATALOG);
  const iconQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/SUMMONER_ICON", CATALOG);
  const wardQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/WARD_SKIN", CATALOG);
  const emoteQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/EMOTE", CATALOG);
  const stoneQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/STATSTONE", CATALOG);
  const { data: skinData } = useGameData<Record<string, SkinData>>("skins.json");
  const champions = useChampions();
  const skinNames = useSkinNames();

  // The sub-tab lives in navigation history (the sub-tab row sets it), so Back returns to it.
  const tab = storeTabOf(usePageView("storeTab"));
  // A Featured banner that was opened (its items), kept in history so Back closes it.
  const [bannerId, setBannerId] = useNavState<number | null>("storeBanner", null);
  // Another page can open the Store with a search in it (Loot Manager → "Unlock champion").
  const [query, setQuery] = useState("");
  const asked = usePageView<string>("storeSearch");
  const [sortBy, setSortBy] = useSessionState<Partial<Record<StoreTab | "BOOST", Sort>>>("store.sort", {});
  const [showOwned, setShowOwned] = useSessionState("store.showOwned", false);
  const [categoryBy, setCategoryBy] = useSessionState<Partial<Record<StoreTab, CategoryId>>>("store.category", {});
  const [filtersBy, setFiltersBy] = useSessionState<Partial<Record<StoreTab, Filter[]>>>("store.filters", {});
  const [shown, setShown] = useState(PAGE);
  // The purchase window's item, and the "Item unlocked!" window's after a purchase.
  const [buying, setBuying] = useState<StoreItem | null>(null);
  const [unlocked, setUnlocked] = useState<StoreItem | null>(null);
  // The last ones stay drawn while their window closes.
  const lastBuy = useRef<StoreItem | null>(null);
  const lastUnlocked = useRef<StoreItem | null>(null);
  if (buying) lastBuy.current = buying;
  if (unlocked) lastUnlocked.current = unlocked;
  const shownBuy = buying ?? lastBuy.current;
  const shownUnlocked = unlocked ?? lastUnlocked.current;
  const cart = useStoreCart();
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  useEffect(() => {
    if (me?.puuid) useStoreCart.getState().ownedBy(me.puuid);
  }, [me?.puuid]);
  useEffect(() => setShown(PAGE), [tab]);
  // The page stays mounted while you are elsewhere, so the search is taken over whenever one is asked for.
  useEffect(() => {
    if (!asked) return;
    setQuery(asked);
    setCategoryBy((m) => ({ ...m, CHAMPIONS: "CHAMPION" }));
    setFiltersBy((m) => ({ ...m, CHAMPIONS: [] }));
    useNav.getState().setView("storeSearch", null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const categories = TAB_CATEGORIES[tab];
  const category = categoryBy[tab] ?? categories[0]?.id;
  const root = useRef<HTMLDivElement>(null);
  // Another list starts at its top, not where the last one was left; coming back to the page keeps its place.
  const place = `${tab}/${category ?? ""}/${bannerId ?? ""}`;
  const placeWas = useRef(place);
  useLayoutEffect(() => {
    if (placeWas.current === place) return;
    placeWas.current = place;
    for (let el = root.current?.parentElement; el; el = el.parentElement) if (el.scrollTop) el.scrollTop = 0;
  }, [place]);
  const picked = filtersBy[tab] ?? NO_FILTERS;
  const offered = (category && FILTERS[category]) || NO_FILTERS;
  // Only the boxes this list has count; the others stay ticked for the tab's other lists.
  const filters = useMemo(() => picked.filter((f) => offered.includes(f)), [picked, offered]);
  const sortKey = category === "BOOST" ? "BOOST" : tab;
  const sort = sortBy[sortKey] ?? (category === "BOOST" ? "longest" : DEFAULT_SORT[tab]) ?? "new";
  const setSort = (v: Sort) => setSortBy((m) => ({ ...m, [sortKey]: v }));

  const rowsBy: Record<string, CatalogItem[] | undefined> = {
    CHAMPION: champQ.data,
    CHAMPION_SKIN: skinQ.data,
    SUMMONER_ICON: iconQ.data,
    WARD_SKIN: wardQ.data,
    EMOTE: emoteQ.data,
    STATSTONE: stoneQ.data,
  };

  // Each chroma's skin.
  const chromaParent = useMemo(() => {
    const m = new Map<number, number>();
    for (const s of Object.values(skinData ?? {})) for (const c of s.chromas ?? []) m.set(c.id, s.id);
    return m;
  }, [skinData]);
  const ownedSkins = useMemo(() => new Set((skinQ.data ?? []).filter((s) => s.owned).map((s) => s.itemId)), [skinQ.data]);
  const ownedChampions = useMemo(() => new Set((champQ.data ?? []).filter((c) => c.owned).map((c) => c.itemId)), [champQ.data]);
  // The Featured page's items; ownership from the catalog lists where the page leaves it out.
  const featured = useMemo(() => {
    const m = toFeaturedItems(featuredQ.data?.catalog ?? []);
    for (const [k, i] of m)
      if (!i.owned && ((i.category === "CHAMPION" && ownedChampions.has(i.itemId)) || ((i.category === "CHAMPION_SKIN" || i.category === "RECOLOR") && ownedSkins.has(i.itemId))))
        m.set(k, { ...i, owned: true });
    return m;
  }, [featuredQ.data, ownedChampions, ownedSkins]);

  const all = useMemo(() => {
    const sales = salesQ.data ?? [];
    const m = new Map<StoreCategory, StoreItem[]>();
    for (const c of CATALOG_CATEGORIES) {
      m.set(c, toStoreItems(c, rowsBy[CATALOG_TYPE[c]] ?? [], sales));
    }
    const locale = localeTag() === "tr-TR" ? "tr_TR" : "en_US";
    m.set("LOOT", toLootItems(lootQ.data ?? [], locale));
    const extras = toExtraItems(lootQ.data ?? [], locale);
    for (const c of ["BOOST", "CLASH", "RUNE_PAGE"] as const) m.set(c, extras.filter((i) => i.category === c));
    // The Emporium's items, owned or not as the catalog lists of the same kind say.
    const ownedBy = new Set(
      [champQ.data, skinQ.data, iconQ.data, wardQ.data, emoteQ.data].flatMap((rows) => (rows ?? []).filter((r) => r.owned).map((r) => `${r.inventoryType}:${r.itemId}`)),
    );
    // Bundles cost what their unowned parts cost, so they need every part's own price.
    const listedRp = new Map<string, number>();
    for (const rows of [champQ.data, skinQ.data, iconQ.data, wardQ.data, emoteQ.data, lootQ.data])
      for (const r of rows ?? []) {
        const rp = r.prices?.find((p) => p.currency === "RP")?.cost;
        if (rp) listedRp.set(`${r.inventoryType}:${r.itemId}`, rp);
      }
    m.set("BUNDLE", toBundleItems(lootQ.data ?? [], locale, ownedBy, listedRp));
    m.set(
      "EMPORIUM",
      toEmporiumItems(emporiumQ.data ?? [], locale).map((i) => (ownedBy.has(`${i.inventoryType}:${i.itemId}`) ? { ...i, owned: true } : i)),
    );
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesQ.data, lootQ.data, emporiumQ.data, champQ.data, skinQ.data, iconQ.data, wardQ.data, emoteQ.data, stoneQ.data]);

  // An item another page asked to open (e.g. a skin on the LoL home page): its purchase window, once it is loaded.
  const wanted = usePageView<string>("storeItem");
  useEffect(() => {
    if (!wanted) return;
    const item = [...all.values()].flat().find((i) => i.key === wanted);
    if (!item) return;
    setBuying(item);
    useNav.getState().setView("storeItem", null, false);
  }, [wanted, all]);
  // Prices can change while a purchase is open or the cart has items (the last lists show until the client's come).
  useEffect(() => {
    if (useStoreCart.getState().lines.size) useStoreCart.getState().sync(new Map([...all.values()].flat().map((i) => [i.key, i])));
    if (!buying || buying.mythic) return;
    const now = all.get(buying.category)?.find((i) => i.key === buying.key);
    if (now && (now.owned !== buying.owned || now.prices.RP !== buying.prices.RP || now.prices.IP !== buying.prices.IP)) setBuying(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);

  // Pictures from the client's own catalog lists, by item (emotes, wards, chromas have none in the store catalog).
  const catalogImage = useMemo(() => {
    const m = new Map<string, string>();
    // Chromas: the champion wearing it (the client's chroma tiles), not the catalog's cropped splash.
    for (const sk of Object.values(skinData ?? {})) for (const c of sk.chromas ?? []) if (c.chromaPath) m.set(`CHAMPION_SKIN:${c.id}`, c.chromaPath);
    for (const rows of [iconQ.data, wardQ.data, emoteQ.data, skinQ.data]) for (const r of rows ?? []) {
      const path = r.tilePath || r.imagePath;
      if (path && !m.has(`${r.inventoryType}:${r.itemId}`)) m.set(`${r.inventoryType}:${r.itemId}`, path);
    }
    return m;
  }, [iconQ.data, wardQ.data, emoteQ.data, skinQ.data, skinData]);

  const nameOf = (i: StoreItem) =>
    i.category === "CHAMPION"
      ? (champions?.get(i.itemId)?.name ?? i.name)
      : i.category === "CHAMPION_SKIN" || i.category === "RECOLOR" || i.emporium === "skin" || i.emporium === "chroma"
        ? (skinNames?.get(i.itemId) ?? i.name)
        : i.boost
          ? // The catalog calls half of them just "XP Boost".
            i.boost.unit === "day"
            ? t("{n}-day XP Boost", { n: i.boost.amount })
            : t("{n}-win XP Boost", { n: i.boost.amount })
          : i.name;

  // "Volibear - Başlangıç Serisi" → Volibear's id, for Eternals' pictures and roles.
  const championByName = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of champQ.data ?? []) m.set(c.name.toLocaleLowerCase(localeTag()), c.itemId);
    return m;
  }, [champQ.data]);
  const eternalChampion = (i: StoreItem) =>
    i.category === "STATSTONE" ? championByName.get(i.name.split(" - ")[0]!.trim().toLocaleLowerCase(localeTag())) : undefined;
  /** The champion an item belongs to (champions, their skins and chromas, Eternals). */
  const championOf = (i: StoreItem): number | undefined =>
    i.category === "CHAMPION"
      ? i.itemId
      : i.category === "CHAMPION_SKIN" || i.emporium === "skin"
        ? Math.floor(i.itemId / 1000)
        : i.category === "RECOLOR" || i.emporium === "chroma"
          ? Math.floor((chromaParent.get(i.itemId) ?? 0) / 1000) || undefined
          : (i.bundleFor?.championId ?? eternalChampion(i));

  /** The picture a tile and the purchase windows show. */
  const artOf = (i: StoreItem): TileArt => {
    const skinId = i.category === "CHAMPION" ? i.itemId * 1000 : i.category === "CHAMPION_SKIN" ? i.itemId : i.skinId;
    // Champions and skins use the centred splash art: the catalog's tiles are crops
    // in which the champion is often off to the side or cut off.
    if (skinId !== undefined) return { src: skinSplashUrl(skinId), cover: true };
    // Loot and Emporium pictures come as full https addresses (CloudFront); emotes,
    // wards, icons and chromas from the client's catalog lists; Eternals show their champion.
    const own = catalogImage.get(`${i.inventoryType}:${i.itemId}`);
    const src =
      (i.image?.startsWith("https://") ? i.image : null) ??
      (own ? lcuAssetUrl(own) : null) ??
      lcuAssetUrl(i.image) ??
      (i.inventoryType === "SUMMONER_ICON" ? profileIconUrl(i.itemId) : null) ??
      (i.category === "BOOST" ? BOOST_ICON : i.category === "RUNE_PAGE" ? RUNE_PAGE_ICON : null) ??
      (eternalChampion(i) ? championIconUrl(eternalChampion(i)!) : null);
    // Bundle pictures are full artwork, like splash art.
    return { src, cover: i.subInventoryType === "finisher" || i.category === "BUNDLE" || i.category === "RUNE_PAGE", large: i.subInventoryType === "RECOLOR" };
  };
  /** Champions, skins and chromas (on their skin) open on the champion's card; closing it comes back here. */
  const previewOf = (i: StoreItem): (() => void) | null => {
    if (i.category === "CHAMPION") return () => openChampion(i.itemId);
    if (i.category === "CHAMPION_SKIN" || i.emporium === "skin") return () => openSkin(i.itemId);
    const parent = i.category === "RECOLOR" ? (i.skinId ?? chromaParent.get(i.itemId)) : i.emporium === "chroma" ? chromaParent.get(i.itemId) : undefined;
    return parent ? () => openSkin(parent) : null;
  };

  const rpLeft = walletQ.data?.RP ?? 0;
  const beLeft = walletQ.data?.lol_blue_essence ?? 0;
  const list = useMemo(() => {
    // Featured has no search box: what was typed on another tab doesn't hide its sales.
    const q = tab === "FEATURED" ? "" : fold(query.trim());
    const roles = filters.filter((f) => ROLES.includes(f));
    const base =
      tab === "FEATURED"
        ? CATALOG_CATEGORIES.flatMap((c) => (all.get(c) ?? []).filter((i) => i.regular))
        : tab === "EMPORIUM"
          ? (all.get("EMPORIUM") ?? []).filter((i) => !EMPORIUM_GROUP[category!] || i.emporium === EMPORIUM_GROUP[category!])
          : category && BUNDLE_TAB[category]
            ? (all.get("BUNDLE") ?? []).filter((i) => i.bundleTabs?.includes(BUNDLE_TAB[category]!))
            : category === "RECOLOR" // The client lists each skin's chroma bundle with its chromas.
              ? [...(all.get("RECOLOR") ?? []), ...(all.get("BUNDLE") ?? []).filter((i) => i.subInventoryType === "CHROMA_BUNDLE")]
              : category === "RUNE_PAGE"
                ? [...(all.get("RUNE_PAGE") ?? []), ...(all.get("BUNDLE") ?? []).filter((i) => i.subInventoryType === "RUNE_PAGE_BUNDLE")]
                : category
                  ? (all.get(category as StoreCategory) ?? [])
                  : [];
    /** The skin a chroma belongs to (or the skin itself), for "Owned skin". */
    const skinOf = (i: StoreItem) =>
      i.category === "RECOLOR" || i.emporium === "chroma" ? chromaParent.get(i.itemId) : i.category === "CHAMPION_SKIN" || i.emporium === "skin" ? i.itemId : i.bundleFor?.skinId;
    // Items without the sorted currency go last, whichever way.
    const price = (i: StoreItem, c: Currency, high: boolean) => i.prices[c] ?? (high ? -1 : Number.MAX_SAFE_INTEGER);
    return base
      .filter((i) => showOwned || !i.owned)
      .filter((i) => !q || fold(nameOf(i)).includes(q))
      .filter((i) => !filters.includes("sale") || !!i.regular)
      .filter((i) => !filters.includes("limited") || i.tags?.includes("limited availability") || (!!i.saleEnds && !i.regular) || (i.category === "BUNDLE" && !!i.saleEnds))
      .filter((i) => !(filters.includes("legendary") || filters.includes("ultimate")) || (["legendary", "ultimate"] as const).some((x) => filters.includes(x) && i.tags?.includes(x)))
      .filter((i) => !filters.includes("be") || !!i.prices.IP)
      .filter((i) => !filters.includes("afford") || (i.prices.RP ?? Infinity) <= rpLeft || (i.prices.IP ?? Infinity) <= beLeft)
      .filter((i) => !filters.includes("ownedChampion") || ownedChampions.has(championOf(i) ?? -1))
      .filter((i) => !filters.includes("ownedSkin") || ownedSkins.has(skinOf(i) ?? -1))
      .filter((i) => {
        if (!roles.length) return true;
        const have = champions?.get(championOf(i) ?? -1)?.roles.map((r) => r.toLowerCase()) ?? [];
        return roles.some((r) => have.includes(r));
      })
      .sort((a, b) => {
        if (tab === "FEATURED" && sort === "new") return discount(b) - discount(a) || b.releaseDate - a.releaseDate;
        switch (sort) {
          case "old":
            return a.releaseDate - b.releaseDate;
          case "rpHigh":
            return price(b, "RP", true) - price(a, "RP", true);
          case "rpLow":
            return price(a, "RP", false) - price(b, "RP", false);
          case "beHigh":
            return price(b, "IP", true) - price(a, "IP", true);
          case "beLow":
            return price(a, "IP", false) - price(b, "IP", false);
          case "longest":
          case "shortest": {
            // Days first, then wins, each under its own heading.
            const unit = Number(a.boost?.unit === "win") - Number(b.boost?.unit === "win");
            return unit || ((a.boost?.amount ?? 0) - (b.boost?.amount ?? 0)) * (sort === "longest" ? -1 : 1);
          }
          case "az":
            return nameOf(a).localeCompare(nameOf(b), localeTag());
          case "za":
            return nameOf(b).localeCompare(nameOf(a), localeTag());
          default:
            return b.releaseDate - a.releaseDate;
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, tab, category, query, sort, showOwned, filters, champions, skinNames, ownedChampions, ownedSkins, chromaParent, rpLeft, beLeft]);

  const wallet: Record<Currency, number> = { IP: walletQ.data?.lol_blue_essence ?? 0, RP: walletQ.data?.RP ?? 0, ME: walletQ.data?.lol_mythic_essence ?? 0 };
  const lines = [...cart.lines.values()];

  // Ctrl/Shift multi-select over the grid's buyable tiles, in the order shown.
  const pickOrder = useMemo(() => list.slice(0, shown).filter((i) => !i.owned), [list, shown]);
  const byKey = useMemo(() => new Map([...featured.values(), ...list].map((i) => [i.key, i])), [featured, list]);
  const multi = useRangeSelect<string>(
    pickOrder.map((i) => i.key),
    (key) => cart.lines.has(key),
    (keys, on) =>
      useStoreCart.getState().setMany(
        keys.flatMap((k) => {
          const i = byKey.get(k);
          return i ? [{ item: i, label: nameOf(i) }] : [];
        }),
        on,
      ),
  );
  /** A tile's Ctrl/Shift click, or its cart button (which also adds one more of a stackable item). */
  const multiClick = (i: StoreItem) => (e: MouseEvent | KeyboardEvent, viaCartButton?: boolean) => {
    if (viaCartButton && !e.shiftKey) {
      multi.setAnchor(i.key);
      useStoreCart.getState().toggle(i, nameOf(i));
    } else multi.click(e, i.key);
  };
  const { total, units } = cartTotals(lines);

  /** The lists a purchase changes, one after another: together they are 16 MB the client has to put together. */
  async function refetchFor(bought: StoreItem[]) {
    if (!bought.length) return;
    const by: Record<string, { refetch: () => Promise<void> }> = { CHAMPION: champQ, CHAMPION_SKIN: skinQ, SUMMONER_ICON: iconQ, WARD_SKIN: wardQ, EMOTE: emoteQ, STATSTONE: stoneQ };
    const lists = new Set<{ refetch: () => Promise<void> }>([walletQ]);
    for (const i of bought) {
      if (i.category === "BUNDLE") for (const q of [champQ, skinQ, iconQ, wardQ, emoteQ]) lists.add(q);
      else if (by[i.inventoryType]) lists.add(by[i.inventoryType]!);
      if (i.category === "EMPORIUM") lists.add(emporiumQ);
      else if (!by[i.inventoryType]) lists.add(lootQ);
    }
    lists.add(featuredQ);
    for (const q of lists) {
      await q.refetch();
      await untilQuick(readWallet);
    }
  }

  /** Small, for the card of a running purchase. */
  const pictureOf = (i: StoreItem): string | undefined => {
    const a = artOf(i);
    return a.src ?? undefined;
  };

  async function buy() {
    cart.setConfirm(false);
    const ok: CartEntry[] = [];
    const failed: { label: string; why: string }[] = [];
    let lastTried: CartEntry | null = null as CartEntry | null;
    const quietOver = keepQuiet();
    cart.setBuying({ done: 0, total: units });
    const end = await buyAll(
      lines,
      (l, err) => {
        const line = lines.find((x) => x.item.key === l.item.key)!;
        lastTried = line;
        if (err) {
          failed.push({ label: line.label, why: errorMessage(err) });
        } else {
          ok.push(line);
          useStoreCart.getState().takeOne(l.item.key);
        }
        const b = useStoreCart.getState().buying;
        if (b) cart.setBuying({ ...b, done: b.done + 1 });
      },
      () => useStoreCart.getState().stopping,
      {
        item: (l) => {
          const [b, line] = [useStoreCart.getState().buying, lines.find((x) => x.item.key === l.item.key)];
          if (b && line) cart.setBuying({ ...b, now: { label: line.label, image: pictureOf(line.item) } });
        },
        behind: (behind) => {
          const b = useStoreCart.getState().buying;
          if (b) cart.setBuying({ ...b, behind });
        },
      },
    );
    // It may have been bought after all: not left in the cart, where it could be bought twice.
    if (end === "unclear") {
      if (lastTried) useStoreCart.getState().takeOne(lastTried.item.key);
      failed.pop();
    }
    const { away } = useStoreCart.getState();
    cart.setBuying(null);
    const note =
      end === "unclear"
        ? t("The client didn't answer. {name} may have been bought: look in your collection before you buy it again.", { name: lastTried?.label ?? "" })
        : end === "behind"
          ? t("Stopped: the client can't keep up. Try again in a minute.")
          : undefined;
    const left = cartTotals([...useStoreCart.getState().lines.values()]).units;
    // Its card tells how it went; put away or under champion select, a notice does.
    const quiet = !away && !useChampSelectShown.getState();
    if (quiet) useStoreCart.getState().showResult({ bought: ok.map((l) => l.label), failed, left, note });
    const say = useNotifications.getState().push;
    if (ok.length) say("success", t("Bought {n} items", { n: ok.length }), ok.map((l) => l.label).join(", "), quiet);
    if (failed.length) say("error", t("Could not buy {n} items", { n: failed.length }), failed.map((f) => `${f.label}: ${f.why}`).join("\n"), quiet);
    if (note) say(end === "unclear" ? "error" : "info", t("Buying the cart stopped"), left ? `${note} ${t("{n} items are still in the cart.", { n: left })}` : note, quiet);
    try {
      await refetchFor(end === "unclear" ? lines.map((l) => l.item) : ok.map((l) => l.item));
    } finally {
      quietOver();
    }
  }

  const error = walletQ.error ?? champQ.error ?? skinQ.error;
  if (error && !(walletQ.data && champQ.data && skinQ.data)) return <InlineError message={error} />;
  const loading = !walletQ.data || !champQ.data || !skinQ.data || !iconQ.data || !wardQ.data || !emoteQ.data || !stoneQ.data || (tab === "FEATURED" && !featuredQ.data && !featuredQ.error);
  const sideless = tab === "FEATURED";

  const tileOf = (i: StoreItem, n: number) => (
    <StoreTile key={i.key} item={i} name={nameOf(i)} index={n} art={artOf(i)} onOpen={() => setBuying(i)} onPreview={previewOf(i)} onMulti={multiClick(i)} />
  );
  const grid = loading ? (
    <div className="flex h-60 items-center justify-center">
      <Spinner size={26} />
    </div>
  ) : list.length === 0 ? (
    <div className="flex h-40 items-center justify-center text-[13px] text-grey-faint">{t("Nothing to show.")}</div>
  ) : category === "BOOST" ? (
    <div className="flex flex-col gap-[18px]">
      {([["day", tk("Days")], ["win", tk("By wins")]] as const).map(([unit, label]) => {
        const items = list.filter((i) => i.boost?.unit === unit);
        return items.length ? (
          <section key={unit}>
            <h2 className="mb-[10px] border-b border-gold-5 pb-[5px] font-display text-[15px] font-bold uppercase tracking-[0.06em] text-gold-1">{english(t(label))}</h2>
            <div className="grid grid-cols-4 gap-[10px]">{items.map(tileOf)}</div>
          </section>
        ) : null;
      })}
    </div>
  ) : (
    <>
      <div className={`grid gap-[10px] ${sideless ? "grid-cols-5" : "grid-cols-4"}`}>
        {list.slice(0, shown).map(tileOf)}
      </div>
      {list.length > shown && (
        <div className="flex justify-center pt-[16px]">
          <button className="lol-btn-ghost lol-btn-sm" onClick={() => setShown((n) => n + PAGE)}>
            {t("Show more ({n} left)", { n: list.length - shown })}
          </button>
        </div>
      )}
    </>
  );

  return (
    // The client's store starts 40px in, in line with its sub-tabs.
    <div ref={root} className="pl-[24px]">
      <FadeSwitch id={tab}>
        {sideless ? (
          <Featured
            page={featuredQ.data}
            items={featured}
            bannerId={bannerId}
            onBanner={setBannerId}
            onSale={list}
            tile={tileOf}
            more={grid}
          />
        ) : (
          <div className="grid grid-cols-[176px_minmax(0,1fr)] items-start gap-[22px]">
            {/* The filter column, as in the client: categories, search, owned, sort, tick boxes. */}
            <aside className="sticky top-0 flex flex-col">
              {categories.length > 1 && (
                <>
                  <div className="flex flex-col">
                    {categories.map((c) => {
                      const active = c.id === category;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setCategoryBy((m) => ({ ...m, [tab]: c.id }));
                            setShown(PAGE);
                          }}
                          className={`flex min-h-[26px] items-center gap-[10px] py-[3px] pl-[6px] text-left font-display text-[12px] font-bold uppercase tracking-[0.07em] transition-colors duration-150 ${
                            active ? "text-gold-1" : "text-grey-1 hover:text-gold-1"
                          }`}
                        >
                          <span className={`h-[7px] w-[7px] shrink-0 rotate-45 border transition-colors duration-200 ${active ? "border-gold-2 bg-gold-2" : "border-gold-4"}`} />
                          {english(t(c.label))}
                        </button>
                      );
                    })}
                  </div>
                  <div className="my-[12px] border-t border-hex-line" />
                </>
              )}
              {/* The helper has its own list, with its own order. */}
              {category !== "E_HELPER" && (
              <>
              <label className="flex h-[30px] items-center gap-[6px] border border-grey-3 bg-hex-black px-[8px] focus-within:border-gold-4">
                <Search size={12} className="shrink-0 text-grey-1" />
                <input
                  className="min-w-0 flex-1 bg-transparent text-[12px] text-gold-1 outline-none placeholder:text-grey-2"
                  placeholder={t("Search")}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShown(PAGE);
                  }}
                />
              </label>
              <label className="mt-[8px] flex items-center gap-[8px] text-[12px] text-grey-1">
                <input type="checkbox" checked={showOwned} onChange={(e) => setShowOwned(e.target.checked)} />
                {t("Show owned")}
              </label>
              <div className="my-[12px] border-t border-hex-line" />
              <Select size="sm" value={sort} onChange={(v) => setSort(v as Sort)} options={(category === "BOOST" ? BOOST_SORTS : SORTS).map((o) => ({ value: o.value, label: t(o.label) }))} aria-label={t("Sort")} />
              {offered.length > 0 && (
                <div className="mt-[8px] flex flex-col">
                  {offered.map((f) => (
                    <label key={f} className="flex h-[30px] items-center gap-[8px] border-b border-hex-line/60 text-[12px] text-grey-1 last:border-b-0 hover:text-gold-1">
                      <input
                        type="checkbox"
                        checked={filters.includes(f)}
                        onChange={(e) => {
                          setFiltersBy((m) => ({ ...m, [tab]: e.target.checked ? [...picked, f] : picked.filter((x) => x !== f) }));
                          setShown(PAGE);
                        }}
                      />
                      {t(FILTER_LABEL[f])}
                    </label>
                  ))}
                </div>
              )}
              <p className="mt-[12px] text-[11px] leading-[15px] text-grey-2">{t("Ctrl + click adds an item to the cart, Shift + click everything between two items.")}</p>
              {category === "LOOT" && <p className="mt-[12px] text-[11px] text-grey-2">{t("Loot is bought one item at a time, the same way the client buys it; each item is checked with the client right before buying.")}</p>}
              </>
              )}
            </aside>
            <FadeSwitch id={`${category}`} className="min-w-0">
              {category === "E_HELPER" ? <EssenceHelper /> : grid}
            </FadeSwitch>
          </div>
        )}
      </FadeSwitch>

      <PurchaseDialog
        item={buying}
        name={shownBuy ? nameOf(shownBuy) : ""}
        art={shownBuy ? artOf(shownBuy) : { src: null, cover: false }}
        wallet={wallet}
        onClose={() => setBuying(null)}
        onPreview={buying && previewOf(buying) ? () => {
          const go = previewOf(buying)!;
          setBuying(null);
          go();
        } : undefined}
        onBought={(i) => {
          setBuying(null);
          setUnlocked(i);
          void refetchFor([i]);
        }}
      />
      <UnlockedDialog
        item={unlocked}
        name={shownUnlocked ? nameOf(shownUnlocked) : ""}
        art={shownUnlocked ? artOf(shownUnlocked) : { src: null, cover: false }}
        onClose={() => setUnlocked(null)}
      />
      <ConfirmDialog open={cart.confirm} title={t("Buy {n} items?", { n: units })} confirmLabel={t("Buy")} onCancel={() => cart.setConfirm(false)} onConfirm={() => void buy()}>
        <div className="flex flex-col gap-2 text-left">
          <ul className="max-h-[260px] divide-y divide-hex-line overflow-y-auto border border-hex-line px-[12px] [scrollbar-gutter:stable]">
            {lines.map((l) => (
              <li key={l.item.key} className="flex items-baseline justify-between gap-[12px] py-[5px]">
                <span className="min-w-0 truncate text-gold-1" title={l.label}>
                  {l.label}
                  {lineQuantity(l) > 1 ? ` ×${lineQuantity(l)}` : ""}
                </span>
                <span className="shrink-0 text-[12px]">
                  {formatNumber(l.price * lineQuantity(l))} {currencyName(l.currency)}
                </span>
              </li>
            ))}
          </ul>
          <p>
            {(["IP", "RP", "ME"] as const)
              .filter((c) => total[c] > 0)
              .map((c) => t("{cost} {currency} (left after: {left}). ", { cost: formatNumber(total[c]), currency: currencyName(c), left: formatNumber(wallet[c] - total[c]) }))
              .join("")}
            {t("Some purchases can be refunded later from Purchase History.")}
          </p>
          {units > 1 && <p>{t("They are bought one at a time with short pauses, so the client keeps up. You can stop from the cart.")}</p>}
        </div>
      </ConfirmDialog>
    </div>
  );
}

export default function StorePage() {
  return (
    <>
      <PageHeader title={t("Store")} />
      <RequiresClient>
        <Store />
      </RequiresClient>
    </>
  );
}

/** Featured sections shown under the banner, in this order, with the client's headings. */
const FEATURED_SECTIONS: { id: string; label: string }[] = [
  { id: "topseller", label: tk("Top sellers") },
  { id: "popular", label: tk("Most popular") },
];

/**
 * The Featured tab, laid out like the client's: the banner carousel with the
 * newest items beside it, then the client's sections, then everything on sale.
 * A banner opens the items it advertises.
 */
function Featured({
  page,
  items,
  bannerId,
  onBanner,
  onSale,
  tile,
  more,
}: {
  page: FeaturedPage | undefined;
  items: Map<string, StoreItem>;
  bannerId: number | null;
  onBanner: (id: number | null) => void;
  onSale: StoreItem[];
  tile: (i: StoreItem, index: number) => React.ReactNode;
  more: React.ReactNode;
}) {
  const pick = (refs: { inventoryType: string; itemId: number }[] | undefined) =>
    (refs ?? []).map((r) => items.get(`${r.inventoryType}:${r.itemId}`)).filter((i): i is StoreItem => !!i);
  const banners = (page?.carousel?.banners ?? []).filter((b) => b.imgUrl);
  const section = (id: string) => pick(page?.featuredSections?.find((s) => s.sectionId === id)?.callouts);
  const banner = bannerId !== null ? banners.find((b) => b.id === bannerId) : undefined;

  if (banner) {
    const list = pick(banner.items);
    // The picture stays whole, where it was in Featured, with its items around it.
    return (
      <div className="flex flex-col gap-[14px]">
        <button type="button" onClick={() => onBanner(null)} className="flex w-fit items-center gap-[6px] font-display text-[12px] font-bold uppercase tracking-[0.07em] text-gold-soft transition-colors hover:text-gold-1">
          <ChevronLeft size={14} /> {t("Featured")}
        </button>
        <div className="grid grid-cols-5 gap-[10px]">
          <div className={`relative col-span-3 row-span-2 overflow-hidden border border-grey-3 ${list.length < 3 ? "aspect-[3/2]" : ""}`}>
            <img src={banner.imgUrl.startsWith("//") ? `https:${banner.imgUrl}` : banner.imgUrl} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
          </div>
          {list.length ? list.map((i, n) => tile(i, n)) : <p className="col-span-2 text-[13px] text-grey-faint">{t("Nothing to show.")}</p>}
        </div>
      </div>
    );
  }

  const side = [...section("whatsnew"), ...section("featured")].slice(0, 4);
  const empty = !banners.length && !side.length && !onSale.length && !FEATURED_SECTIONS.some((s) => section(s.id).length);
  // Still loading, or nothing in the Store right now: the grid says which.
  if (empty) return <>{more}</>;
  return (
    <div className="flex flex-col gap-[22px]">
      {(banners.length > 0 || side.length > 0) && (
        <div className="grid grid-cols-5 gap-[10px]">
          <div className="col-span-3 row-span-2">
            <Carousel banners={banners} onOpen={(b) => (b.items?.length ? onBanner(b.id) : undefined)} />
          </div>
          {side.map((i, n) => tile(i, n))}
        </div>
      )}
      {FEATURED_SECTIONS.map((s) => {
        const list = section(s.id).slice(0, 10);
        if (!list.length) return null;
        return (
          <section key={s.id} className="flex flex-col gap-[10px]">
            <h2 className="font-display text-[14px] font-bold uppercase tracking-[0.08em] text-gold-1">{t(s.label)}</h2>
            <div className="grid grid-cols-5 gap-[10px]">{list.map((i, n) => tile(i, n))}</div>
          </section>
        );
      })}
      {onSale.length > 0 && (
        <section className="flex flex-col gap-[10px]">
          <h2 className="font-display text-[14px] font-bold uppercase tracking-[0.08em] text-gold-1">{t("On sale")}</h2>
          {more}
        </section>
      )}
    </div>
  );
}

type Banner = NonNullable<NonNullable<FeaturedPage["carousel"]>["banners"]>[number];

/** The client's banner carousel: turns every 8 seconds (not while the pointer is on it), numbered pages bottom right. */
function Carousel({ banners, onOpen }: { banners: Banner[]; onOpen: (b: Banner) => void }) {
  const [index, setIndex] = useState(0);
  const [hover, setHover] = useState(false);
  const fade = useTransition(DURATION.size);
  const active = usePageActive();
  useEffect(() => {
    if (!active || hover || banners.length < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % banners.length), 8000);
    return () => window.clearInterval(id);
  }, [active, hover, banners.length]);
  const b = banners[index % Math.max(1, banners.length)];
  return (
    <div
      className="group relative h-full w-full overflow-hidden border border-grey-3 bg-hex-black"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <AnimatePresence initial={false}>
        {b && (
          <motion.button
            key={b.id}
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={fade}
            onClick={() => onOpen(b)}
            className={`absolute inset-0 ${b.items?.length ? "cursor-pointer" : "cursor-default"}`}
          >
            <span className="absolute inset-0 bg-hex-black transition-transform duration-700 ease-out group-hover:scale-[1.02]">
              <img src={b.imgUrl.startsWith("//") ? `https:${b.imgUrl}` : b.imgUrl} alt="" draggable={false} className="h-full w-full object-cover" />
            </span>
          </motion.button>
        )}
      </AnimatePresence>
      {banners.length > 1 && (
        <div className="absolute bottom-[12px] right-[12px] flex gap-[6px]">
          {banners.map((x, n) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setIndex(n)}
              aria-label={String(n + 1)}
              className={`flex h-[22px] w-[22px] items-center justify-center border text-[11px] font-bold transition-colors duration-200 ${
                n === index % banners.length ? "border-gold-1 bg-hex-black/80 text-gold-1" : "border-grey-3 bg-hex-black/70 text-grey-1 hover:border-gold-4"
              }`}
            >
              {n + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
