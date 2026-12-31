// The Collection's Skins, Icons, Wards, Chromas and Finishers, laid out like the client's
// (rcp-fe-lol-collections): the framed total with a count per rarity, search, "Show unowned" and
// "Show unavailable", the grouping and its sorts, and headed groups of framed tiles. Icons and
// finishers are put on from here: pick one, then Save. Only the rows in view are drawn, since
// "Show unavailable" lists thousands.
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { HoverTip } from "@/components/HoverTip";
import { useAllSkins } from "@/components/pickers";
import { Checkbox, GameImage, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, profileIconUrl, skinSplashUrl } from "@/lib/assets";
import { filterItems, GROUP_SORTS, groupItems, sortFor, type CollectibleTab, type GroupBy, type GroupItem, type GroupSort, type ItemGroup } from "@/lib/collectionGroups";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { applyIcon } from "@/lib/profileActions";
import type { Currency, LootCatalogItem } from "@/lib/store";
import { RARITY_RANK } from "@/lib/skinGroups";
import type { LootItem } from "@/lib/types";
import { useTabPrefs, type TabPrefs } from "@/stores/collectionPrefs";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { useFavorites } from "@/stores/favorites";
import { FavoriteStar } from "@/components/FavoriteStar";
import { localeTag, t, tk } from "@/i18n";
import { LockButton } from "./ChampionsTab";
import { GroupedGrid, type Jump } from "./GroupedGrid";
import type { ChromaInfo } from "@/features/champions/ChromaViewer";
import { CHROMA_ICON, ItemTip } from "./InfoCards";
import { SkinViewer, type SkinState } from "./SkinViewer";
import { CountButton, LEGACY_ICON, Loading, SearchBox, TotalPanel, useOwned } from "./parts";
import { useNewItems } from "./newItems";
import { openPurchase, type PurchaseWish } from "./PurchaseHost";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images";
const GEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/rarity-gem-icons";

/** By rarity number: name, frame, gem, and the gem's size on an icon and on a larger tile. */
const TIERS: { label: string; frame: string; gem: string | null; small: number; large: number }[] = [
  { label: tk("Other"), frame: "normal", gem: null, small: 0, large: 0 },
  { label: tk("Rare"), frame: "rare", gem: `${ART}/gems/rare.png`, small: 12, large: 24 },
  { label: tk("Epic"), frame: "epic", gem: `${GEMS}/epic.png`, small: 18, large: 30 },
  { label: tk("Legendary"), frame: "legendary", gem: `${GEMS}/legendary.png`, small: 18, large: 32 },
  { label: tk("Mythic"), frame: "mythic", gem: `${GEMS}/mythic.png`, small: 18, large: 30 },
  { label: tk("Ultimate"), frame: "ultimate", gem: `${GEMS}/ultimate.png`, small: 18, large: 32 },
  { label: tk("Exalted"), frame: "exalted", gem: `${GEMS}/exalted.png`, small: 18, large: 32 },
  { label: tk("Transcendent"), frame: "transcendent", gem: `${GEMS}/transcendent.png`, small: 20, large: 32 },
];
/** Finishers are either plain or Exalted. */
const EXALTED = 6;

const GROUP_LABEL: Record<GroupBy, string> = {
  mine: tk("My collection"),
  favorites: tk("Favorites"),
  all: tk("All"),
  champion: tk("Champion"),
  set: tk("Set"),
  esports: tk("Esports teams"),
  tier: tk("Tier"),
};
const SORT_LABEL: Record<GroupSort, string> = {
  acquired: tk("Purchase date ▼"),
  released: tk("Release date ▼"),
  alpha: tk("Alphabetical ▲"),
  mastery: tk("Mastery ▼"),
  rarest: tk("Most rare"),
  owned: tk("Most owned"),
  complete: tk("Most complete"),
  universe: tk("Universe"),
  event: tk("Event ▲"),
  team: tk("Team ▲"),
  tier: tk("Rarity ▼"),
};

interface TabSpec {
  inventory: string;
  total: string;
  none: string;
  /** The client's cell (tile and its margins), tiles per row and heading height. */
  cell: [number, number];
  cols: number;
  head: number;
  /** The picture's box in the cell, and the frame over it: x, y, width, height. */
  box: [number, number, number, number];
  frame: [number, number, number, number];
  /** The picture's largest height. */
  art: number;
  lock: number;
}
const SPEC: Record<CollectibleTab, TabSpec> = {
  skins: { inventory: "CHAMPION_SKIN", total: tk("total owned skins"), none: tk("No skin matches your search."), cell: [154, 224], cols: 5, head: 49, box: [10, 0, 134, 194], frame: [10, -5, 134, 226], art: 194, lock: 30 },
  icons: { inventory: "SUMMONER_ICON", total: tk("TOTAL OWNED ICONS"), none: tk("No icon matches your search."), cell: [108, 108], cols: 7, head: 48, box: [1, 1, 92, 92], frame: [1, -3, 92, 100], art: 90, lock: 30 },
  wards: { inventory: "WARD_SKIN", total: tk("TOTAL OWNED WARDS"), none: tk("No ward matches your search."), cell: [150, 160], cols: 5, head: 48, box: [12, 12, 125, 121], frame: [12, 8, 123, 134], art: 121, lock: 30 },
  chromas: { inventory: "CHAMPION_SKIN", total: tk("TOTAL OWNED CHROMAS"), none: tk("No chroma matches your search."), cell: [190, 200], cols: 4, head: 48, box: [10, 10, 170, 164], frame: [10, 8, 170, 178], art: 164, lock: 36 },
  finishers: { inventory: "NEXUS_FINISHER", total: tk("TOTAL OWNED FINISHERS"), none: tk("No finisher matches your search."), cell: [190, 200], cols: 4, head: 52, box: [10, 2, 160, 162], frame: [7, 0, 167, 169], art: 162, lock: 30 },
};

