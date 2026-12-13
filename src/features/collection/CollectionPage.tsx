// Collection, laid out like the client's. The sub-tab row (shell/CollectionSubNav)
// picks the tab; each tab has the client's framed total on the left (with the
// rarity and legacy counts), search, the "My collection" and sort pickers, and
// the grid on the right, grouped by purchase year when sorted by purchase date.
// Emotes add the emote wheel, which can be changed here
// (PATCH /lol-loadouts/v4/loadouts/{id}, account scope); Spells shows the
// summoner spells. Runes and Items are pages of their own.
import { useMemo, useState, type ReactNode } from "react";
import { RotateCcw, Save, Search, Trash2 } from "lucide-react";
import { motion } from "framer-motion";
import { RequiresClient } from "@/components/league";
import { GameImage, InlineError, PageHeader, Select, Spinner } from "@/components/ui";
import { useAllSkins } from "@/components/pickers";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, profileIconUrl } from "@/lib/assets";
import { errorMessage, formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import type { InventoryItem } from "@/lib/types";
import { useNavState } from "@/stores/navigation";
import { openChampion, openSkin } from "@/lib/links";
import { notify } from "@/stores/notifications";
import { useEmoteWheels } from "@/stores/emoteWheels";
import { localeTag, t, tk } from "@/i18n";
import { DURATION, FadeSwitch, useTransition } from "@/components/motion";
import { useSessionState } from "@/stores/sessionState";
import { collectionTabOf } from "./collectionTabs";

type Sort = "alpha" | "purchase" | "rarity";

/** One thing in a grid. */
interface Collectible {
  id: number;
  name: string;
  image: string | null;
  owned: boolean;
  /** When it was bought (ms), if known. */
  bought: number;
  /** Rarity order for "Rarity ▼" (higher is rarer). */
  rarity?: number;
  /** The client's rarity gem drawn at the tile's foot. */
  gem?: string;
}

/** "20260728T140000.000Z" → ms (0 when unknown). */
function riotDate(s: string | undefined): number {
  const m = s?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : 0;
}

/**
 * Items of one inventory type you can use, with their purchase dates. Like the
 * client this counts what the inventory marks "owned: false" but gives you
 * anyway (the starter icons 0–29, free emotes); only rentals are left out.
 */
function useOwned(type: string) {
  const q = useLcuQuery<InventoryItem[]>(`/lol-inventory/v2/inventory/${type}`);
  const map = useMemo(() => new Map((q.data ?? []).filter((i) => i.owned || !i.rental).map((i) => [i.itemId, riotDate(i.purchaseDate)])), [q.data]);
  return { ...q, map };
}

/**
 * Ids the client lists in a collection: what the store sells (catalog items
 * with a price) plus what you own. Game data alone has thousands of emotes and
 * icons that were never sold (event, TFT, test), which the client doesn't count.
 */
function useListed(type: string, owned: Map<number, number>) {
  const q = useLcuQuery<{ itemId: number; prices?: unknown[] }[]>(`/lol-catalog/v1/items/${type}`);
  return useMemo(() => (q.data ? new Set([...q.data.filter((i) => i.prices?.length).map((i) => i.itemId), ...owned.keys()]) : null), [q.data, owned]);
}

/* ---------------------------------------------------------------- */
/* Shared pieces                                                     */
/* ---------------------------------------------------------------- */

const LEGACY_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/skins-viewer/icon-legacy.png";
const CHROMA_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/skins-viewer/icon-chroma.png";

/** A count under the total that filters the grid when clicked (a rarity gem, Legacy, Chromas). */
function CountButton({ icon, value, title, active, onClick }: { icon: string; value: number; title: string; active?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`flex flex-col items-center gap-[5px] px-[3px] py-[3px] transition-colors duration-150 ${
        active ? "bg-gold-6/40 outline outline-1 outline-gold-3" : onClick ? "hover:bg-hex-raised/50" : "cursor-default"
      }`}
    >
      <GameImage src={icon} alt="" className="h-[16px] w-[16px] object-contain" />
      <span className={`text-[11px] leading-none ${active ? "text-gold-1" : "text-grey-1"}`}>{value}</span>
    </button>
  );
}

/**
 * The client's framed total: a gold frame with a notch at the top, the count in
 * a ring ("59 total owned skins"), and under it optional counts (gems, legacy).
 */
function TotalPanel({ value, label, children }: { value: number | string; label: string; children?: ReactNode }) {
  return (
    <div className="relative border border-[#785a28] bg-[#010a13]/60 px-[14px] pb-[14px] pt-[18px] shadow-[inset_0_0_24px_rgba(0,0,0,0.5)]">
      <span className="absolute left-1/2 top-[-5px] h-[9px] w-[9px] -translate-x-1/2 rotate-45 border border-[#785a28] bg-[#010a13]" />
      <div className="mx-auto flex h-[128px] w-[128px] flex-col items-center justify-center rounded-full border-2 border-[#785a28] bg-[#010a13]/80 shadow-[inset_0_0_24px_rgba(200,155,60,0.12)]">
        <div className="font-display text-[34px] font-bold leading-none text-[#c8aa6e]">{typeof value === "number" ? formatNumber(value) : value}</div>
        <div className="mt-[6px] max-w-[96px] text-center font-display text-[10px] font-bold uppercase leading-tight tracking-[0.06em] text-[#a09b8c]">{label}</div>
      </div>
      {children}
    </div>
  );
}

/** Search, then (pushed to the bottom like the client's) "My collection / All" and the sort. */
function Controls({
  query,
  onQuery,
  sort,
  onSort,
  sorts,
  showUnowned,
  onShowUnowned,
  extra,
}: {
  query: string;
  onQuery: (v: string) => void;
  sort: Sort;
  onSort: (v: Sort) => void;
  sorts: Sort[];
  showUnowned: boolean;
  onShowUnowned: (v: boolean) => void;
  extra?: ReactNode;
}) {
  const label: Record<Sort, string> = { alpha: t("Alphabetical ▲"), purchase: t("Purchase date ▼"), rarity: t("Rarity ▼") };
  return (
    <>
      <div className="relative">
        <Search size={12} className="absolute left-[9px] top-1/2 -translate-y-1/2 text-gold-1" />
        <input className="lol-input h-[30px] border-gold-5 pl-[26px] text-[12px]" placeholder={t("Search")} value={query} onChange={(e) => onQuery(e.target.value)} />
      </div>
      <div className="mt-auto flex flex-col gap-[10px] pt-[16px]">
        {extra}
        <Select
          size="sm"
          className="w-full"
          buttonClassName="border-gold-5 bg-[#1e2328]"
          value={showUnowned ? "all" : "mine"}
          onChange={(v) => onShowUnowned(v === "all")}
          options={[
            { value: "mine", label: t("My collection") },
            { value: "all", label: t("All") },
          ]}
        />
        <Select size="sm" className="w-full" buttonClassName="border-gold-5 bg-[#1e2328]" value={sort} onChange={(v) => onSort(v as Sort)} options={sorts.map((s) => ({ value: s, label: label[s] }))} />
      </div>
    </>
  );
}

