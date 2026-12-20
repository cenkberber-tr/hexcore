// Collection, laid out like the client's. The sub-tab row (shell/CollectionSubNav)
// picks the tab; each tab has the client's framed total on the left (with the
// rarity and legacy counts), search, the "My collection" and sort pickers, and
// the grid on the right, grouped by purchase year when sorted by purchase date.
// Emotes add the emote wheel, which can be changed here
// (PATCH /lol-loadouts/v4/loadouts/{id}, account scope); Spells shows the
// summoner spells. Runes and Items are pages of their own.
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Pencil, Plus, RotateCcw, Save, Search, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { RequiresClient } from "@/components/league";
import { ConfirmDialog, GameImage, PageHeader, Select, Spinner } from "@/components/ui";
import { useAllSkins } from "@/components/pickers";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage, formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { useNavState } from "@/stores/navigation";
import { openChampion, openSkin } from "@/lib/links";
import { notify } from "@/stores/notifications";
import { useEmoteWheels } from "@/stores/emoteWheels";
import { localeTag, t, tk } from "@/i18n";
import { DURATION, FadeSwitch, useReduceMotion, useTransition } from "@/components/motion";
import { PageBackdrop } from "@/components/PageBackdrop";
import { useSessionState } from "@/stores/sessionState";
import { collectionTabOf } from "./collectionTabs";
import { ChromasTab, FinishersTab, IconsTab, WardsTab } from "./CollectibleTab";
import { CountButton, LEGACY_ICON, Loading, PanelFrame, TotalPanel, useOwned } from "./parts";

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
  /** The client's border art for its rarity (skins). */
  border?: string;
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

const CHROMA_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/skins-viewer/icon-chroma.png";

