// The Collection's Icons, Wards, Chromas and Finishers, laid out like the client's
// (rcp-fe-lol-collections): the framed total with a count per rarity, search, "Show unowned" and
// "Show unavailable", the grouping and its sorts, and headed groups of framed tiles. Icons and
// finishers are put on from here: pick one, then Save. Only the rows in view are drawn, since
// "Show unavailable" lists thousands.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Search } from "lucide-react";
import { motion } from "framer-motion";
import { DURATION, useTransition } from "@/components/motion";
import { Checkbox, GameImage, Select } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, profileIconUrl } from "@/lib/assets";
import { filterItems, GROUP_SORTS, groupItems, layoutRows, sortFor, type CollectibleTab, type GroupBy, type GroupItem, type GroupSort, type ItemGroup } from "@/lib/collectionGroups";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { applyIcon } from "@/lib/profileActions";
import { itemKey, type LootCatalogItem } from "@/lib/store";
import type { LootItem } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";
import { CountButton, LEGACY_ICON, Loading, TotalPanel, useOwned } from "./parts";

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
  icons: { inventory: "SUMMONER_ICON", total: tk("TOTAL OWNED ICONS"), none: tk("No icon matches your search."), cell: [108, 108], cols: 7, head: 48, box: [1, 1, 92, 92], frame: [1, -3, 92, 100], art: 90, lock: 30 },
  wards: { inventory: "WARD_SKIN", total: tk("TOTAL OWNED WARDS"), none: tk("No ward matches your search."), cell: [150, 160], cols: 5, head: 48, box: [12, 12, 125, 121], frame: [12, 6, 123, 137], art: 121, lock: 30 },
  chromas: { inventory: "CHAMPION_SKIN", total: tk("TOTAL OWNED CHROMAS"), none: tk("No chroma matches your search."), cell: [190, 200], cols: 4, head: 48, box: [10, 10, 170, 164], frame: [10, 4, 170, 178], art: 164, lock: 36 },
  finishers: { inventory: "NEXUS_FINISHER", total: tk("TOTAL OWNED FINISHERS"), none: tk("No finisher matches your search."), cell: [190, 200], cols: 4, head: 54, box: [10, 4, 160, 160], frame: [7, 0, 167, 173], art: 160, lock: 30 },
};

interface Collected extends GroupItem {
  image: string | null;
  legacy?: boolean;
  contentId?: string;
  /** Sold in the Store now: a click opens it there. */
  sold?: boolean;
}

/** A jump to a rarity's group; a new object for each press. */
type Jump = { tier: number } | null;

/** The rarity for our region. */
const rarityOf = (list: { region: string; rarity: number }[] | undefined) => list?.find((r) => r.region === "riot")?.rarity ?? 0;

type CatalogRow = Omit<LootCatalogItem, "bundled"> & { bundled?: { items?: { inventoryType: string; itemId: number }[] } | null };

/** What the Store, its bundles and loot say about an inventory type: prices, release dates, what can still be had. */
function useCatalog(type: string, lootType: string | null) {
  const store = useLcuQuery<CatalogRow[]>(`/lol-store/v1/catalog?inventoryType=["${type}","BUNDLES"]`);
  const loot = useLcuQuery<LootItem[]>(lootType ? "/lol-loot/v1/loot-items" : null);
  const ready = !!store.data || !!store.error;
  return useMemo(() => {
    const rows = new Map<number, { released: number; sold: boolean }>();
    const bundled = new Set<number>();
    for (const r of store.data ?? []) {
      if (!r.active) continue;
      if (r.inventoryType === type) rows.set(r.itemId, { released: r.releaseDate ? Date.parse(r.releaseDate) || 0 : 0, sold: !!r.prices?.some((p) => p.cost > 0) });
      else for (const i of r.bundled?.items ?? []) if (i.inventoryType === type) bundled.add(i.itemId);
    }
    const craftable = new Set((loot.data ?? []).filter((l) => l.type === lootType && !l.tags?.includes("norerolloutput")).map((l) => l.storeItemId ?? -1));
    return {
      ready,
      of(id: number) {
        const row = rows.get(id);
        return { released: row?.released ?? 0, sold: !!row?.sold, listed: !!row, available: !!row?.sold || bundled.has(id) || craftable.has(id) };
      },
    };
  }, [store.data, loot.data, type, lootType, ready]);
}