function useFiltered(items: Collectible[] | null, query: string, sort: Sort, showUnowned: boolean) {
  return useMemo(() => {
    if (!items) return null;
    const q = query.trim().toLocaleLowerCase(localeTag());
    return items
      .filter((i) => (showUnowned || i.owned) && (!q || i.name.toLocaleLowerCase(localeTag()).includes(q)))
      .sort((a, b) =>
        sort === "purchase"
          ? Number(b.owned) - Number(a.owned) || b.bought - a.bought || a.name.localeCompare(b.name, localeTag())
          : sort === "rarity"
            ? (b.rarity ?? 0) - (a.rarity ?? 0) || a.name.localeCompare(b.name, localeTag())
            : a.name.localeCompare(b.name, localeTag()),
      );
  }, [items, query, sort, showUnowned]);
}

const PAGE = 120;

/** Tile sizes measured on the client at 1280×720. */
export interface TileSize {
  w: number;
  h: number;
  /** Art fills the tile (skins, chromas) instead of sitting inside it (icons, wards). */
  cover?: boolean;
  /** Tiles per row, as in the client; tiles stretch to fill the row keeping w:h. */
  cols: number;
}
const TILE = {
  skin: { w: 129, h: 190, cover: true, cols: 5 },
  icon: { w: 91, h: 91, cols: 7 },
  ward: { w: 120, h: 120, cols: 6 },
  chroma: { w: 164, h: 165, cover: true, cols: 4 },
  finisher: { w: 157, h: 157, cover: true, cols: 4 },
  emote: { w: 76, h: 76, cols: 4 },
} satisfies Record<string, TileSize>;

/** Groups for the purchase-date sort: "Purchase date 2026", …, then what isn't owned. */
function groupByYear(items: Collectible[]): { title: string; items: Collectible[] }[] {
  const out: { title: string; items: Collectible[] }[] = [];
  for (const i of items) {
    const title = !i.owned ? t("Not owned") : i.bought ? t("Purchase date {year}", { year: new Date(i.bought).getUTCFullYear() }) : t("Owned");
    const last = out[out.length - 1];
    if (last?.title === title) last.items.push(i);
    else out.push({ title, items: [i] });
  }
  return out;
}

/** One tile: the client's gold frame with a notch on top; the rarity gem at its foot. */
function Tile({ item, size, index, selected, onSelect }: { item: Collectible; size: TileSize; index: number; selected?: boolean; onSelect?: (i: Collectible) => void }) {
  const enter = useTransition(DURATION.fade, { delay: Math.min(index, 24) * 0.015 });
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={enter}
      title={item.name + (item.bought ? ` · ${t("Purchase date:")} ${new Date(item.bought).toLocaleDateString(localeTag())}` : "")}
      onClick={() => onSelect?.(item)}
      style={{ aspectRatio: `${size.w} / ${size.h}` }}
      className={`group relative w-full border bg-[#010a13] transition-[border-color,box-shadow] duration-150 ${
        selected ? "border-gold-1 shadow-[0_0_10px_rgba(200,170,110,0.45)]" : "border-[#785a28]/80 hover:border-gold-2"
      } ${onSelect ? "" : "cursor-default"}`}
    >
      <span className="pointer-events-none absolute left-1/2 top-[-4px] z-10 h-[7px] w-[7px] -translate-x-1/2 rotate-45 border border-[#785a28] bg-[#010a13] transition-colors duration-150 group-hover:border-gold-2" />
      <div className="h-full w-full overflow-hidden">
        <GameImage
          src={item.image}
          alt={item.name}
          className={`h-full w-full transition-transform duration-300 ease-out group-hover:scale-[1.04] ${size.cover ? "object-cover object-[center_20%]" : "object-contain p-[6px]"} ${item.owned ? "" : "opacity-40 grayscale"}`}
        />
      </div>
      {item.gem && <GameImage src={item.gem} alt="" className="absolute bottom-[-8px] left-1/2 z-10 h-[16px] w-[16px] -translate-x-1/2 object-contain" />}
    </motion.button>
  );
}

/** The grid, in year groups when sorted by purchase date (like the client), with "Show more" paging. */
function Grid({
  items,
  size,
  grouped = false,
  selected,
  onSelect,
}: {
  items: Collectible[];
  size: TileSize;
  grouped?: boolean;
  selected?: number | null;
  onSelect?: (i: Collectible) => void;
}) {
  const [shown, setShown] = useState(PAGE);
  if (items.length === 0) return <div className="p-6 text-[13px] text-grey-2">{t("Nothing to show.")}</div>;
  const visible = items.slice(0, shown);
  const groups = grouped ? groupByYear(visible) : [{ title: "", items: visible }];
  let n = 0;
  return (
    <div className="flex flex-col gap-[18px] pb-[12px]">
      {groups.map((g) => (
        <section key={g.title || "all"} className="flex flex-col gap-[14px]">
          {g.title && <h3 className="font-display text-[15px] font-bold uppercase tracking-[0.04em] text-[#f0e6d2]">{g.title}</h3>}
          <div className="grid gap-x-[18px] gap-y-[22px] pt-[4px]" style={{ gridTemplateColumns: `repeat(${size.cols}, minmax(0, ${size.w}px))` }}>
            {g.items.map((i) => (
              <Tile key={i.id} item={i} size={size} index={n++} selected={selected === i.id} onSelect={onSelect} />
            ))}
          </div>
        </section>
      ))}
      {items.length > shown && (
        <div className="flex justify-center py-2">
          <button className="lol-btn-ghost lol-btn-sm" onClick={() => setShown((x) => x + PAGE * 2)}>
            {t("Show more ({n} left)", { n: items.length - shown })}
          </button>
        </div>
      )}
    </div>
  );
}