/** Search, then (where the client has them, under a gap) "My collection / All" and the sort. */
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
        <input className="lol-input h-[30px] border-[#785a28] pl-[26px] text-[12px]" placeholder={t("Search")} value={query} onChange={(e) => onQuery(e.target.value)} />
      </div>
      <div className="mt-[72px] flex flex-col gap-[14px]">
        {extra}
        <Select
          size="sm"
          className="w-full"
          value={showUnowned ? "all" : "mine"}
          onChange={(v) => onShowUnowned(v === "all")}
          options={[
            { value: "mine", label: t("My collection") },
            { value: "all", label: t("All") },
          ]}
        />
        <Select size="sm" className="w-full" value={sort} onChange={(v) => onSort(v as Sort)} options={sorts.map((s) => ({ value: s, label: label[s] }))} />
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
  /** Gaps between tiles and the grid's left inset, where measured on the client. */
  gx?: number;
  gy?: number;
  inset?: number;
  /** The client's plain square (emotes): a thin grey frame, no diamond. */
  plain?: boolean;
}
const TILE = {
  skin: { w: 134, h: 194, cover: true, cols: 5, gx: 20, gy: 32, inset: 10 },
  emote: { w: 73, h: 73, cols: 4, gx: 12, gy: 12, plain: true },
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

const SKIN_BORDERS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/skins-viewer/borders";
/** The client cuts the art to the frame's notched outline. */
const SKIN_CLIP = "polygon(9.2% 1.0%, 2.3% 6.2%, 2.3% 18.6%, 3.8% 19.6%, 3.8% 82.0%, 2.3% 83.5%, 3.1% 88.1%, 0.0% 89.2%, 0.0% 94.8%, 8.5% 99.5%, 90.0% 99.5%, 100.0% 94.8%, 100.0% 89.2%, 96.9% 88.1%, 96.9% 83.5%, 96.2% 82.0%, 96.2% 19.6%, 98.5% 18.6%, 98.5% 6.2%, 90.8% 1.0%, 53.8% 1.0%, 50.0% 4.1%, 46.2% 1.0%)";
const SKIN_BORDER: Record<string, string> = { kEpic: "epic", kLegendary: "legendary", kMythic: "mythic", kUltimate: "ultimate", kExalted: "exalted", kTranscendent: "transcendent_0" };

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
      className={`group relative w-full transition-[border-color,box-shadow,filter] duration-150 ${item.border ? "hover:brightness-110" : "border bg-[#010a13]"} ${
        item.border ? "" : selected ? "border-gold-1 shadow-[0_0_10px_rgba(200,170,110,0.45)]" : size.plain ? "border-[#3c3c41] hover:border-gold-3" : "border-[#785a28]/80 hover:border-gold-2"
      } ${onSelect ? "" : "cursor-default"}`}
    >
      <span className={`${size.plain || item.border ? "hidden" : ""} pointer-events-none absolute left-1/2 top-[-4px] z-10 h-[7px] w-[7px] -translate-x-1/2 rotate-45 border border-[#785a28] bg-[#010a13] transition-colors duration-150 group-hover:border-gold-2`} />
      <div className="h-full w-full overflow-hidden" style={item.border ? { clipPath: SKIN_CLIP } : undefined}>
        <GameImage
          src={item.image}
          alt={item.name}
          className={`h-full w-full transition-[opacity,transform] duration-300 ease-out ${item.border ? "" : "group-hover:scale-[1.04]"} ${size.cover ? "object-cover object-[center_20%]" : "object-contain p-[6px]"} ${item.border ? "opacity-80 group-hover:opacity-100" : item.owned ? (size.cover ? "opacity-80 group-hover:opacity-100" : "") : "opacity-60 grayscale group-hover:opacity-100"}`}
        />
      </div>
      {item.border && <img src={item.border} alt="" draggable={false} className="pointer-events-none absolute left-0 top-[-5px] w-full max-w-none" />}
      {item.gem && <GameImage src={item.gem} alt="" className="absolute bottom-[-11px] left-1/2 z-10 h-[22px] w-[22px] -translate-x-1/2 object-contain" />}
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
          {g.title && (
            <h3 className="font-display text-[15px] font-bold uppercase tracking-[0.04em] text-[#f0e6d2]" style={{ paddingLeft: size.inset ? size.inset - 3 : 0 }}>
              {g.title}
            </h3>
          )}
          <div
            className="grid"
            style={{
              gridTemplateColumns: `repeat(${size.cols}, minmax(0, ${size.w}px))`,
              columnGap: size.gx ?? 18,
              rowGap: size.gy ?? 22,
              paddingTop: size.inset ? 11 : 4,
              paddingLeft: size.inset ?? 0,
            }}
          >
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
    // Measured on the client at 1280 x 720: the side column 194 wide from x 8; the grid runs
    // to the page's right and bottom edges, so its scrollbar sits on the edge.
    <div className="-mb-[30px] -mr-6 flex h-[calc(100vh-138px)] min-h-[500px] gap-[33px]">
      <aside className="ml-[8px] flex w-[194px] shrink-0 flex-col gap-[14px] overflow-y-auto pb-[20px]">{side}</aside>
      <div data-keep-scroll="collection" className="min-h-0 min-w-0 flex-1 overflow-y-auto pr-[10px] pt-[6px] [scrollbar-gutter:stable]">
        {children}
      </div>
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

/* ---------------------------------------------------------------- */
/* Tabs                                                              */
/* ---------------------------------------------------------------- */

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
  /** Eternals milestones passed (the number beside the Eternals icon). */
  milestones: number;
}

const ITEM_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/item-element";

/**
 * Champions as the client shows them: tall cards with the champion's loading
 * art, the mastery crest and level under it, the name below. The total is the
 * mastery level sum, like the client's "Total mastery level".
 */