interface Collected extends GroupItem {
  image: string | null;
  legacy?: boolean;
  contentId?: string;
  /** Sold in the Store now: a click opens its purchase window. */
  sold?: boolean;
  price?: Partial<Record<Currency, number>>;
  regular?: Partial<Record<Currency, number>>;
  description?: string;
  /** Skins: a short film that plays while the pointer is on the card. */
  video?: string | null;
  chromas?: boolean;
  /** Skins with several forms: how many are unlocked, and whether they count as one skin that grows. */
  forms?: { owned: number; total: number; tiered: boolean };
}

/** The rarity for our region. */
const rarityOf = (list: { region: string; rarity: number }[] | undefined) => list?.find((r) => r.region === "riot")?.rarity ?? 0;

type CatalogRow = Omit<LootCatalogItem, "bundled"> & { bundled?: { items?: { inventoryType: string; itemId: number }[] } | null };

/** The parts of the big answers that are used, to keep less. */
const pickRows = (list: CatalogRow[]) =>
  list.map(({ inventoryType, itemId, active, releaseDate, prices, sale, bundled }) => ({
    inventoryType,
    itemId,
    active,
    releaseDate,
    prices,
    sale,
    bundled: bundled?.items ? { items: bundled.items.map((i) => ({ inventoryType: i.inventoryType, itemId: i.itemId })) } : null,
  }));
const pickLootRows = (list: LootItem[]) => list.map(({ type, tags, storeItemId }) => ({ type, tags, storeItemId }));

/** What the Store, its bundles and loot say about an inventory type: prices, release dates, what can still be had. */
function useCatalog(type: string, lootType: string | null) {
  const store = useLcuQuery<CatalogRow[]>(`/lol-store/v1/catalog?inventoryType=["${type}","BUNDLES"]`, { disk: true, pick: pickRows });
  const loot = useLcuQuery<Pick<LootItem, "type" | "tags" | "storeItemId">[]>(lootType ? "/lol-loot/v1/loot-items" : null, { disk: true, pick: pickLootRows });
  const ready = !!store.data || !!store.error;
  return useMemo(() => {
    const rows = new Map<number, { released: number; sold: boolean; price: Partial<Record<Currency, number>>; regular?: Partial<Record<Currency, number>> }>();
    const costs = (list: { cost: number; currency: string }[] | null | undefined) => {
      const out: Partial<Record<Currency, number>> = {};
      for (const p of list ?? []) if ((p.currency === "RP" || p.currency === "IP") && p.cost > 0) out[p.currency] = p.cost;
      return out;
    };
    const now = Date.now();
    const bundled = new Set<number>();
    for (const r of store.data ?? []) {
      if (!r.active) continue;
      if (r.inventoryType === type) {
        const regular = costs(r.prices);
        const on = r.sale && (!r.sale.startDate || Date.parse(r.sale.startDate) <= now) && (!r.sale.endDate || Date.parse(r.sale.endDate) > now);
        const price = on ? { ...regular, ...costs(r.sale!.prices) } : regular;
        rows.set(r.itemId, { released: r.releaseDate ? Date.parse(r.releaseDate) || 0 : 0, sold: Object.keys(regular).length > 0, price, regular: on ? regular : undefined });
      }
      else for (const i of r.bundled?.items ?? []) if (i.inventoryType === type) bundled.add(i.itemId);
    }
    const craftable = new Set((loot.data ?? []).filter((l) => l.type === lootType && !l.tags?.includes("norerolloutput")).map((l) => l.storeItemId ?? -1));
    return {
      ready,
      of(id: number) {
        const row = rows.get(id);
        return { released: row?.released ?? 0, price: row?.price, regular: row?.regular, sold: !!row?.sold, listed: !!row, available: !!row?.sold || bundled.has(id) || craftable.has(id) };
      },
    };
  }, [store.data, loot.data, type, lootType, ready]);
}

const yearOf = (ms: number) => (ms ? new Date(ms).getFullYear() : 0);

const CATEGORY: Record<Exclude<CollectibleTab, "finishers">, PurchaseWish["category"]> = { skins: "CHAMPION_SKIN", icons: "SUMMONER_ICON", wards: "WARD_SKIN", chromas: "RECOLOR" };
/** Opens an item's purchase window, here. */
function buy(tab: CollectibleTab, item: Collected) {
  if (tab === "finishers") return;
  openPurchase({ category: CATEGORY[tab], itemId: item.id, name: item.name, art: tab === "skins" ? { src: skinSplashUrl(item.id), cover: true } : { src: item.image, cover: false, large: tab === "chromas" } });
}

/* ---------------------------------------------------------------- */
/* The tab                                                           */
/* ---------------------------------------------------------------- */