/** The control column on the left (192px, like the client's) and the grid on the right. */
function CollectionLayout({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-[calc(100vh-168px)] min-h-[470px] gap-[44px]">
      <aside className="flex w-[192px] shrink-0 flex-col gap-[14px] overflow-y-auto pb-[4px] pt-[6px]">{side}</aside>
      <div data-keep-scroll="collection" className="min-h-0 min-w-0 flex-1 overflow-y-auto pr-[10px] pt-[6px]">
        {children}
      </div>
    </div>
  );
}

function Loading({ error }: { error?: string | null }) {
  if (error) return <InlineError message={error} />;
  return (
    <div className="flex h-60 items-center justify-center">
      <Spinner size={26} />
    </div>
  );
}

/** A tab's filters, kept for the session per tab. */
function useTabFilters(id: string, defaultSort: Sort) {
  const [query, setQuery] = useSessionState(`collection.${id}.query`, "");
  const [sort, setSort] = useSessionState<Sort>(`collection.${id}.sort`, defaultSort);
  const [showUnowned, setShowUnowned] = useSessionState(`collection.${id}.unowned`, false);
  return { query, setQuery, sort, setSort, showUnowned, setShowUnowned };
}

/** A simple tab: framed total (plus its counts), controls, grid. */
function SimpleTab({
  id,
  items,
  error,
  totalLabel,
  size,
  counts,
  onSelect,
}: {
  id: string;
  items: Collectible[] | null;
  error?: string | null;
  totalLabel: string;
  size: TileSize;
  counts?: ReactNode;
  onSelect?: (i: Collectible) => void;
}) {
  const f = useTabFilters(id, "purchase");
  const list = useFiltered(items, f.query, f.sort, f.showUnowned);
  if (!items || !list) return <Loading error={error} />;
  return (
    <CollectionLayout
      side={
        <>
          <TotalPanel value={items.filter((i) => i.owned).length} label={totalLabel}>
            {counts && <div className="mt-[14px] flex justify-center gap-[18px] border-t border-[#3c3c41] pt-[12px]">{counts}</div>}
          </TotalPanel>
          <Controls query={f.query} onQuery={f.setQuery} sort={f.sort} onSort={f.setSort} sorts={["purchase", "alpha"]} showUnowned={f.showUnowned} onShowUnowned={f.setShowUnowned} />
        </>
      }
    >
      <Grid items={list} size={size} grouped={f.sort === "purchase"} onSelect={onSelect} />
    </CollectionLayout>
  );
}

/* ---------------------------------------------------------------- */
/* Tabs                                                              */
/* ---------------------------------------------------------------- */

const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";
const masteryCrestUrl = (level: number) => `${SHARED}/mastery-${Math.max(1, Math.min(10, level))}.png`;
const ROLES = ["assassin", "fighter", "mage", "marksman", "support", "tank"] as const;
const ROLE_LABEL: Record<(typeof ROLES)[number], string> = {
  assassin: tk("Assassins"),
  fighter: tk("Fighters"),
  mage: tk("Mages"),
  marksman: tk("Marksmen"),
  support: tk("Supports"),
  tank: tk("Tanks"),
};

interface ChampionCard {
  id: number;
  name: string;
  owned: boolean;
  bought: number;
  roles: string[];
  art: string | null;
  mastery: number;
}

/**
 * Champions as the client shows them: tall cards with the champion's loading
 * art, the mastery crest and level under it, the name below. The total is the
 * mastery level sum, like the client's "Total mastery level".
 */