const yearOf = (ms: number) => (ms ? new Date(ms).getFullYear() : 0);

/** Opens an item's purchase window in the Store. */
function openInStore(tab: CollectibleTab, id: number) {
  const nav = useNav.getState();
  nav.go("store");
  nav.setView("storeTab", tab === "chromas" ? "SKINS" : "ACCESSORIES", false);
  nav.setView("storeItem", itemKey(SPEC[tab].inventory, id), false);
}

/* ---------------------------------------------------------------- */
/* The tab                                                           */
/* ---------------------------------------------------------------- */

function GroupedTab({
  tab,
  items,
  error,
  champions,
  current,
  onSave,
}: {
  tab: CollectibleTab;
  items: Collected[] | null;
  error?: string | null;
  /** Champion ids by mastery, for the chromas. */
  champions?: number[];
  /** Icons and finishers: the one that is on, and putting another on. */
  current?: number;
  onSave?: (item: Collected) => Promise<void>;
}) {
  const spec = SPEC[tab];
  const [query, setQuery] = useSessionState(`collection.${tab}.query`, "");
  const [by, setBy] = useSessionState<GroupBy>(`collection.${tab}.group`, "all");
  const [wantedSort, setSort] = useSessionState<string>(`collection.${tab}.sort`, GROUP_SORTS[tab].all![0]!);
  const [unowned, setUnowned] = useSessionState(`collection.${tab}.unowned`, false);
  const [unavailable, setUnavailable] = useSessionState(`collection.${tab}.unavailable`, false);
  const [picked, setPicked] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [jump, setJump] = useState<Jump>(null);
  const jumped = useRef<Jump>(null);
  const sort = sortFor(tab, by, wantedSort);
  // "My collection" is only what you own; the client hides both boxes there.
  const showUnowned = by !== "mine" && unowned;
  const showUnavailable = showUnowned && unavailable;

  const groups = useMemo<ItemGroup<Collected>[] | null>(
    () =>
      items &&
      groupItems(
        filterItems(items, query, showUnowned, showUnavailable, localeTag()),
        by,
        sort,
        {
          purchased: (year) => t("Purchase date {year}", { year }),
          released: (year) => t("Release date {year}", { year }),
          others: t("Others"),
          tier: (r) => t(TIERS[r]!.label),
          locale: localeTag(),
        },
        champions,
      ),
    [items, query, showUnowned, showUnavailable, by, sort, champions],
  );
  const tiers = useMemo(() => {
    const m = new Map<number, number>();
    for (const i of items ?? []) if (i.rarity) m.set(i.rarity, (m.get(i.rarity) ?? 0) + Number(i.owned));
    return [...m].sort((a, b) => b[0] - a[0]);
  }, [items]);
  if (!items || !groups) return <Loading error={error} />;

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
    <div className="flex h-[calc(100vh-168px)] min-h-[470px] gap-[32px]">
      <aside className="ml-[9px] flex w-[190px] shrink-0 flex-col gap-[14px] overflow-y-auto pb-[4px] pt-[6px]">
        <TotalPanel value={items.filter((i) => i.owned).length} label={t(spec.total)}>
          <div className="mt-[14px] flex flex-wrap justify-center">
            {tiers.map(([r, n]) => (
              <div key={r} className="flex w-1/6 justify-center">
                <CountButton
                  icon={TIERS[r]!.gem!}
                  value={n}
                  title={t(TIERS[r]!.label)}
                  onClick={() => {
                    // As in the client: to this rarity's group.
                    setBy("tier");
                    setSort("tier");
                    setJump({ tier: r });
                  }}
                />
              </div>
            ))}
          </div>
          {(tab === "icons" || tab === "wards") && (
            <div className="mt-[14px] flex justify-center border-t border-[#3c3c41] pt-[12px]">
              <CountButton icon={LEGACY_ICON} value={items.filter((i) => i.owned && i.legacy).length} title={t("Legacy")} />
            </div>
          )}
        </TotalPanel>
        <div className="relative">
          <Search size={12} className="absolute left-[9px] top-1/2 -translate-y-1/2 text-gold-1" />
          <input className="lol-input h-[30px] border-gold-5 pl-[26px] text-[12px]" placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {/* The boxes keep their place, so the pickers under them don't move. */}
        <div className={`flex h-[50px] shrink-0 flex-col justify-center gap-[12px] transition-opacity duration-150 ${by === "mine" ? "invisible opacity-0" : ""}`}>
          <Checkbox checked={unowned} onChange={setUnowned} label={t("Show unowned")} />
          <div className={`transition-opacity duration-150 ${unowned ? "" : "pointer-events-none opacity-40"}`}>
            <Checkbox checked={unowned && unavailable} onChange={(v) => unowned && setUnavailable(v)} label={t("Show unavailable")} />
          </div>
        </div>
        <Select
          size="sm"
          className="w-full"
          buttonClassName="border-gold-5 bg-[#1e2328]"
          aria-label={t("Group by")}
          value={by}
          onChange={(v) => {
            setBy(v as GroupBy);
            setSort(GROUP_SORTS[tab][v as GroupBy]![0]!);
          }}
          options={(Object.keys(GROUP_SORTS[tab]) as GroupBy[]).map((g) => ({ value: g, label: t(GROUP_LABEL[g]) }))}
        />
        <Select
          size="sm"
          className="w-full"
          buttonClassName="border-gold-5 bg-[#1e2328]"
          aria-label={t("Sort")}
          value={sort}
          onChange={setSort}
          options={(GROUP_SORTS[tab][by] ?? []).map((s) => ({ value: s, label: t(SORT_LABEL[s]) }))}
        />
      </aside>
      <div className="relative min-h-0 min-w-0 flex-1">
        {groups.length === 0 ? (
          <div className="flex h-full items-center justify-center px-[40px] text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.025em] text-[#f0e6d2]">{t(spec.none)}</div>
        ) : (
          <GroupedGrid
            // New groups start at the top and fade in as one.
            key={`${by}/${sort}/${showUnowned}/${showUnavailable}`}
            tab={tab}
            groups={groups}
            by={by}
            counts={showUnowned && (by === "set" || by === "tier" || by === "champion")}
            totals={showUnavailable}
            current={current}
            picked={picked}
            onPick={onSave ? setPicked : undefined}
            jump={jump}
            jumped={jumped}
          />
        )}
        {onSave && (
          <button type="button" className="lol-btn absolute right-[25px] top-0 z-10 h-[32px] min-w-[112px]" disabled={!canSave} onClick={() => void save()}>
            {t("Save")}
          </button>
        )}
      </div>
    </div>
  );
}