function GroupedTab({
  tab,
  items,
  error,
  storeReady,
  champions,
  current,
  onSave,
  extra,
  onOpen,
}: {
  tab: CollectibleTab;
  items: Collected[] | null;
  error?: string | null;
  /** The Store's answer is in: release dates, prices and what can still be had. It takes seconds, so what you own doesn't wait for it. */
  storeReady: boolean;
  /** Champion ids by mastery, for the chromas. */
  champions?: number[];
  /** Icons and finishers: the one that is on, and putting another on. */
  current?: number;
  onSave?: (item: Collected) => Promise<void>;
  /** Beside the Legacy count. */
  extra?: ReactNode;
  /** Skins: a click opens the skin itself. */
  onOpen?: (item: Collected) => void;
}) {
  const spec = SPEC[tab];
  const { prefs, set } = useTabPrefs(tab);
  const isNew = useNewItems(tab === "icons" ? "SUMMONER_ICON" : tab === "skins" ? "SKIN_BORDER" : null);
  const [query, setQuery] = useSessionState(`collection.${tab}.query`, "");
  // Legacy things only (the count under the total).
  const [legacyOnly, setLegacyOnly] = useSessionState(`collection.${tab}.legacy`, false);
  const by = (prefs?.by ?? "mine") as GroupBy;
  const wantedSort = prefs?.sort ?? "acquired";
  const unowned = !!prefs?.unowned;
  // The client has no such box for skins: every skin you don't have shows.
  const unavailable = tab === "skins" || !!prefs?.unavailable;
  const [picked, setPicked] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [jump, setJump] = useState<Jump>(null);
  const jumped = useRef<Jump>(null);
  const sort = sortFor(tab, by, wantedSort);
  // "My collection" is only what you own; the client hides both boxes there.
  const showUnowned = by !== "mine" && unowned;
  const showUnavailable = showUnowned && unavailable;
  const waiting = !storeReady && (showUnowned || sort === "released");

  const { skins: starredSkins, toggleSkin } = useFavorites();
  const starred = useMemo(() => new Set(starredSkins), [starredSkins]);
  const groups = useMemo<ItemGroup<Collected>[] | null>(
    () =>
      items &&
      groupItems(
        filterItems(legacyOnly ? items.filter((i) => i.legacy) : items, query, showUnowned, showUnavailable, by === "favorites" ? starred : undefined),
        by,
        sort,
        {
          purchased: (year) => t("Purchase date {year}", { year }),
          released: (year) => t("Release date {year}", { year }),
          others: t("Others"),
          favorites: t("Favorites"),
          tier: (r) => t(TIERS[r]!.label),
          locale: localeTag(),
        },
        champions,
        starred,
      ),
    [items, query, legacyOnly, showUnowned, showUnavailable, by, sort, champions, starred],
  );
  const tiers = useMemo(() => {
    const m = new Map<number, number>();
    for (const i of items ?? []) if (i.rarity > (tab === "skins" ? 1 : 0)) m.set(i.rarity, (m.get(i.rarity) ?? 0) + Number(i.owned));
    return [...m].sort((a, b) => b[0] - a[0]);
  }, [items, tab]);
  if (!items || !groups || !prefs) return <Loading error={error} />;

  const pickedItem = picked === null ? undefined : items.find((i) => i.id === picked);
  const canSave = !!onSave && !!pickedItem && current !== undefined && picked !== current && !saving;
  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave!(pickedItem!);
      setPicked(null);
    } catch (e) {
      notify.error(tab === "icons" ? t("Could not change the icon") : t("Could not change the finisher"), errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="-mb-5 -mr-6 -mt-[1px] flex h-[calc(100vh-137px)] min-h-[500px] gap-[38px]">
      <aside className="ml-[9px] flex w-[194px] shrink-0 flex-col overflow-y-auto pb-[20px]">
        <TotalPanel value={items.filter((i) => i.owned).length} label={t(spec.total)}>
          <div className={`mt-[12px] flex flex-wrap justify-center ${tab === "finishers" ? "pb-[4px]" : ""}`}>
            {tiers.map(([r, n]) => (
              <div key={r} className="flex w-1/6 justify-center">
                <CountButton
                  icon={TIERS[r]!.gem!}
                  value={n}
                  title={t(TIERS[r]!.label)}
                  onClick={() => {
                    // As in the client: to this rarity's group.
                    set({ by: "tier", sort: "tier" });
                    setJump({ tier: r });
                  }}
                />
              </div>
            ))}
          </div>
          {tab !== "finishers" && (
            <div className="-mx-[3px] mt-[12px] flex justify-center gap-[14px] border-t border-[rgba(161,156,140,.5)] pt-[13px] [&>button]:gap-[5px] [&>button]:pb-0">
              <CountButton icon={LEGACY_ICON} value={items.filter((i) => i.owned && i.legacy).length} title={t("Show only: {kind}", { kind: t("Legacy") })} active={legacyOnly} onClick={() => setLegacyOnly(!legacyOnly)} />
              {extra}
            </div>
          )}
        </TotalPanel>
        <div className="mt-[8px] shrink-0">
          <SearchBox value={query} onChange={setQuery} />
        </div>
        <div className="shrink-0">
          {/* As in the client the boxes keep their place while "My collection" has no use for them. */}
          <div className={`h-[86px] transition-opacity duration-200 ${by === "mine" ? "invisible opacity-0" : ""}`}>
            <div className="flex flex-col gap-[12px] pt-[13px]">
              <Checkbox small checked={unowned} onChange={(v) => set({ unowned: v })} label={t("Show unowned")} />
              {tab !== "skins" && (
                <div className={`transition-opacity duration-150 ${unowned ? "" : "pointer-events-none opacity-40"}`}>
                  <Checkbox small checked={unowned && unavailable} onChange={(v) => unowned && set({ unavailable: v })} label={t("Show unavailable")} />
                </div>
              )}
            </div>
          </div>
          <Select
            size="sm"
            className="w-full"
            aria-label={t("Group by")}
            value={by}
            onChange={(v) => {
              const next: Partial<TabPrefs> = { by: v, sort: GROUP_SORTS[tab][v as GroupBy]![0]! };
              // As the client does: "My collection" lets go of the boxes.
              set(v === "mine" ? { ...next, unowned: false, unavailable: false } : next);
            }}
            options={(Object.keys(GROUP_SORTS[tab]) as GroupBy[]).map((g) => ({ value: g, label: t(GROUP_LABEL[g]) }))}
          />
        </div>
        <Select
          size="sm"
          className="mt-[12px] w-full"
          aria-label={t("Sort")}
          value={sort}
          onChange={(v) => set({ sort: v })}
          options={(GROUP_SORTS[tab][by] ?? []).map((s) => ({ value: s, label: t(SORT_LABEL[s]) }))}
        />
        {by === "favorites" && !starred.size && <p className="mt-[12px] text-[12px] leading-[17px] text-grey-1">{t("Nothing starred yet. Rest on a card and click its star.")}</p>}
      </aside>
      <div className="relative min-h-0 min-w-0 flex-1">
        {waiting ? (
          <div className="flex h-60 items-center justify-center">
            <Spinner size={26} />
          </div>
        ) : groups.length === 0 ? (
          <div className="flex h-full items-center justify-center px-[40px] text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.025em] text-gold-1">{t(spec.none)}</div>
        ) : (
          <GroupedGrid
            // New groups start at the top and fade in as one.
            key={`${by}/${sort}/${showUnowned}/${showUnavailable}`}
            groups={groups}
            cols={spec.cols}
            rowHeight={spec.cell[1]}
            headHeight={spec.head}
            counts={showUnowned && (by === "set" || by === "tier" || by === "champion")}
            totals={showUnavailable && tab !== "skins"}
            foreign={by === "esports" || by === "champion"}
            jump={by === "tier" ? jump : null}
            jumped={jumped}
            tile={(i) => {
              const fresh = i.owned && (isNew(i.id) || (prefs.lastVisit > 0 && i.bought >= prefs.lastVisit));
              return tab === "skins" ? (
                <SkinTile item={i} fresh={fresh} starred={starred.has(i.id)} onStar={() => toggleSkin(i.id)} onOpen={() => onOpen?.(i)} />
              ) : (
                <CollectibleTile tab={tab} item={i} fresh={fresh} on={current === i.id} picked={picked === i.id} onPick={onSave ? setPicked : undefined} />
              );
            }}
          />
        )}
        {onSave && (
          <button type="button" className="lol-btn absolute right-[20px] top-0 z-10 h-[32px] min-w-[102px]" disabled={!canSave} onClick={() => void save()}>
            {t("Save")}
          </button>
        )}
      </div>
    </div>
  );
}