function ChampionsTab() {
  const q = useLcuQuery<{ id: number; name: string; ownership: { owned: boolean; rental?: { purchaseDate?: number } } }[]>("/lol-champions/v1/owned-champions-minimal");
  const masteryQ = useLcuQuery<{ championId: number; championLevel: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const { data: summary } = useGameData<{ id: number; roles?: string[] }[]>("champion-summary.json");
  const { data: skins } = useGameData<Record<string, { loadScreenPath?: string }>>("skins.json");
  const f = useTabFilters("champions", "alpha");
  const [role, setRole] = useSessionState<string>("collection.champions.role", "");

  const cards = useMemo<ChampionCard[] | null>(() => {
    if (!q.data) return null;
    const roles = new Map((summary ?? []).map((c) => [c.id, c.roles ?? []]));
    const mastery = new Map((masteryQ.data ?? []).map((m) => [m.championId, m.championLevel]));
    return q.data
      .filter((c) => c.id > 0 && c.id < 1000)
      .map((c) => ({
        id: c.id,
        name: c.name,
        owned: c.ownership.owned,
        bought: c.ownership.rental?.purchaseDate ?? 0,
        roles: roles.get(c.id) ?? [],
        art: lcuAssetUrl(skins?.[String(c.id * 1000)]?.loadScreenPath),
        mastery: mastery.get(c.id) ?? 0,
      }));
  }, [q.data, summary, masteryQ.data, skins]);

  const list = useMemo(() => {
    if (!cards) return null;
    const needle = f.query.trim().toLocaleLowerCase(localeTag());
    return cards
      .filter((c) => (f.showUnowned || c.owned) && (!role || c.roles.includes(role)) && (!needle || c.name.toLocaleLowerCase(localeTag()).includes(needle)))
      .sort((a, b) =>
        f.sort === "purchase" ? Number(b.owned) - Number(a.owned) || b.bought - a.bought : f.sort === "rarity" ? b.mastery - a.mastery || a.name.localeCompare(b.name, localeTag()) : a.name.localeCompare(b.name, localeTag()),
      );
  }, [cards, f.query, f.showUnowned, f.sort, role]);
  const [shown, setShown] = useState(PAGE);

  if (!cards || !list) return <Loading error={q.error} />;
  const totalMastery = (masteryQ.data ?? []).reduce((s, m) => s + m.championLevel, 0);
  const sortLabel: Record<Sort, string> = { alpha: t("Alphabetical ▲"), purchase: t("Purchase date ▼"), rarity: t("Mastery ▼") };
  return (
    <CollectionLayout
      side={
        <>
          <div className="relative border border-[#785a28] bg-[#010a13]/60 px-[14px] py-[18px] text-center shadow-[inset_0_0_24px_rgba(0,0,0,0.5)]">
            <span className="absolute left-1/2 top-[-5px] h-[9px] w-[9px] -translate-x-1/2 rotate-45 border border-[#785a28] bg-[#010a13]" />
            <div className="font-display text-[34px] font-bold leading-none text-[#c8aa6e]">{formatNumber(totalMastery)}</div>
            <div className="mt-[6px] font-display text-[10px] font-bold uppercase tracking-[0.07em] text-[#f0e6d2]">{t("Total mastery level")}</div>
            <div className="mx-auto my-[14px] h-px w-[60%] bg-[#785a28]/60" />
            <div className="font-display text-[28px] font-bold leading-none text-[#c8aa6e]">{formatNumber(cards.filter((c) => c.owned).length)}</div>
            <div className="mt-[6px] font-display text-[10px] font-bold uppercase tracking-[0.07em] text-[#f0e6d2]">{t("total owned champions")}</div>
          </div>
          <div className="relative">
            <Search size={12} className="absolute left-[9px] top-1/2 -translate-y-1/2 text-gold-1" />
            <input className="lol-input h-[30px] border-gold-5 pl-[26px] text-[12px]" placeholder={t("Search")} value={f.query} onChange={(e) => f.setQuery(e.target.value)} />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[12px] text-grey-1">
            <input type="checkbox" checked={f.showUnowned} onChange={(e) => f.setShowUnowned(e.target.checked)} />
            {t("Show unowned")}
          </label>
          <Select
            size="sm"
            className="w-full"
            buttonClassName="border-gold-5 bg-[#1e2328]"
            value={role}
            onChange={setRole}
            options={[{ value: "", label: t("All champions") }, ...ROLES.map((r) => ({ value: r, label: t(ROLE_LABEL[r]) }))]}
          />
          <Select
            size="sm"
            className="w-full"
            buttonClassName="border-gold-5 bg-[#1e2328]"
            value={f.sort}
            onChange={(v) => f.setSort(v as Sort)}
            options={(["alpha", "purchase", "rarity"] as Sort[]).map((s) => ({ value: s, label: sortLabel[s] }))}
          />
        </>
      }
    >
      {list.length === 0 ? (
        <div className="p-6 text-[13px] text-grey-2">{t("Nothing to show.")}</div>
      ) : (
        <div className="flex flex-col pb-[12px]">
          <div className="grid grid-cols-[repeat(5,minmax(0,135px))] gap-x-[18px] gap-y-[14px]">
            {list.slice(0, shown).map((c, n) => (
              <ChampionTile key={c.id} card={c} index={n} />
            ))}
          </div>
          {list.length > shown && (
            <div className="flex justify-center py-4">
              <button className="lol-btn-ghost lol-btn-sm" onClick={() => setShown((x) => x + PAGE * 2)}>
                {t("Show more ({n} left)", { n: list.length - shown })}
              </button>
            </div>
          )}
        </div>
      )}
    </CollectionLayout>
  );
}

/** A champion card: loading art, a bar with the mastery crest and level, the name under it. Opens Champion Info. */
function ChampionTile({ card, index }: { card: ChampionCard; index: number }) {
  const enter = useTransition(DURATION.fade, { delay: Math.min(index, 24) * 0.015 });
  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={enter}
      onClick={() => openChampion(card.id)}
      className="group flex min-w-0 flex-col items-center gap-[7px]"
    >
      <div className="relative aspect-[135/200] w-full overflow-hidden border border-[#3c3c41] bg-[#010a13] transition-colors duration-150 group-hover:border-gold-3">
        <GameImage
          src={card.art}
          alt={card.name}
          className={`h-[83%] w-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.04] ${card.owned ? "" : "opacity-40 grayscale"}`}
        />
        <div className="absolute inset-x-0 bottom-0 flex h-[34px] border-t border-[#1e2328] bg-[#010a13]/95">
          <div className="flex w-1/2 items-center justify-center border-r border-[#1e2328] bg-[#1e2328]/60">
            {card.mastery > 0 ? <GameImage src={masteryCrestUrl(card.mastery)} alt="" className="h-[26px] w-[26px] object-contain" /> : <span className="text-[11px] text-grey-faint">–</span>}
          </div>
          <div className="flex w-1/2 items-center justify-center font-display text-[12px] font-bold text-grey-1" title={t("Mastery level")}>
            {card.mastery}
          </div>
        </div>
      </div>
      <span className={`max-w-full truncate text-[13px] ${card.owned ? "text-[#f0e6d2]" : "text-grey-2"}`}>{card.name}</span>
    </motion.button>
  );
}

/** Rarity order (rarest first) and the client's gem art. */
const RARITIES: { id: string; label: string; gem: string }[] = [
  { id: "kTranscendent", label: tk("Transcendent Skins"), gem: "transcendent.png" },
  { id: "kExalted", label: tk("Exalted Skins"), gem: "exalted.png" },
  { id: "kUltimate", label: tk("Ultimate Skins"), gem: "ultimate.png" },
  { id: "kMythic", label: tk("Mythic Skins"), gem: "mythic.png" },
  { id: "kLegendary", label: tk("Legendary Skins"), gem: "legendary.png" },
  { id: "kEpic", label: tk("Epic Skins"), gem: "epic.png" },
];
/** The plain rarity gems the client's collection shows (the gem-borders art sits in a banner). */
const GEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/rarity-gem-icons";
const RARITY_RANK: Record<string, number> = { kTranscendent: 7, kExalted: 6, kUltimate: 5, kMythic: 4, kLegendary: 3, kEpic: 2, kRare: 1 };
const gemOf = (rarity: string | undefined) => {
  const r = RARITIES.find((x) => x.id === rarity);
  return r ? `${GEMS}/${r.gem}` : undefined;
};

interface SkinInfo {
  id: number;
  rarity: string;
  name: string;
  isLegacy?: boolean;
  loadScreenPath?: string;
  chromas?: { id: number; name: string; chromaPath?: string }[];
}