function ChampionsTab() {
  const q = useLcuQuery<{ id: number; name: string; ownership: { owned: boolean; rental?: { purchaseDate?: number } } }[]>("/lol-champions/v1/owned-champions-minimal");
  const masteryQ = useLcuQuery<{ championId: number; championLevel: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const eternalsQ = useLcuQuery<{ championId: number; milestonesPassed: number }[]>("/lol-statstones/v2/player-summary-self");
  const { data: summary } = useGameData<{ id: number; roles?: string[] }[]>("champion-summary.json");
  const { data: skins } = useGameData<Record<string, { loadScreenPath?: string }>>("skins.json");
  const f = useTabFilters("champions", "alpha");
  const [role, setRole] = useSessionState<string>("collection.champions.role", "");

  const cards = useMemo<ChampionCard[] | null>(() => {
    if (!q.data) return null;
    const roles = new Map((summary ?? []).map((c) => [c.id, c.roles ?? []]));
    const mastery = new Map((masteryQ.data ?? []).map((m) => [m.championId, m.championLevel]));
    const eternals = new Map((Array.isArray(eternalsQ.data) ? eternalsQ.data : []).map((e) => [e.championId, e.milestonesPassed ?? 0]));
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
        milestones: eternals.get(c.id) ?? 0,
      }));
  }, [q.data, summary, masteryQ.data, eternalsQ.data, skins]);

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
  const totalMilestones = cards.reduce((s, c) => s + c.milestones, 0);
  const sortLabel: Record<Sort, string> = { alpha: t("Alphabetical ▲"), purchase: t("Purchase date ▼"), rarity: t("Mastery ▼") };
  return (
    <CollectionLayout
      side={
        <>
          {/* The client's box: a double gold frame, total mastery level and Eternals milestones. */}
          <div className="mt-[2px] flex flex-col">
            <div className="relative h-[178px] pt-[20px] text-center">
              <PanelFrame art="square-hextech-frame" top={18} bottom={18} />
              <div className="relative bg-gradient-to-b from-[#cdbe91] via-[#c8aa6e] via-35% to-[#765c29] bg-clip-text font-display text-[40px] font-bold leading-[36px] text-transparent">{formatNumber(totalMastery)}</div>
              <div className="mx-auto mt-[3px] max-w-[150px] relative font-display text-[12px] font-bold uppercase leading-[15px] tracking-[0.075em] text-[#a09b8c]">{t("Total mastery level")}</div>
              <div className="mt-[14px] relative bg-gradient-to-b from-[#cdbe91] via-[#c8aa6e] via-35% to-[#765c29] bg-clip-text font-display text-[40px] font-bold leading-[36px] text-transparent">{formatNumber(totalMilestones)}</div>
              <div className="mx-auto mt-[6px] max-w-[160px] relative font-display text-[12px] font-bold uppercase leading-[15px] tracking-[0.075em] text-[#a09b8c]">{t("Eternals Milestones")}</div>
            </div>
            <div className="relative mt-[21px]">
              <Search size={13} strokeWidth={2.5} className="absolute left-[10px] top-1/2 -translate-y-1/2 text-[#cdbe91]" />
              <input className="lol-input h-[28px] border-[#785a28] pl-[28px] text-[12px]" placeholder={t("Search")} value={f.query} onChange={(e) => f.setQuery(e.target.value)} />
            </div>
            <label className="mt-[12px] flex h-[16px] cursor-pointer items-center gap-2 text-[12px] tracking-[0.1em] text-[#a09b8c]">
              <input type="checkbox" checked={f.showUnowned} onChange={(e) => f.setShowUnowned(e.target.checked)} />
              {t("Show unowned")}
            </label>
            <div className="mt-[13px] flex flex-col gap-[14px]">
          <Select
            size="sm"
            className="w-full"
            value={role}
            onChange={setRole}
            options={[{ value: "", label: t("All champions") }, ...ROLES.map((r) => ({ value: r, label: t(ROLE_LABEL[r]) }))]}
          />
          <Select
            size="sm"
            className="w-full"
            value={f.sort}
            onChange={(v) => f.setSort(v as Sort)}
            options={(["alpha", "purchase", "rarity"] as Sort[]).map((s) => ({ value: s, label: sortLabel[s] }))}
          />
            </div>
          </div>
        </>
      }
    >
      {list.length === 0 ? (
        <div className="p-6 text-[13px] text-grey-2">{t("Nothing to show.")}</div>
      ) : (
        <div className="flex flex-col pb-[12px]">
          <div className="grid grid-cols-[repeat(5,minmax(0,135px))] gap-x-[18px] gap-y-[17px]">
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
      className="group flex min-w-0 flex-col items-center gap-[14px]"
    >
      <div className="relative w-full">
      <div className="relative aspect-[135/200] w-full overflow-hidden border border-[#3c3c41] bg-[#010a13] transition-colors duration-150 group-hover:border-gold-3">
        <GameImage
          src={card.art}
          alt={card.name}
          className={`h-full w-full object-cover object-top transition-opacity duration-200 group-hover:opacity-100 ${card.owned ? "opacity-80" : "opacity-60 grayscale"}`}
        />
        {/* The client's footer: the Eternals milestones on the right; the mastery banner is drawn over it. */}
        <div className="absolute inset-x-0 bottom-0 flex h-[35px] bg-gradient-to-t from-[#010a13] to-[#010a13]/65 pl-[50px]">
          <div className="flex flex-1 items-center justify-center" title={t("Eternals Milestones")}>
            <img src={`${ITEM_ART}/${card.milestones > 0 ? "eternal-icon-grey.png" : "eternal-icon-dark-grey.png"}`} alt="" className="mr-[9px] h-[15px] w-[11px] object-contain" />
            <span className={`relative top-[1px] text-[12px] ${card.milestones > 0 ? "text-[#a09b8c] group-hover:text-[#cdbe91]" : "text-[#3c3c41]"}`}>{card.milestones}</span>
          </div>
        </div>
      </div>
      {/* The mastery banner hangs from the footer past the card's bottom edge (a grey crest with no mastery). */}
      <img
        src={`${ITEM_ART}/crest-and-banner-mastery-${Math.min(10, Math.max(0, card.mastery))}.png`}
        alt=""
        className={`pointer-events-none absolute object-contain ${card.mastery > 0 ? "-left-[7px] top-[calc(100%-40px)] h-[62px] w-[65px] object-center" : "left-[1px] top-[calc(100%-35px)] h-[34px] w-[46px] object-left-top"}`}
      />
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
          border: !(owned.map.has(id) || s?.ownership.owned) ? undefined : `${SKIN_BORDERS}/borders_${SKIN_BORDER[info.rarity] ?? "normal"}.png`,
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
            <div className="mt-[20px] flex justify-center gap-[26px] border-t border-[#3c3c41] pt-[13px]">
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
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { data: catalog } = useGameData<{ id: number; name: string; inventoryIcon?: string }[]>("summoner-emotes.json");
  const owned = useOwned("EMOTE");
  const loadoutQ = useLcuQuery<Loadout[]>("/lol-loadouts/v4/loadouts/scope/account");
  const listed = useListed("EMOTE", owned.map);
  const [query, setQuery] = useSessionState("collection.emotes.query", "");
  const [sort, setSort] = useSessionState<Sort>("collection.emotes.sort", "purchase");
  const [showUnowned, setShowUnowned] = useSessionState("collection.emotes.unowned", false);
  // Either order works: an emote then a place on the wheel, or a place then an emote.
  const [picked, setPicked] = useState<number | null>(null);
  const [pickedSlot, setPickedSlot] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  useEffect(() => {
    if (picked === null && pickedSlot === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPicked(null);
      setPickedSlot(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, pickedSlot]);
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
  async function applyWheel(slots: Record<string, number>): Promise<boolean> {
    if (!loadout) return false;
    setSaving("all");
    try {
      const changes = Object.fromEntries(Object.entries(slots).map(([slot, itemId]) => [slot, { inventoryType: "EMOTE", itemId, contentId: "" }]));
      await lcu.patch(`/lol-loadouts/v4/loadouts/${loadout.id}`, { id: loadout.id, loadout: changes });
      await loadoutQ.refetch();
      notify.success(t("Emote wheel changed"));
      return true;
    } catch (e) {
      notify.error(t("Could not change the emote wheel"), errorMessage(e));
      return false;
    } finally {
      setSaving(null);
    }
  }

  /** Put an emote in a wheel slot. */
  async function place(slot: string, emote: number) {
    if (!loadout) return;
    setPicked(null);
    setPickedSlot(null);
    if (current[slot] === emote) return;
    setSaving(slot);
    try {
      await lcu.patch(`/lol-loadouts/v4/loadouts/${loadout.id}`, {
        id: loadout.id,
        loadout: { [slot]: { inventoryType: "EMOTE", itemId: emote, contentId: "" } },
      });
      await loadoutQ.refetch();
    } catch (e) {
      notify.error(t("Could not change the emote wheel"), errorMessage(e));
    } finally {
      setSaving(null);
    }
  }

  if (!items || !list) return <Loading error={owned.error} />;
  const ownedCount = items.filter((i) => i.owned).length;
  const R = 148;
  const pickedEmote = picked !== null ? byId.get(picked) : undefined;
  const slot = (s: string, x: number, y: number, size: number) => {
    const e = slotEmote(s);
    // With an emote picked, hovering a place previews it there.
    const preview = pickedEmote && hovered === s;
    const ring =
      pickedSlot === s
        ? "shadow-[0_0_0_3px_#f0e6d2,0_0_14px_rgba(200,170,110,0.6)]"
        : picked !== null
          ? "shadow-[0_0_0_2px_rgba(200,170,110,0.7)] hover:shadow-[0_0_0_3px_#f0e6d2]"
          : "hover:shadow-[0_0_0_2px_rgba(200,170,110,0.5)]";
    return (
      <button
        key={s}
        type="button"
        onClick={() => (picked !== null ? void place(s, picked) : setPickedSlot(pickedSlot === s ? null : s))}
        onMouseEnter={() => setHovered(s)}
        onMouseLeave={() => setHovered((h) => (h === s ? null : h))}
        disabled={!!saving}
        title={picked !== null ? t("Put it here") : e?.name}
        className={`absolute flex items-center justify-center rounded-full transition-[box-shadow] duration-150 ${ring}`}
        style={{ width: size, height: size, left: `calc(50% + ${x}px - ${size / 2}px)`, top: `calc(50% + ${y}px - ${size / 2}px)` }}
      >
        {saving === s ? (
          <Spinner size={16} />
        ) : (
          <>
            {e && <GameImage src={e.image} alt={e.name} className={`h-full w-full object-contain transition-opacity duration-150 ${preview ? "opacity-25" : ""}`} />}
            {preview && <GameImage src={pickedEmote.image} alt="" className="absolute inset-0 h-full w-full object-contain opacity-80" />}
          </>
        )}
      </button>
    );
  };

  return (
    // Measured on the client at 1280 x 720: a 329 wide column from x 10 (title, search, sort with
    // "Show unowned", a line, four columns of 73 tiles) and the wheel on a disc to its right.
    <div className="-mb-[30px] flex h-[calc(100vh-138px)] min-h-[500px]">
      <aside className="ml-[10px] flex w-[329px] shrink-0 flex-col">
        <div className="flex items-baseline gap-[10px]">
          <h3 className="font-display text-[20px] font-bold leading-[24px] text-[#f0e6d2]">{t("Emotes")}</h3>
          <span className="font-display text-[16px] italic text-[#c8aa6e]">
            {ownedCount} / {items.length}
          </span>
        </div>
        <div className="relative mt-[5px]">
          <Search size={13} strokeWidth={2.5} className="absolute left-[10px] top-1/2 -translate-y-1/2 text-[#cdbe91]" />
          <input className="lol-input h-[29px] border-[#785a28] pl-[28px] text-[12px]" placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="mt-[12px] flex h-[32px] items-center gap-[6px]">
          <Select
            size="sm"
            className="w-[168px] shrink-0"
            value={sort}
            onChange={(v) => setSort(v as Sort)}
            options={(["purchase", "alpha"] as Sort[]).map((v) => ({ value: v, label: ({ purchase: t("Sort by purchase date"), alpha: t("Sort alphabetically") })[v as "purchase" | "alpha"] }))}
          />
          <label className="flex cursor-pointer items-center gap-[6px] text-[12px] leading-[15px] tracking-[0.1em] text-[#a09b8c]">
            <input type="checkbox" checked={showUnowned} onChange={(e) => setShowUnowned(e.target.checked)} />
            {t("Show unowned")}
          </label>
        </div>
        <div className="mt-[10px] h-px bg-[#3c3c41]" />
        <div className="-mr-[18px] mt-[10px] min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
          <Grid
            items={list}
            size={TILE.emote}
            selected={picked}
            onSelect={(i) => {
              if (!i.owned) return;
              if (pickedSlot) void place(pickedSlot, i.id);
              else setPicked(picked === i.id ? null : i.id);
            }}
          />
        </div>
      </aside>
      <div className="relative min-w-0 flex-1">
        {/* Hexcore's own: saved wheels, in the empty space above the tabs. */}
        {view === "wheel" && (
          <div className="absolute left-[calc(50%+28px)] top-[6px] z-10 w-[560px] -translate-x-1/2">
            <SavedWheels current={current} onApply={applyWheel} busy={!!saving || !loadout} />
          </div>
        )}
        {/* The client's two views: the wheel, and the reactions played at moments of the game. */}
        <div className="absolute left-[calc(50%+28px)] top-[58px] z-10 flex -translate-x-1/2 gap-[22px]">
          {(["wheel", "reactions"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`relative pb-[5px] font-display text-[13px] font-bold tracking-[0.03em] transition-colors duration-150 ${view === v ? "text-[#f0e6d2]" : "text-[#a09b8c] hover:text-[#f0e6d2]"}`}
            >
              {v === "wheel" ? t("Emote Wheel") : t("Reactions")}
              {view === v && <motion.span layoutId={`emote-view-${rail}`} transition={swap} className="absolute inset-x-0 bottom-0 h-[2px] bg-[#c8aa6e]" />}
            </button>
          ))}
        </div>
        <FadeSwitch id={view} className="absolute inset-0">
          {view === "wheel" ? (
            // The wheel's middle 249 under the tabs, on the client's dark disc with eight spokes.
            <div className="absolute left-[calc(50%+28px)] top-[319px] h-0 w-0">
              <div className="absolute left-[-197px] top-[-197px] h-[394px] w-[394px] rounded-full bg-[radial-gradient(circle,rgba(30,35,40,0.85)_0%,rgba(1,10,19,0.55)_62%,rgba(1,10,19,0)_72%)]" />
              <svg aria-hidden className="pointer-events-none absolute left-[-197px] top-[-197px]" width="394" height="394" viewBox="-197 -197 394 394">
                {Array.from({ length: 8 }, (_, k) => {
                  const a = ((k * 45 + 22.5) * Math.PI) / 180;
                  return <line key={k} x1={Math.sin(a) * 92} y1={-Math.cos(a) * 92} x2={Math.sin(a) * 190} y2={-Math.cos(a) * 190} stroke="#785a28" strokeOpacity="0.7" strokeWidth="1.5" />;
                })}
              </svg>
              <div className="absolute left-[-88px] top-[-88px] h-[176px] w-[176px] rounded-full border-[5px] border-[#785a28] bg-[#010a13] shadow-[0_0_0_2px_#c8aa6e_inset]" />
              {WHEEL.map((w) => slot(w.slot, w.x * R, w.y * R, 66))}
              {slot("EMOTES_WHEEL_CENTER", 0, 0, 64)}
            </div>
          ) : (
            <div className="absolute left-[calc(50%+28px)] top-[319px] h-[360px] w-[380px] -translate-x-1/2 -translate-y-1/2">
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
        {/* What to click next; Esc lets go. */}
        <p className="absolute bottom-[10px] left-[calc(50%+28px)] w-[560px] -translate-x-1/2 text-center text-[12px] text-grey-2">
          {picked !== null
            ? t("Now click a place on the wheel. Esc cancels.")
            : pickedSlot !== null
              ? t("Now click the emote to put there. Esc cancels.")
              : t("Click one of your emotes, then a place on the wheel (or the other way round).")}
        </p>
      </div>
    </div>
  );
}

const sameWheel = (a: Record<string, number>, b: Record<string, number>) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

/**
 * Saved wheels, like the client's rune pages: choosing one in the list puts it on at once. The list
 * shows the saved wheel that is on; once the wheel is changed, "Update" saves it into that wheel.
 * "New" saves the wheel as it is under a name; rename and delete act on the wheel shown.
 */
function SavedWheels({ current, onApply, busy }: { current: Record<string, number>; onApply: (slots: Record<string, number>) => Promise<boolean>; busy: boolean }) {
  const { wheels, save, update, rename, remove } = useEmoteWheels();
  const [lastId, setLastId] = useSessionState<string>("collection.emotes.wheel", "");
  const [naming, setNaming] = useState<{ mode: "new" | "rename"; value: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const match = wheels.find((w) => sameWheel(w.slots, current));
  const active = match ?? wheels.find((w) => w.id === lastId) ?? null;
  const changed = !!active && !match;
  const empty = Object.keys(current).length === 0;

  const choose = async (id: string) => {
    const w = wheels.find((x) => x.id === id);
    if (!w) return;
    setLastId(id);
    if (!sameWheel(w.slots, current)) await onApply(w.slots);
  };
  const submit = () => {
    if (!naming) return;
    const name = naming.value.trim();
    if (!name) return;
    if (naming.mode === "rename" && active) rename(active.id, name);
    else {
      save(name, current);
      const saved = useEmoteWheels.getState().wheels.find((w) => w.name.toLocaleLowerCase() === name.toLocaleLowerCase());
      if (saved) setLastId(saved.id);
      notify.success(t("Wheel saved"));
    }
    setNaming(null);
  };

  return (
    <div className="flex h-[32px] items-center gap-[6px]">
      {naming ? (
        <form
          className="flex w-full items-center gap-[6px]"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            autoFocus
            className="lol-input h-[32px] min-w-0 flex-1 border-gold-5"
            maxLength={40}
            placeholder={t("Wheel name")}
            value={naming.value}
            onChange={(e) => setNaming({ ...naming, value: e.target.value })}
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setNaming(null))}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button className="lol-btn lol-btn-sm h-[32px]" disabled={!naming.value.trim()}>
            {t("Save")}
          </button>
          <button type="button" className="lol-btn-ghost lol-btn-sm h-[32px]" onClick={() => setNaming(null)}>
            {t("Cancel")}
          </button>
        </form>
      ) : (
        <>
          <Select
            size="md"
            className="min-w-0 flex-1"
            buttonClassName="h-[32px]"
            value={active?.id ?? ""}
            onChange={(id) => void choose(id)}
            disabled={busy || wheels.length === 0}
            placeholder={wheels.length ? t("Unsaved wheel") : t("No saved wheels yet")}
            options={wheels.map((w) => ({ value: w.id, label: changed && w.id === active?.id ? t("{name} (changed)", { name: w.name }) : w.name }))}
          />
          {changed && active && (
            <button className="lol-btn lol-btn-sm h-[32px]" disabled={busy} onClick={() => (update(active.id, current), notify.success(t("Wheel saved")))} title={t("Save the wheel as it is now into {name}", { name: active.name })}>
              <Save size={13} /> {t("Update")}
            </button>
          )}
          <button
            className="lol-btn-ghost lol-btn-sm h-[32px]"
            disabled={empty || busy}
            onClick={() => setNaming({ mode: "new", value: t("Wheel {n}", { n: wheels.length + 1 }) })}
            title={t("Save the wheel as it is now under a new name")}
          >
            <Plus size={13} /> {t("Save as new")}
          </button>
          <button className="lol-btn-ghost lol-btn-sm h-[32px] !px-[9px]" disabled={!active} onClick={() => active && setNaming({ mode: "rename", value: active.name })} aria-label={t("Rename")} title={t("Rename")}>
            <Pencil size={13} />
          </button>
          <button className="lol-btn-ghost lol-btn-sm h-[32px] !px-[9px]" disabled={!active} onClick={() => setDeleting(true)} aria-label={t("Delete")} title={t("Delete")}>
            <Trash2 size={13} />
          </button>
        </>
      )}
      <ConfirmDialog
        open={deleting}
        danger
        title={t("Delete this wheel?")}
        confirmLabel={t("Delete")}
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          if (active) remove(active.id);
          setLastId("");
          setDeleting(false);
        }}
      >
        {t("\"{name}\" is removed from your saved wheels. The wheel you have on now stays as it is.", { name: active?.name ?? "" })}
      </ConfirmDialog>
    </div>
  );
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

const COLLECTIONS_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default";

/**
 * Summoner spells, laid out like the client's (rcp-fe-lol-collections .summoner-spells-root-component):
 * 57px icons in rows of four, a line, the picked spell's name, level, modes, text and cooldown, and
 * the spell's own video behind the whole page column (it plays once; the button by the name replays it).
 */
function SpellsTab() {
  const { data, error } = useGameData<Spell[]>("summoner-spells.json");
  const { data: me } = useLcuQuery<{ summonerLevel: number }>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const [picked, setPicked] = useSessionState<number>("collection.spells.picked", SPELL_ORDER[0]!);
  const swap = useTransition(DURATION.fade);
  const reduce = useReduceMotion();
  const [playing, setPlaying] = useState(false);
  const [run, setRun] = useState(0);
  const spells = useMemo(() => (data ? SPELL_ORDER.map((id) => data.find((s) => s.id === id)).filter((s): s is Spell => !!s) : null), [data]);
  if (!spells) return <Loading error={error} />;
  const spell = spells.find((s) => s.id === picked) ?? spells[0]!;
  const modes = Object.keys(SPELL_MODES)
    .filter((m) => spell.gameModes.includes(m))
    .map((m) => t(SPELL_MODES[m]!))
    .sort((a, b) => a.localeCompare(b, localeTag()));
  const locked = (s: Spell) => !!me && s.summonerLevel > me.summonerLevel;
  return (
    <div className="ml-[10px] mt-[2px] select-none">
      {/* The spell's video, 1055 x 720 from the column's top-left like the client's, under its mask. */}
      <PageBackdrop>
        <AnimatePresence initial={false}>
          <motion.div key={`${spell.id}-${run}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.5 }} className="absolute left-0 top-0 h-[720px] w-[1055px]">
            <video
              src={`${COLLECTIONS_ART}/video/spells/spells_${spell.id}.webm`}
              autoPlay={!reduce}
              muted
              playsInline
              onPlay={() => setPlaying(true)}
              onEnded={() => setPlaying(false)}
              onError={() => setPlaying(false)}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-cover bg-no-repeat" style={{ backgroundImage: "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champion-details/global/default/cdp-backdrop-mask.png)" }} />
          </motion.div>
        </AnimatePresence>
      </PageBackdrop>

      <div className="-ml-[3px] mt-[1px] flex w-[442px] flex-wrap">
        {spells.map((s, n) => (
          <SpellButton key={s.id} spell={s} index={n} active={s.id === spell.id} locked={locked(s)} onClick={() => s.id !== spell.id && (setPicked(s.id), setPlaying(false))} />
        ))}
      </div>
      <div className="mt-[17px] h-px w-[400px] bg-[#f0e6d2] opacity-25" />
      <motion.div key={spell.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={swap}>
        <div className="flex">
          <div className="w-[352px]">
            <div className="relative h-[45px]">
              <h2 className="absolute bottom-0 font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-[#f0e6d2]">{spell.name}</h2>
            </div>
            <div className="h-[19px] font-display text-[14px] font-bold leading-[19px] tracking-[0.05em] text-[#a09b8c]">{t("Summoner level {n}", { n: spell.summonerLevel })}</div>
          </div>
          <button
            type="button"
            disabled={playing}
            onClick={() => (setRun((r) => r + 1), setPlaying(true))}
            aria-label={t("Replay")}
            title={t("Replay")}
            className="relative left-[4px] top-[18px] h-[50px] w-[50px] bg-[length:100%] bg-center bg-no-repeat transition-[filter] disabled:cursor-default enabled:hover:brightness-125"
            style={{ backgroundImage: `url(${COLLECTIONS_ART}/images/spells/button-replay-${playing ? "disabled" : "normal"}.png)` }}
          />
        </div>
        <div className="relative h-[33px]">
          <span className="absolute bottom-0 text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">{modes.join(", ")}</span>
        </div>
        <div className="mt-[16px] w-[319px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
          <p>{spell.description}</p>
          <p className="mt-[10px]">{t("Cooldown: {n} seconds", { n: spell.cooldown })}</p>
        </div>
      </motion.div>
    </div>
  );
}

/** .collection-spell-icon-container: the icon in a 2px frame (gold when picked), the name under it. */
function SpellButton({ spell, index, active, locked, onClick }: { spell: Spell; index: number; active: boolean; locked: boolean; onClick: () => void }) {
  const enter = useTransition(DURATION.fade, { delay: index * 0.02 });
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={enter} className="relative mr-[45px]">
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        title={locked ? t("Unlocks at summoner level {n}", { n: spell.summonerLevel }) : spell.name}
        className="group block border-2 border-transparent"
        style={active ? { borderImage: "linear-gradient(0deg,#c8aa6e 0,#c89b3c 44%,#a07b32 59%,#785a28) 1" } : undefined}
      >
        <GameImage
          src={lcuAssetUrl(spell.iconPath)}
          alt={spell.name}
          className={`block h-[61px] w-[61px] border border-[#3c3c41] p-[1px] transition-[opacity,filter] duration-150 group-hover:brightness-[1.3] ${
            locked ? "opacity-30 group-hover:opacity-40" : active ? "opacity-100" : "opacity-80 group-hover:opacity-100"
          }`}
        />
      </button>
      {locked && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-[20px] top-[-12px] h-[25px] w-[25px] bg-[length:25px] bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${COLLECTIONS_ART}/images/spells/icon-lock-small.png)` }}
        />
      )}
      <div className={`relative h-[34px] w-full text-[12px] leading-[16px] tracking-[0.1em] transition-colors duration-150 ${active ? "text-[#f0e6d2]" : "text-[#a09b8c]"}`}>
        <span className="absolute left-1/2 top-[10px] min-w-[90px] -translate-x-1/2 text-center">{spell.name}</span>
      </div>
    </motion.div>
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