/** New things already looked at, for this session. */
const seen = new Set<string>();
/** The client's glow on something that came since your last visit; it goes once you point at it. */
function useGlow(key: string, fresh: boolean) {
  const [gone, setGone] = useState(() => seen.has(key));
  const see = useCallback(() => {
    if (!fresh || seen.has(key)) return;
    seen.add(key);
    setGone(true);
  }, [fresh, key]);
  return { glow: fresh && !gone, see };
}
const LINGER = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/video/purchase";

function Glow({ on, skin, style }: { on: boolean; skin?: boolean; style: { left: number; top: number; width: number } }) {
  const fade = useTransition(DURATION.fade);
  const reduce = useReduceMotion();
  return (
    <AnimatePresence>
      {on && (
        <motion.video
          key="glow"
          src={`${LINGER}/${skin ? "skin-linger" : "linger"}.webm`}
          autoPlay={!reduce}
          loop
          muted
          playsInline
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className="pointer-events-none absolute z-10 max-w-none"
          // The film's outermost pixels aren't quite clear.
          style={{ ...style, clipPath: "inset(3px)" }}
        />
      )}
    </AnimatePresence>
  );
}

const tipOf = (item: Collected, gem?: string | null) => (
  <ItemTip
    item={{
      ...item,
      gem,
      limited: !item.owned && !item.available,
      price: item.sold ? item.price : undefined,
      forms: item.forms && !item.forms.tiered ? item.forms : undefined,
    }}
  />
);

const SKIN_BORDERS = `${ART}/skins-viewer/borders`;
/** The client cuts the art to the frame's notched outline. */
const SKIN_CLIP =
  "polygon(12px 2px,3px 12px,3px 36px,5px 38px,5px 159px,3px 162px,4px 171px,0 173px,0 184px,11px 193px,117px 193px,130px 184px,130px 173px,126px 171px,126px 162px,125px 159px,125px 38px,128px 36px,128px 12px,118px 2px,70px 2px,65px 8px,60px 2px)";
const SKIN_BORDER = ["normal", "normal", "epic", "legendary", "mythic", "ultimate", "exalted", "transcendent"];