function SkinsTab({ onOpenChromas }: { onOpenChromas: () => void }) {
  const skinsQ = useAllSkins();
  const owned = useOwned("CHAMPION_SKIN");
  const { data: catalog } = useGameData<Record<string, SkinInfo>>("skins.json");
  const f = useTabFilters("skins", "purchase");
  // Click a rarity gem or Legacy to see only those skins.
  const [only, setOnly] = useSessionState<string | null>("collection.skins.only", null);

  const items = useMemo<Collectible[] | null>(() => {
    if (!skinsQ.data || !catalog) return null;
    // The skin list leaves out skins of champions you don't own; the inventory has every skin you own.
    const listed = new Map(skinsQ.data.filter((s) => !s.isBase).map((s) => [s.id, s]));
    const ids = new Set([...listed.keys(), ...owned.map.keys()]);
    return [...ids]
      .filter((id) => id < 1_000_000 && id % 1000 !== 0 && catalog[String(id)])
      .map((id) => {
        const info = catalog[String(id)]!;
        const s = listed.get(id);
        return {
          id,
          name: s?.name ?? info.name,
          image: lcuAssetUrl(info.loadScreenPath) ?? lcuAssetUrl(s?.tilePath),
          owned: owned.map.has(id) || !!s?.ownership.owned,
          bought: owned.map.get(id) ?? 0,
          rarity: RARITY_RANK[info.rarity] ?? 0,
          gem: gemOf(info.rarity),
        };
      });
  }, [skinsQ.data, catalog, owned.map]);
  const filtered = useMemo(
    () => (items && only ? items.filter((i) => (only === "legacy" ? catalog?.[String(i.id)]?.isLegacy : catalog?.[String(i.id)]?.rarity === only)) : items),
    [items, only, catalog],
  );
  const list = useFiltered(filtered, f.query, f.sort, f.showUnowned);

  const summary = useMemo(() => {
    if (!items || !catalog) return null;
    const ownedIds = items.filter((i) => i.owned).map((i) => i.id);
    const byRarity = new Map<string, number>();
    let legacy = 0;
    for (const id of ownedIds) {
      const s = catalog[String(id)]!;
      byRarity.set(s.rarity, (byRarity.get(s.rarity) ?? 0) + 1);
      if (s.isLegacy) legacy++;
    }
    const chromaIds = new Set(Object.values(catalog).flatMap((s) => (s.chromas ?? []).map((c) => c.id)));
    const chromas = [...owned.map.keys()].filter((id) => chromaIds.has(id)).length;
    return { total: ownedIds.length, byRarity, legacy, chromas };
  }, [items, catalog, owned.map]);

  if (!items || !list || !summary) return <Loading error={skinsQ.error} />;
  const toggle = (id: string) => setOnly(only === id ? null : id);
  return (
    <CollectionLayout
      side={
        <>
          <TotalPanel value={summary.total} label={t("total owned skins")}>
            <div className="mt-[14px] grid grid-cols-6">
              {RARITIES.map((r) => (
                <CountButton
                  key={r.id}
                  icon={`${GEMS}/${r.gem}`}
                  value={summary.byRarity.get(r.id) ?? 0}
                  title={t("Show only: {kind}", { kind: t(r.label) })}
                  active={only === r.id}
                  onClick={() => toggle(r.id)}
                />
              ))}
            </div>
            <div className="mt-[12px] flex justify-center gap-[26px] border-t border-[#3c3c41] pt-[12px]">
              <CountButton icon={LEGACY_ICON} value={summary.legacy} title={t("Show only: {kind}", { kind: t("Legacy") })} active={only === "legacy"} onClick={() => toggle("legacy")} />
              <CountButton icon={CHROMA_ICON} value={summary.chromas} title={t("Show the chromas")} onClick={onOpenChromas} />
            </div>
            {only && (
              <button className="lol-btn-ghost lol-btn-sm mt-[10px] w-full justify-center" onClick={() => setOnly(null)}>
                <RotateCcw size={12} /> {t("Reset")}
              </button>
            )}
          </TotalPanel>
          <Controls query={f.query} onQuery={f.setQuery} sort={f.sort} onSort={f.setSort} sorts={["purchase", "alpha", "rarity"]} showUnowned={f.showUnowned} onShowUnowned={f.setShowUnowned} />
        </>
      }
    >
      {/* A skin opens on its champion's card in Champion Info. */}
      <Grid items={list} size={TILE.skin} grouped={f.sort === "purchase"} onSelect={(i) => openSkin(i.id)} />
    </CollectionLayout>
  );
}

/** Emote wheel slots, clockwise from the top, plus the centre. */
const WHEEL: { slot: string; x: number; y: number }[] = [
  { slot: "EMOTES_WHEEL_UPPER", x: 0, y: -1 },
  { slot: "EMOTES_WHEEL_UPPER_RIGHT", x: 0.71, y: -0.71 },
  { slot: "EMOTES_WHEEL_RIGHT", x: 1, y: 0 },
  { slot: "EMOTES_WHEEL_LOWER_RIGHT", x: 0.71, y: 0.71 },
  { slot: "EMOTES_WHEEL_LOWER", x: 0, y: 1 },
  { slot: "EMOTES_WHEEL_LOWER_LEFT", x: -0.71, y: 0.71 },
  { slot: "EMOTES_WHEEL_LEFT", x: -1, y: 0 },
  { slot: "EMOTES_WHEEL_UPPER_LEFT", x: -0.71, y: -0.71 },
];

/** Reactions (the client's "Reactions" view), from the client's own slot names. */
const REACTIONS: { slot: string; label: string; x: number; y: number }[] = [
  { slot: "EMOTES_START", label: tk("Game start"), x: 0, y: -105 },
  { slot: "EMOTES_FIRST_BLOOD", label: tk("First Blood"), x: -135, y: 10 },
  { slot: "EMOTES_ACE", label: tk("Ace"), x: 135, y: 10 },
  { slot: "EMOTES_VICTORY", label: tk("Victory"), x: 0, y: 125 },
];

interface Loadout {
  id: string;
  loadout: Record<string, { inventoryType: string; itemId: number; contentId?: string }>;
}