/** The scrolling groups; draws only the rows in view. */
function GroupedGrid({
  tab,
  groups,
  by,
  counts,
  totals,
  current,
  picked,
  onPick,
  jump,
  jumped,
}: {
  tab: CollectibleTab;
  groups: ItemGroup<Collected>[];
  by: GroupBy;
  counts: boolean;
  totals: boolean;
  current?: number;
  picked: number | null;
  onPick?: (id: number) => void;
  jump: Jump;
  /** The last jump made, so a new grid doesn't make it again. */
  jumped: MutableRefObject<Jump>;
}) {
  const spec = SPEC[tab];
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800 });
  const { rows, height } = useMemo(() => layoutRows(groups, spec.cols, spec.cell[1], spec.head), [groups, spec]);
  const fade = useTransition(DURATION.fade);
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    // Whole steps, so scrolling doesn't draw again at every pixel.
    const top = Math.floor(el.scrollTop / 80) * 80;
    setView((v) => (v.top === top && v.height === el.clientHeight ? v : { top, height: el.clientHeight }));
  }, []);
  useLayoutEffect(() => {
    measure();
    const seen = new ResizeObserver(measure);
    if (box.current) seen.observe(box.current);
    return () => seen.disconnect();
  }, [measure]);
  // A rarity button: its group to the top.
  useEffect(() => {
    if (!jump || jumped.current === jump || by !== "tier" || !box.current) return;
    jumped.current = jump;
    box.current.scrollTop = rows.find((r) => r.kind === "head" && r.group.tier === jump.tier)?.top ?? 0;
    measure();
  }, [jump, jumped, by, rows, measure]);
  const drawn = rows.filter((r) => r.top + r.height > view.top - 240 && r.top < view.top + view.height + 320);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="h-full">
      <div
        ref={box}
        data-keep-scroll="collection"
        onScroll={measure}
        className="h-full overflow-y-auto overflow-x-hidden"
        style={{ scrollbarGutter: "stable", maskImage: "linear-gradient(180deg, transparent 0, #000 1%, #000 99%, transparent)" }}
      >
        <div className="relative" style={{ height }}>
          {drawn.map((r) =>
            r.kind === "head" ? (
              <div key={`h:${r.group.key}`} className="absolute left-0 w-[753px] max-w-full" style={{ top: r.top, height: r.height }}>
                <GroupHeading group={r.group} first={r.first} counts={counts} totals={totals} foreign={by === "esports" || by === "champion"} />
              </div>
            ) : (
              <div key={`r:${r.key}`} className="absolute left-0 flex" style={{ top: r.top, height: r.height }}>
                {r.items.map((i) => (
                  <CollectibleTile key={i.id} tab={tab} item={i} on={current === i.id} picked={picked === i.id} onPick={onPick} />
                ))}
              </div>
            ),
          )}
        </div>
      </div>
    </motion.div>
  );
}