/** A skin's card: loading art in its tier's frame, a film while pointed at, a lock when it can be bought. */
function SkinTile({ item, fresh, starred, onStar, onOpen }: { item: Collected; fresh: boolean; starred: boolean; onStar: () => void; onOpen: () => void }) {
  const [over, setOver] = useState(false);
  const { glow, see } = useGlow(`skins:${item.id}`, fresh);
  const reduce = useReduceMotion();
  const tier = item.rarity ? SKIN_BORDER[item.rarity]! : "normal";
  // Transcendent frames come one per form.
  const frame = `${SKIN_BORDERS}/borders_${tier}${tier === "transcendent" ? `_${item.forms?.tiered ? Math.max(0, item.forms.owned - 1) : 0}` : ""}.png`;
  const gem = item.rarity > 1 ? TIERS[item.rarity]!.gem : null;
  return (
    <HoverTip side="right" delay={150} tip={tipOf(item, gem)} className="group relative block h-[224px] w-[154px] shrink-0">
      <button
        type="button"
        data-sound="gridClick"
        aria-label={item.name}
        onClick={onOpen}
        onMouseEnter={() => (setOver(true), see())}
        onMouseLeave={() => setOver(false)}
        className="absolute left-[10px] top-[5px] block h-[194px] w-[134px]"
      >
        <span
          className={`relative block h-full w-full overflow-hidden transition-opacity duration-150 group-hover:opacity-100 ${item.owned ? "opacity-80" : "border border-grey-3 opacity-60"}`}
          style={item.owned ? { clipPath: SKIN_CLIP } : undefined}
        >
          <GameImage src={item.image} alt="" className="h-full w-full object-cover object-[center_20%]" />
          {item.video && over && !reduce && <video src={item.video} autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover" />}
        </span>
        {item.owned && <img src={frame} alt="" draggable={false} className="pointer-events-none absolute left-0 top-[-5px] w-full max-w-none" />}
        {item.owned && gem && <img src={gem} alt="" className="pointer-events-none absolute bottom-[-10px] left-1/2 h-[24px] w-[26px] -translate-x-1/2 object-contain" />}
        <Glow on={glow} skin style={{ left: -20, top: -29, width: 174 }} />
      </button>
      <FavoriteStar on={starred} onToggle={onStar} className="left-[16px] top-[18px]" />
      {item.forms && !item.forms.tiered && (
        <span
          className={`pointer-events-none absolute left-[48px] top-[-4px] z-10 flex w-[58px] items-center justify-center rounded-[3px] border bg-hex-black text-[12px] leading-[18px] ${item.forms.owned ? "border-gold-4 text-gold-2" : "border-grey-3 text-grey-2"}`}
        >
          <img src={`${ART}/item-element/tripple-mask-${item.forms.owned ? "gold" : "grey"}.png`} alt="" className="mr-[5px] h-[14px] w-[20px] object-contain" />
          {item.forms.owned}/{item.forms.total}
        </span>
      )}
      {!item.owned && item.sold && <LockButton className="left-[62px] top-[176px]" size={30} label={t("Unlock {name}", { name: item.name })} onClick={() => buy("skins", item)} />}
    </HoverTip>
  );
}

/** One thing: its picture, the rarity's frame with its gem, or a lock when it isn't yours. */
function CollectibleTile({ tab, item, fresh, on, picked, onPick }: { tab: CollectibleTab; item: Collected; fresh: boolean; on: boolean; picked: boolean; onPick?: (id: number) => void }) {
  const spec = SPEC[tab];
  const finisher = tab === "finishers";
  const tier = TIERS[item.rarity]!;
  const pickable = item.owned && !!onPick;
  const buyable = !item.owned && !!item.sold;
  const [x, y, w, h] = spec.box;
  const [fx, fy, fw, fh] = spec.frame;
  const frame = finisher
    ? `${ART}/finisher/borders/${item.rarity ? "exalted" : "base"}_${picked ? "selected" : on ? "equipped" : "normal"}.png`
    : item.owned
      ? `${ART}/item-element/borders/border-${tier.frame}-${picked ? "selected" : on ? "current" : "gradient"}.svg`
      : null;
  const gem = tab === "icons" ? tier.small : finisher ? 26 : tab === "chromas" ? Math.max(28, tier.large) : tier.large;
  const { glow, see } = useGlow(`${tab}:${item.id}`, fresh);
  return (
    <HoverTip side="right" delay={150} tip={tipOf(item, tier.gem)} className="block shrink-0" style={{ width: spec.cell[0], height: spec.cell[1] }}>
    <button
      type="button"
      data-sound={pickable ? "gridClick" : buyable ? undefined : "none"}
      aria-label={item.name}
      onMouseEnter={see}
      aria-pressed={pickable ? picked : undefined}
      onClick={() => (pickable ? onPick!(item.id) : buyable ? buy(tab, item) : undefined)}
      className={`group relative block shrink-0 ${pickable || buyable ? "" : "cursor-default"}`}
      style={{ width: spec.cell[0], height: spec.cell[1] }}
    >
      <span
        className={`absolute flex items-center justify-center overflow-hidden bg-cover bg-center transition-opacity duration-150 group-hover:opacity-100 ${
          on || picked ? "opacity-100" : item.owned ? "opacity-80" : "opacity-60"
        } ${item.owned || finisher ? "" : "border border-grey-3"}`}
        style={{
          left: x,
          top: y,
          width: w,
          height: h,
          backgroundImage: finisher ? undefined : `url(${ART}/summoner-rift-background.jpg)`,
          // The frames' corners are cut; the picture stays inside them.
          clipPath: item.owned || finisher ? "polygon(8% 1%, 92% 1%, 99% 7%, 99% 94%, 92% 99%, 8% 99%, 1% 94%, 1% 7%)" : undefined,
        }}
      >
        <span className="flex w-full items-center justify-center" style={{ height: spec.art }}>
          <GameImage src={item.image} alt={item.name} className="max-h-full max-w-full object-contain" />
        </span>
      </span>
      {frame && <span aria-hidden className="pointer-events-none absolute bg-contain bg-center bg-no-repeat" style={{ left: fx, top: fy, width: fw, height: fh, backgroundImage: `url(${frame})` }} />}
      {tier.gem && (item.owned || finisher) && (
        <img
          src={finisher ? `${ART}/finisher/gems/exalted.png` : tier.gem}
          alt=""
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 object-contain"
          style={{ width: gem, height: gem, left: x + w / 2, top: fy + fh - (tab === "icons" ? 5 : tab === "chromas" ? 14 : 9) }}
        />
      )}
      {buyable && (
        <span
          aria-hidden
          className="pointer-events-none absolute -translate-x-1/2 bg-contain bg-center bg-no-repeat"
          style={{ width: spec.lock, height: spec.lock, left: x + w / 2, top: y + h - spec.lock - (finisher ? 13 : 4), backgroundImage: `url(${ART}/purchase/icon-lock.png)` }}
        />
      )}
      <Glow on={glow} style={{ left: x - w * 0.15, top: y - h * 0.15, width: w * 1.3 }} />
    </button>
    </HoverTip>
  );
}

/* ---------------------------------------------------------------- */
/* What each tab shows                                               */
/* ---------------------------------------------------------------- */

interface IconInfo {
  id: number;
  title: string;
  imagePath?: string;
  yearReleased?: number;
  isLegacy?: boolean;
  esportsTeam?: string;
  esportsEvent?: string;
  rarities?: { region: string; rarity: number }[];
  disabledRegions?: string[];
}

interface SkinForm {
  id: number;
  name: string;
  description?: string;
  loadScreenPath?: string;
  uncenteredSplashPath?: string;
  collectionSplashVideoPath?: string | null;
  collectionCardHoverVideoPath?: string | null;
}
/** A skin in the client's game data (skins.json). */
export interface SkinRow {
  id: number;
  name: string;
  rarity: string;
  isLegacy?: boolean;
  loadScreenPath?: string;
  collectionCardHoverVideoPath?: string | null;
  skinLines?: { id: number }[] | null;
  chromas?: ChromaInfo[] | null;
  description?: string;
  featuresText?: string | null;
  tilePath?: string;
  uncenteredSplashPath?: string;
  collectionSplashVideoPath?: string | null;
  questSkinInfo?: { name?: string; productType?: string | null; collectionDescription?: string; tilePath?: string; tiers?: SkinForm[] } | null;
}

/** Champion ids, the best mastered first. */
function useMasteryOrder(): number[] {
  const { data: mastery } = useLcuQuery<{ championId: number; championLevel: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  return useMemo(() => [...(mastery ?? [])].sort((a, b) => b.championLevel - a.championLevel || b.championPoints - a.championPoints).map((m) => m.championId), [mastery]);
}

export function SkinsTab({ onOpenChromas }: { onOpenChromas: () => void }) {
  // The skin in the viewer.
  const [viewed, setViewed] = useState<number | null>(null);
  const champsOwned = useOwned("CHAMPION");
  const skinsQ = useAllSkins();
  const owned = useOwned("CHAMPION_SKIN");
  const store = useCatalog("CHAMPION_SKIN", "SKIN");
  const champions = useChampions();
  const { data: catalog, error } = useGameData<Record<string, SkinRow>>("skins.json");
  const { data: lines } = useGameData<{ id: number; name: string }[]>("skinlines.json");
  const { data: universes } = useGameData<{ name: string; description: string; skinSets: number[] }[]>("universes.json");
  const order = useMasteryOrder();
  const items = useMemo<Collected[] | null>(() => {
    if (!skinsQ.data || !catalog || !lines || !universes || !champions || !owned.data) return null;
    const lineName = new Map(lines.map((l) => [l.id, l.name]));
    const world = new Map(universes.filter((u) => u.name).flatMap((u) => u.skinSets.map((id) => [id, { name: u.name, description: u.description }] as const)));
    // The skin list leaves out skins of champions you don't own; the inventory has every skin you own.
    const listed = new Map(skinsQ.data.filter((s) => !s.isBase).map((s) => [s.id, s]));
    const ids = new Set([...listed.keys(), ...owned.map.keys()]);
    return [...ids]
      .filter((id) => id < 1_000_000 && id % 1000 !== 0 && catalog[String(id)])
      .map((id) => {
        const info = catalog[String(id)]!;
        const s = store.of(id);
        const quest = info.questSkinInfo;
        const tiers = quest?.tiers ?? [];
        const tiered = quest?.productType === "kTieredSkin";
        const mine = owned.map.has(id) || !!listed.get(id)?.ownership.owned;
        const have = tiers.filter((x) => (x.id === id ? mine : owned.map.has(x.id)));
        // A skin that grows shows as the furthest form you have.
        const shown = tiered ? (have[have.length - 1] ?? info) : info;
        const champion = champions.get(Math.floor(id / 1000));
        return {
          id,
          name: tiered ? shown.name : (quest?.name ?? info.name),
          image: lcuAssetUrl(shown.loadScreenPath) ?? lcuAssetUrl(info.loadScreenPath),
          video: lcuAssetUrl(shown.collectionCardHoverVideoPath),
          owned: mine,
          bought: owned.map.get(id) ?? 0,
          released: s.released,
          year: yearOf(s.released),
          available: mine || s.available,
          sold: s.sold,
          price: s.price,
          regular: s.regular,
          rarity: RARITY_RANK[info.rarity] ?? 0,
          legacy: info.isLegacy,
          chromas: !!info.chromas?.length,
          forms: tiers.length ? { owned: have.length, total: tiers.length, tiered } : undefined,
          set: (info.skinLines?.[0] && lineName.get(info.skinLines[0].id)) || undefined,
          universe: info.skinLines?.length ? world.get(info.skinLines[info.skinLines.length - 1]!.id) : undefined,
          champion: champion && { id: champion.id, name: champion.name },
        };
      });
  }, [skinsQ.data, catalog, lines, universes, champions, owned.data, owned.map, store]);
  const chromaCount = useMemo(() => {
    const all = new Set(Object.values(catalog ?? {}).flatMap((s) => (s.chromas ?? []).map((c) => c.id)));
    return [...owned.map.keys()].filter((id) => all.has(id)).length;
  }, [catalog, owned.map]);
  const close = useCallback(() => setViewed(null), []);
  const listed = useMemo(() => new Map((skinsQ.data ?? []).map((x) => [x.id, x])), [skinsQ.data]);
  const stateOf = useCallback(
    (id: number): SkinState => {
      if (id % 1000 === 0) {
        const has = !!listed.get(id)?.ownership.owned || champsOwned.map.has(id / 1000);
        return { owned: has, bought: champsOwned.map.get(id / 1000) ?? 0, sold: !has, available: true };
      }
      const s = store.of(id);
      const has = owned.map.has(id) || !!listed.get(id)?.ownership.owned;
      return { owned: has, bought: owned.map.get(id) ?? 0, sold: s.sold, available: has || s.available };
    },
    [store, owned.map, listed, champsOwned.map],
  );
  return (
    <>
      <GroupedTab
        tab="skins"
        items={items}
        storeReady={store.ready}
        error={skinsQ.error ?? owned.error ?? error}
        champions={order}
        onOpen={(i) => setViewed(i.id)}
        extra={<CountButton icon={CHROMA_ICON} value={chromaCount} title={t("Show the chromas")} onClick={onOpenChromas} />}
      />
      <AnimatePresence>
        {viewed !== null && catalog && lines && (
          <SkinViewer
            key="viewer"
            id={viewed}
            onSkin={setViewed}
            onClose={close}
            catalog={catalog}
            lines={lines}
            gem={(r) => ((RARITY_RANK[r] ?? 0) > 1 ? TIERS[RARITY_RANK[r]!]!.gem : null)}
            stateOf={stateOf}
          />
        )}
      </AnimatePresence>
    </>
  );
}

export function IconsTab() {
  const { data: catalog, error } = useGameData<IconInfo[]>("summoner-icons.json");
  const { data: sets } = useGameData<{ displayName: string; hidden: boolean; icons: number[] }[]>("summoner-icon-sets.json");
  const owned = useOwned("SUMMONER_ICON");
  const store = useCatalog("SUMMONER_ICON", "SUMMONERICON");
  const { data: me } = useLcuQuery<{ profileIconId: number }>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const items = useMemo<Collected[] | null>(() => {
    if (!catalog || !sets || !owned.data) return null;
    const setOf = new Map(sets.flatMap((s) => s.icons.map((id) => [id, s] as const)));
    return catalog
      // 1669 is left out by the client too.
      .filter((i) => i.id >= 0 && i.id !== 1669 && i.imagePath && !i.disabledRegions?.includes("riot"))
      .map((i) => {
        const s = store.of(i.id);
        const set = setOf.get(i.id);
        // The starter icons are everyone's.
        const mine = owned.map.has(i.id) || i.id <= 28;
        return {
          id: i.id,
          name: i.title,
          image: profileIconUrl(i.id),
          owned: mine,
          bought: owned.map.get(i.id) ?? 0,
          released: s.released,
          year: i.yearReleased ?? 0,
          available: mine || s.available,
          sold: s.sold,
          price: s.price,
          regular: s.regular,
          rarity: rarityOf(i.rarities),
          legacy: i.isLegacy,
          set: set?.displayName,
          esports: set?.hidden,
          event: i.esportsEvent,
          team: i.esportsTeam,
        };
      });
  }, [catalog, sets, owned.data, owned.map, store]);
  return (
    <GroupedTab
      tab="icons"
      items={items}
      storeReady={store.ready}
      error={owned.error ?? error}
      current={me?.profileIconId}
      onSave={async (i) => {
        await applyIcon(i.id);
        notify.success(t("Icon changed"));
      }}
    />
  );
}

export function WardsTab() {
  const { data: catalog, error } = useGameData<{ id: number; name: string; wardImagePath?: string; isLegacy?: boolean; rarities?: { region: string; rarity: number }[] }[]>("ward-skins.json");
  const { data: sets } = useGameData<{ displayName: string; wards: number[] }[]>("ward-skin-sets.json");
  const owned = useOwned("WARD_SKIN");
  const store = useCatalog("WARD_SKIN", "WARDSKIN");
  const items = useMemo<Collected[] | null>(() => {
    if (!catalog || !sets || !owned.data) return null;
    const setOf = new Map(sets.flatMap((s) => s.wards.map((id) => [id, s.displayName] as const)));
    return catalog.map((w) => {
      const s = store.of(w.id);
      // The default ward (id 0) is everyone's; the client counts it.
      const mine = w.id === 0 || owned.map.has(w.id);
      return {
        id: w.id,
        name: w.name,
        image: lcuAssetUrl(w.wardImagePath),
        owned: mine,
        // Its date is the account's last sign-in, not a purchase: it stands under "Others", as in the client.
        bought: w.id === 0 ? 0 : (owned.map.get(w.id) ?? 0),
        released: s.released,
        year: yearOf(s.released),
        available: mine || s.available,
        sold: s.sold,
        price: s.price,
        regular: s.regular,
        rarity: rarityOf(w.rarities),
        legacy: w.isLegacy,
        set: setOf.get(w.id) ?? null,
      };
    });
  }, [catalog, sets, owned.data, owned.map, store]);
  return <GroupedTab tab="wards" items={items} storeReady={store.ready} error={owned.error ?? error} />;
}

interface ChromaSkin {
  id: number;
  name: string;
  skinLines?: { id: number }[] | null;
  chromas?: { id: number; name: string; chromaPath?: string; rarities?: { region: string; rarity: number }[] }[];
}

export function ChromasTab() {
  const { data: skins, error } = useGameData<Record<string, ChromaSkin>>("skins.json");
  const { data: lines } = useGameData<{ id: number; name: string }[]>("skinlines.json");
  const champions = useChampions();
  const owned = useOwned("CHAMPION_SKIN");
  const store = useCatalog("CHAMPION_SKIN", "SKIN");
  const order = useMasteryOrder();
  const items = useMemo<Collected[] | null>(() => {
    if (!skins || !lines || !champions || !owned.data) return null;
    const lineName = new Map(lines.map((l) => [l.id, l.name]));
    return Object.values(skins).flatMap((skin) => {
      const champion = champions.get(Math.floor(skin.id / 1000));
      const line = skin.skinLines?.[skin.skinLines.length - 1];
      return (skin.chromas ?? []).map((c) => {
        const s = store.of(c.id);
        const mine = owned.map.has(c.id);
        return {
          id: c.id,
          name: c.name,
          image: lcuAssetUrl(c.chromaPath),
          owned: mine,
          bought: owned.map.get(c.id) ?? 0,
          released: s.released,
          year: yearOf(s.released),
          available: mine || s.available,
          sold: s.sold,
          price: s.price,
          regular: s.regular,
          rarity: rarityOf(c.rarities),
          set: (line && lineName.get(line.id)) || undefined,
          parent: skin.name,
          champion: champion && { id: champion.id, name: champion.name },
        };
      });
    });
  }, [skins, lines, champions, owned.data, owned.map, store]);
  return <GroupedTab tab="chromas" items={items} storeReady={store.ready} error={owned.error ?? error} champions={order} />;
}

const FINISHER_SLOT = "NEXUS_FINISHER_SLOT";

export function FinishersTab() {
  const { data: catalog, error } = useGameData<{ itemId: number; contentId?: string; translatedName: string; iconPath?: string }[]>("nexusfinishers.json");
  const owned = useOwned("NEXUS_FINISHER");
  const store = useCatalog("NEXUS_FINISHER", null);
  const loadoutQ = useLcuQuery<{ id: string; loadout: Record<string, { itemId: number }> }[]>("/lol-loadouts/v4/loadouts/scope/account");
  const loadout = loadoutQ.data?.[0];
  const items = useMemo<Collected[] | null>(() => {
    if (!catalog || !owned.data) return null;
    // Everyone's own, with the date the client gives it.
    const plain: Collected = { id: 0, name: t("Default finisher"), image: `${ART}/finisher/basefinisher.png`, contentId: "", owned: true, bought: 1721154813000, released: 0, year: 0, available: true, rarity: 0, set: null };
    return [
      plain,
      ...catalog
        .filter((f) => f.itemId > 0)
        .map((f) => {
          const s = store.of(f.itemId);
          const mine = owned.map.has(f.itemId);
          return {
            id: f.itemId,
            name: f.translatedName,
            image: lcuAssetUrl(f.iconPath),
            contentId: f.contentId ?? "",
            owned: mine,
            bought: owned.map.get(f.itemId) ?? 0,
            released: s.released,
            year: yearOf(s.released),
            available: mine || s.listed,
            rarity: EXALTED,
            set: null,
          };
        }),
    ];
  }, [catalog, owned.data, owned.map, store]);
  return (
    <GroupedTab
      tab="finishers"
      items={items}
      storeReady={store.ready}
      error={owned.error ?? error}
      current={loadout && (loadout.loadout[FINISHER_SLOT]?.itemId ?? 0)}
      onSave={async (i) => {
        await lcu.patch(`/lol-loadouts/v4/loadouts/${loadout!.id}`, {
          id: loadout!.id,
          loadout: { [FINISHER_SLOT]: { inventoryType: "NEXUS_FINISHER", itemId: i.id, contentId: i.contentId ?? "" } },
        });
        await loadoutQ.refetch();
        notify.success(t("Finisher changed"));
      }}
    />
  );
}