function EmotesTab() {
  const { data: catalog } = useGameData<{ id: number; name: string; inventoryIcon?: string }[]>("summoner-emotes.json");
  const owned = useOwned("EMOTE");
  const loadoutQ = useLcuQuery<Loadout[]>("/lol-loadouts/v4/loadouts/scope/account");
  const listed = useListed("EMOTE", owned.map);
  const [query, setQuery] = useSessionState("collection.emotes.query", "");
  const [sort, setSort] = useSessionState<Sort>("collection.emotes.sort", "purchase");
  const [showUnowned, setShowUnowned] = useSessionState("collection.emotes.unowned", false);
  const [picked, setPicked] = useState<number | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [view, setView] = useSessionState<"wheel" | "reactions">("collection.emotes.view", "wheel");
  const swap = useTransition(DURATION.fade);

  const items = useMemo<Collectible[] | null>(
    () =>
      catalog && listed
        ? catalog
            .filter((e) => e.id > 0 && e.inventoryIcon && listed.has(e.id))
            .map((e) => ({ id: e.id, name: e.name, image: lcuAssetUrl(e.inventoryIcon), owned: owned.map.has(e.id), bought: owned.map.get(e.id) ?? 0 }))
        : null,
    [catalog, owned.map, listed],
  );
  const list = useFiltered(items, query, sort, showUnowned);
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items]);
  const loadout = loadoutQ.data?.find((l) => l.loadout && Object.keys(l.loadout).some((k) => k.startsWith("EMOTES_WHEEL")));
  const slotEmote = (slot: string) => byId.get(loadout?.loadout[slot]?.itemId ?? -1);

  /** The wheel as it is now: slot → emote id. */
  const current = useMemo(() => {
    const out: Record<string, number> = {};
    for (const w of [...WHEEL.map((x) => x.slot), "EMOTES_WHEEL_CENTER"]) {
      const id = loadout?.loadout[w]?.itemId;
      if (id) out[w] = id;
    }
    return out;
  }, [loadout]);

  /** Put a saved wheel on, all nine slots in one change. */
  async function applyWheel(slots: Record<string, number>) {
    if (!loadout) return;
    setSaving("all");
    try {
      const changes = Object.fromEntries(Object.entries(slots).map(([slot, itemId]) => [slot, { inventoryType: "EMOTE", itemId, contentId: "" }]));
      await lcu.patch(`/lol-loadouts/v4/loadouts/${loadout.id}`, { id: loadout.id, loadout: changes });
      await loadoutQ.refetch();
      notify.success(t("Emote wheel changed"));
    } catch (e) {
      notify.error(t("Could not change the emote wheel"), errorMessage(e));
    } finally {
      setSaving(null);
    }
  }

  /** Put the picked emote in a wheel slot (click an owned emote, then a slot). */
  async function place(slot: string) {
    if (!loadout || picked === null) return;
    setSaving(slot);
    try {
      await lcu.patch(`/lol-loadouts/v4/loadouts/${loadout.id}`, {
        id: loadout.id,
        loadout: { [slot]: { inventoryType: "EMOTE", itemId: picked, contentId: "" } },
      });
      await loadoutQ.refetch();
      setPicked(null);
    } catch (e) {
      notify.error(t("Could not change the emote wheel"), errorMessage(e));
    } finally {
      setSaving(null);
    }
  }

  if (!items || !list) return <Loading error={owned.error} />;
  const ownedCount = items.filter((i) => i.owned).length;
  const R = 155;
  const slot = (s: string, x: number, y: number, size: number) => {
    const e = slotEmote(s);
    return (
      <button
        key={s}
        onClick={() => void place(s)}
        disabled={picked === null || !!saving}
        title={picked !== null ? t("Put it here") : e?.name}
        className={`absolute flex items-center justify-center rounded-full transition-[box-shadow] ${picked !== null ? "shadow-[0_0_0_2px_rgba(200,170,110,0.7)] hover:shadow-[0_0_0_3px_#f0e6d2]" : ""}`}
        style={{ width: size, height: size, left: `calc(50% + ${x}px - ${size / 2}px)`, top: `calc(50% + ${y}px - ${size / 2}px)` }}
      >
        {saving === s ? <Spinner size={16} /> : e ? <GameImage src={e.image} alt={e.name} className="h-full w-full object-contain" /> : null}
      </button>
    );
  };

  return (
    <div className="flex h-[calc(100vh-232px)] min-h-[520px] gap-8">
      <aside className="flex w-[430px] shrink-0 flex-col gap-3">
        <div className="flex items-baseline gap-2">
          <h3 className="text-[20px] font-bold text-[#f0e6d2]">{t("Emotes")}</h3>
          <span className="text-[16px] italic text-[#c8aa6e]">
            {ownedCount} / {items.length}
          </span>
        </div>
        <Controls query={query} onQuery={setQuery} sort={sort} onSort={setSort} sorts={["purchase", "alpha"]} showUnowned={showUnowned} onShowUnowned={setShowUnowned} />
        <div className="h-px bg-[#3c3c41]" />
        <div className="min-h-0 flex-1 overflow-y-auto pr-2">
          <Grid items={list} size={TILE.emote} selected={picked} onSelect={(i) => i.owned && setPicked(picked === i.id ? null : i.id)} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col items-center">
        {/* The client's two views: the wheel, and the reactions played at moments of the game. */}
        <div className="mb-[10px] flex gap-[22px]">
          {(["wheel", "reactions"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`relative pb-[5px] text-[13px] font-bold transition-colors duration-150 ${view === v ? "text-[#f0e6d2]" : "text-[#a09b8c] hover:text-[#f0e6d2]"}`}
            >
              {v === "wheel" ? t("Emote Wheel") : t("Reactions")}
              {view === v && <motion.span layoutId="emote-view" transition={swap} className="absolute inset-x-0 bottom-0 h-[2px] bg-[#c8aa6e]" />}
            </button>
          ))}
        </div>
        <p className="mb-2 h-5 text-[12px] text-grey-2">
          {picked !== null ? t("Now click a place on the wheel.") : t("Click one of your emotes, then a place on the wheel.")}
        </p>
        <FadeSwitch id={view} className="flex w-full flex-1 flex-col items-center">
          {view === "wheel" ? (
            <>
              <SavedWheels current={current} onApply={(slots) => void applyWheel(slots)} busy={!!saving} />
              <div className="relative flex-1" style={{ width: R * 2 + 110, minHeight: R * 2 + 110 }}>
                <div className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(30,35,40,0.9)_0%,rgba(1,10,19,0)_70%)]" />
                <div className="absolute left-1/2 top-1/2 h-[170px] w-[170px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[5px] border-[#785a28] bg-[#010a13] shadow-[0_0_0_2px_#c8aa6e_inset]" />
                {WHEEL.map((w) => slot(w.slot, w.x * R, w.y * R, 70))}
                {slot("EMOTES_WHEEL_CENTER", 0, 0, 84)}
              </div>
            </>
          ) : (
            <div className="relative flex-1" style={{ width: 380, minHeight: 360 }}>
              <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
                <line x1="0" y1="0" x2="100%" y2="100%" stroke="#785a28" strokeOpacity="0.5" />
                <line x1="100%" y1="0" x2="0" y2="100%" stroke="#785a28" strokeOpacity="0.5" />
              </svg>
              {REACTIONS.map((r) => (
                <div key={r.slot} className="absolute flex flex-col items-center gap-[6px]" style={{ left: `calc(50% + ${r.x}px - 45px)`, top: `calc(50% + ${r.y}px - 60px)`, width: 90 }}>
                  <span className="text-[13px] font-bold text-[#f0e6d2]">{t(r.label)}</span>
                  <div className="relative h-[84px] w-[84px] rounded-full border-[3px] border-[#3c3c41] bg-[#010a13] shadow-[inset_0_0_14px_rgba(0,0,0,0.8)]">
                    {slot(r.slot, 0, 0, 78)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </FadeSwitch>
      </div>
    </div>
  );
}

/** Saved wheels: pick one and apply it, or save the current wheel under a name. */
function SavedWheels({ current, onApply, busy }: { current: Record<string, number>; onApply: (slots: Record<string, number>) => void; busy: boolean }) {
  const { wheels, save, remove } = useEmoteWheels();
  const [chosen, setChosen] = useState<string>("");
  const [naming, setNaming] = useState<string | null>(null);
  const wheel = wheels.find((w) => w.id === chosen) ?? null;
  const same = wheel && Object.keys(current).length === Object.keys(wheel.slots).length && Object.entries(wheel.slots).every(([k, v]) => current[k] === v);
  return (
    <div className="mb-2 flex w-full max-w-[560px] flex-wrap items-center justify-center gap-2">
      {naming === null ? (
        <>
          <Select
            size="md"
            className="min-w-0 flex-1"
            buttonClassName="border-gold-5 bg-[#1e2328]"
            value={chosen}
            onChange={setChosen}
            options={[
              { value: "", label: wheels.length ? t("Saved wheels ({n})", { n: wheels.length }) : t("No saved wheels yet") },
              ...wheels.map((w) => ({ value: w.id, label: w.name })),
            ]}
          />
          <button className="lol-btn lol-btn-sm h-9" disabled={!wheel || busy || !!same} onClick={() => wheel && onApply(wheel.slots)} title={same ? t("This wheel is already on") : undefined}>
            {t("Use")}
          </button>
          <button className="lol-btn-ghost lol-btn-sm h-9 !px-2.5" disabled={!wheel} onClick={() => wheel && (remove(wheel.id), setChosen(""))} aria-label={t("Delete")} title={t("Delete")}>
            <Trash2 size={13} />
          </button>
          <button className="lol-btn-ghost lol-btn-sm h-9" disabled={Object.keys(current).length === 0} onClick={() => setNaming("")}>
            <Save size={13} /> {t("Save this wheel")}
          </button>
        </>
      ) : (
        <form
          className="flex w-full items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const name = naming.trim();
            if (!name) return;
            save(name, current);
            setNaming(null);
          }}
        >
          <input autoFocus className="lol-input h-9 min-w-0 flex-1 border-gold-5" maxLength={40} placeholder={t("Wheel name")} value={naming} onChange={(e) => setNaming(e.target.value)} />
          <button className="lol-btn lol-btn-sm h-9" disabled={!naming.trim()}>
            {t("Save")}
          </button>
          <button type="button" className="lol-btn-ghost lol-btn-sm h-9" onClick={() => setNaming(null)}>
            {t("Cancel")}
          </button>
        </form>
      )}
    </div>
  );
}


function IconsTab() {
  const { data: catalog } = useGameData<{ id: number; title: string; isLegacy?: boolean }[]>("summoner-icons.json");
  const owned = useOwned("SUMMONER_ICON");
  const listed = useListed("SUMMONER_ICON", owned.map);
  const items = useMemo<Collectible[] | null>(
    () => (catalog && listed ? catalog.filter((i) => i.id >= 0 && listed.has(i.id)).map((i) => ({ id: i.id, name: i.title, image: profileIconUrl(i.id), owned: owned.map.has(i.id), bought: owned.map.get(i.id) ?? 0 })) : null),
    [catalog, owned.map, listed],
  );
  const legacy = useMemo(() => (catalog ?? []).filter((i) => i.isLegacy && owned.map.has(i.id)).length, [catalog, owned.map]);
  return <SimpleTab id="icons" items={items} error={owned.error} totalLabel={t("TOTAL OWNED ICONS")} size={TILE.icon} counts={<CountButton icon={LEGACY_ICON} value={legacy} title={t("Legacy")} />} />;
}

function WardsTab() {
  const { data: catalog } = useGameData<{ id: number; name: string; wardImagePath?: string; isLegacy?: boolean }[]>("ward-skins.json");
  const owned = useOwned("WARD_SKIN");
  const listed = useListed("WARD_SKIN", owned.map);
  const items = useMemo<Collectible[] | null>(
    () =>
      catalog && listed
        ? catalog
            // The default ward (id 0) is everyone's; the client counts it.
            .filter((w) => w.id === 0 || listed.has(w.id))
            .map((w) => ({ id: w.id, name: w.name, image: lcuAssetUrl(w.wardImagePath), owned: w.id === 0 || owned.map.has(w.id), bought: owned.map.get(w.id) ?? 0 }))
        : null,
    [catalog, owned.map, listed],
  );
  const legacy = useMemo(() => (catalog ?? []).filter((w) => w.isLegacy && owned.map.has(w.id)).length, [catalog, owned.map]);
  return <SimpleTab id="wards" items={items} error={owned.error} totalLabel={t("TOTAL OWNED WARDS")} size={TILE.ward} counts={<CountButton icon={LEGACY_ICON} value={legacy} title={t("Legacy")} />} />;
}

function ChromasTab() {
  const { data: catalog } = useGameData<Record<string, SkinInfo>>("skins.json");
  const owned = useOwned("CHAMPION_SKIN");
  const items = useMemo<Collectible[] | null>(
    () =>
      catalog
        ? Object.values(catalog).flatMap((s) =>
            (s.chromas ?? []).map((c) => ({ id: c.id, name: c.name, image: lcuAssetUrl(c.chromaPath), owned: owned.map.has(c.id), bought: owned.map.get(c.id) ?? 0 })),
          )
        : null,
    [catalog, owned.map],
  );
  return <SimpleTab id="chromas" items={items} error={owned.error} totalLabel={t("TOTAL OWNED CHROMAS")} size={{ ...TILE.chroma, cover: false }} />;
}

function FinishersTab() {
  const { data: catalog } = useGameData<{ itemId: number; translatedName: string; iconPath?: string }[]>("nexusfinishers.json");
  const owned = useOwned("NEXUS_FINISHER");
  const items = useMemo<Collectible[] | null>(
    () =>
      catalog
        ? catalog.filter((f) => f.itemId > 0).map((f) => ({ id: f.itemId, name: f.translatedName, image: lcuAssetUrl(f.iconPath), owned: owned.map.has(f.itemId), bought: owned.map.get(f.itemId) ?? 0 }))
        : null,
    [catalog, owned.map],
  );
  return <SimpleTab id="finishers" items={items} error={owned.error} totalLabel={t("TOTAL OWNED FINISHERS")} size={TILE.finisher} />;
}

/** The spells the client's Spells tab lists, in its order. */
const SPELL_ORDER = [6, 7, 11, 21, 3, 13, 32, 12, 4, 1, 14];
/** Game modes the client names under a spell. */
const SPELL_MODES: Record<string, string> = { ARAM: "ARAM", TUTORIAL: tk("Tutorial"), CLASSIC: tk("Classic") };

interface Spell {
  id: number;
  name: string;
  description: string;
  summonerLevel: number;
  cooldown: number;
  gameModes: string[];
  iconPath: string;
}

/** Summoner spells: a grid of icons and, under it, the picked spell's level, modes, text and cooldown. */
function SpellsTab() {
  const { data, error } = useGameData<Spell[]>("summoner-spells.json");
  const [picked, setPicked] = useSessionState<number>("collection.spells.picked", SPELL_ORDER[0]!);
  const swap = useTransition(DURATION.fade);
  const spells = useMemo(() => (data ? SPELL_ORDER.map((id) => data.find((s) => s.id === id)).filter((s): s is Spell => !!s) : null), [data]);
  if (!spells) return <Loading error={error} />;
  const spell = spells.find((s) => s.id === picked) ?? spells[0]!;
  const modes = Object.keys(SPELL_MODES)
    .filter((m) => spell.gameModes.includes(m))
    .map((m) => t(SPELL_MODES[m]!))
    .sort((a, b) => a.localeCompare(b, localeTag()));
  return (
    <div className="flex h-[calc(100vh-168px)] min-h-[470px] gap-[44px] pt-[6px]">
      <aside className="flex w-[384px] shrink-0 flex-col">
        <div className="grid grid-cols-4 gap-x-[22px] gap-y-[14px]">
          {spells.map((s, n) => (
            <SpellButton key={s.id} spell={s} index={n} active={s.id === spell.id} onClick={() => setPicked(s.id)} />
          ))}
        </div>
        <div className="mt-[22px] border-t border-[#3c3c41] pt-[18px]">
          <motion.div key={spell.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={swap}>
            <h2 className="font-display text-[22px] font-bold text-[#f0e6d2]">{spell.name}</h2>
            <div className="mt-[2px] font-display text-[11px] font-bold uppercase tracking-[0.06em] text-[#a09b8c]">{t("Summoner level {n}", { n: spell.summonerLevel })}</div>
            {modes.length > 0 && <div className="mt-[14px] text-[12px] text-grey-2">{modes.join(", ")}</div>}
            <p className="mt-[10px] text-[13px] leading-relaxed text-grey-1">{spell.description}</p>
            <div className="mt-[10px] text-[12px] text-grey-2">{t("Cooldown: {n} seconds", { n: spell.cooldown })}</div>
          </motion.div>
        </div>
      </aside>
      <div className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden">
        <div className="absolute h-[360px] w-[360px] rounded-full bg-[radial-gradient(circle,rgba(10,200,185,0.14)_0%,rgba(1,10,19,0)_70%)]" />
        <motion.div key={spell.id} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={swap} className="relative">
          <GameImage src={lcuAssetUrl(spell.iconPath)} alt={spell.name} className="h-[150px] w-[150px] border-2 border-[#785a28] shadow-[0_0_40px_rgba(0,0,0,0.6)]" />
        </motion.div>
      </div>
    </div>
  );
}

function SpellButton({ spell, index, active, onClick }: { spell: Spell; index: number; active: boolean; onClick: () => void }) {
  const enter = useTransition(DURATION.fade, { delay: index * 0.02 });
  return (
    <motion.button type="button" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={enter} onClick={onClick} className="group flex flex-col items-center gap-[6px]">
      <GameImage
        src={lcuAssetUrl(spell.iconPath)}
        alt={spell.name}
        className={`h-[58px] w-[58px] border-2 transition-[border-color,box-shadow] duration-150 ${active ? "border-gold-1 shadow-[0_0_10px_rgba(200,170,110,0.5)]" : "border-[#3c3c41] group-hover:border-gold-3"}`}
      />
      <span className={`text-[12px] transition-colors duration-150 ${active ? "text-[#f0e6d2]" : "text-grey-1 group-hover:text-[#f0e6d2]"}`}>{spell.name}</span>
    </motion.button>
  );
}

function Collection() {
  const [stored, setTab] = useNavState<string>("collectionTab", "champions");
  const tab = collectionTabOf(stored);
  return (
    <FadeSwitch id={tab}>
      {tab === "champions" && <ChampionsTab />}
      {tab === "skins" && <SkinsTab onOpenChromas={() => setTab("chromas")} />}
      {tab === "emotes" && <EmotesTab />}
      {tab === "spells" && <SpellsTab />}
      {tab === "icons" && <IconsTab />}
      {tab === "wards" && <WardsTab />}
      {tab === "chromas" && <ChromasTab />}
      {tab === "finishers" && <FinishersTab />}
    </FadeSwitch>
  );
}

export default function CollectionPage() {
  return (
    <>
      <PageHeader title={t("Collection")} />
      <RequiresClient>
        <Collection />
      </RequiresClient>
    </>
  );
}