function GroupHeading({ group, first, counts, totals, foreign }: { group: ItemGroup<Collected>; first: boolean; counts: boolean; totals: boolean; foreign: boolean }) {
  // Esports and champion names aren't Turkish words: no "İ" in their capitals.
  const lang = foreign && (group.event || !/\d{4}$/.test(group.title)) ? "en" : undefined;
  const ornament = <img src={`${ART}/grid/esport-event-name-decorator.png`} alt="" className="h-[16px]" />;
  return (
    <>
      {group.major && !first && <div className="mb-[8px] h-px w-full bg-[#1b292a]" />}
      {group.event ? (
        <div className="flex h-[92px] items-center justify-center gap-[12px]">
          {ornament}
          <h3 lang={lang} className="font-display text-[18px] font-bold uppercase leading-[22px] tracking-[0.05em] text-[#f0e6d2]">
            {group.title}
          </h3>
          {ornament}
        </div>
      ) : (
        <div className="flex items-baseline px-[8px] pt-[8px]">
          <h3 lang={lang} className={`truncate font-display font-bold uppercase leading-[22px] text-[#f0e6d2] ${group.major ? "text-[18px] tracking-[0.05em]" : "text-[14px] tracking-[0.075em]"}`}>
            {group.title}
          </h3>
          {counts && (
            <span
              className={`shrink-0 bg-gradient-to-b from-[#cdbe91] via-[#c8aa6e] to-[#765c29] bg-clip-text pl-[32px] pr-[4px] font-display font-bold italic tracking-[0.075em] text-transparent ${group.major ? "text-[16px]" : "text-[14px]"}`}
            >
              {group.owned} / {group.available}
              {totals && <span className="pl-[8px]">({group.total})</span>}
            </span>
          )}
        </div>
      )}
    </>
  );
}

/** One thing: its picture, the rarity's frame with its gem, or a lock when it isn't yours. */
function CollectibleTile({ tab, item, on, picked, onPick }: { tab: CollectibleTab; item: Collected; on: boolean; picked: boolean; onPick?: (id: number) => void }) {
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
  const gem = tab === "icons" ? tier.small : finisher ? 26 : tier.large;
  const title = [
    item.name,
    item.bought ? `${t("Purchase date:")} ${new Date(item.bought).toLocaleDateString(localeTag())}` : "",
    item.available ? "" : t("No longer available"),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      data-sound={pickable ? "gridClick" : buyable ? undefined : "none"}
      title={title}
      aria-pressed={pickable ? picked : undefined}
      onClick={() => (pickable ? onPick!(item.id) : buyable ? openInStore(tab, item.id) : undefined)}
      className={`group relative block shrink-0 ${pickable || buyable ? "" : "cursor-default"}`}
      style={{ width: spec.cell[0], height: spec.cell[1] }}
    >
      <span
        className={`absolute flex items-center justify-center overflow-hidden bg-cover bg-center transition-opacity duration-150 group-hover:opacity-100 ${
          on || picked ? "opacity-100" : item.owned ? "opacity-80" : "opacity-60"
        } ${item.owned || finisher ? "" : "border border-[#3c3c41]"}`}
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
          style={{ width: gem, height: gem, left: x + w / 2, top: fy + fh - (tab === "icons" ? 5 : 9) }}
        />
      )}
      {!item.owned && (
        <span
          aria-hidden
          className="pointer-events-none absolute -translate-x-1/2 bg-contain bg-center bg-no-repeat"
          style={{ width: spec.lock, height: spec.lock, left: x + w / 2, top: y + h - spec.lock - (finisher ? 13 : 4), backgroundImage: `url(${ART}/purchase/icon-lock.png)` }}
        />
      )}
    </button>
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

export function IconsTab() {
  const { data: catalog, error } = useGameData<IconInfo[]>("summoner-icons.json");
  const { data: sets } = useGameData<{ displayName: string; hidden: boolean; icons: number[] }[]>("summoner-icon-sets.json");
  const owned = useOwned("SUMMONER_ICON");
  const store = useCatalog("SUMMONER_ICON", "SUMMONERICON");
  const { data: me } = useLcuQuery<{ profileIconId: number }>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const items = useMemo<Collected[] | null>(() => {
    if (!catalog || !sets || !owned.data || !store.ready) return null;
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
    if (!catalog || !sets || !owned.data || !store.ready) return null;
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
        bought: owned.map.get(w.id) ?? 0,
        released: s.released,
        year: yearOf(s.released),
        available: mine || s.available,
        sold: s.sold,
        rarity: rarityOf(w.rarities),
        legacy: w.isLegacy,
        set: setOf.get(w.id) ?? null,
      };
    });
  }, [catalog, sets, owned.data, owned.map, store]);
  return <GroupedTab tab="wards" items={items} error={owned.error ?? error} />;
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
  const { data: mastery } = useLcuQuery<{ championId: number; championLevel: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const order = useMemo(() => [...(mastery ?? [])].sort((a, b) => b.championLevel - a.championLevel || b.championPoints - a.championPoints).map((m) => m.championId), [mastery]);
  const items = useMemo<Collected[] | null>(() => {
    if (!skins || !lines || !champions || !owned.data || !store.ready) return null;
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
          rarity: rarityOf(c.rarities),
          set: (line && lineName.get(line.id)) || undefined,
          parent: skin.name,
          champion: champion && { id: champion.id, name: champion.name },
        };
      });
    });
  }, [skins, lines, champions, owned.data, owned.map, store]);
  return <GroupedTab tab="chromas" items={items} error={owned.error ?? error} champions={order} />;
}

const FINISHER_SLOT = "NEXUS_FINISHER_SLOT";

export function FinishersTab() {
  const { data: catalog, error } = useGameData<{ itemId: number; contentId?: string; translatedName: string; iconPath?: string }[]>("nexusfinishers.json");
  const owned = useOwned("NEXUS_FINISHER");
  const store = useCatalog("NEXUS_FINISHER", null);
  const loadoutQ = useLcuQuery<{ id: string; loadout: Record<string, { itemId: number }> }[]>("/lol-loadouts/v4/loadouts/scope/account");
  const loadout = loadoutQ.data?.[0];
  const items = useMemo<Collected[] | null>(() => {
    if (!catalog || !owned.data || !store.ready) return null;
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
