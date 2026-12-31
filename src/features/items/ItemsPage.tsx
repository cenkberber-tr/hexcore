// Collection › Items: one catalogue of the shop's items on the left, and beside it what you do with
// them: your item sets (dragged into), an item's stats, recipe and history, a build with its total
// stats and gold value, and what changed patch by patch.
// Data: Riot's Data Dragon (item.json per patch), no client needed; only the item sets need it.
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, FlaskConical, History, Info, ListPlus, Play, Plus, Save, ScrollText, Search, X } from "lucide-react";
import { openPatchNotesFor } from "@/lib/links";
import { motion } from "framer-motion";
import { Collapse, EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { ConfirmDialog, EmptyState, InlineError, PageHeader, Panel, Select, Spinner, Tabs } from "@/components/ui";
import { GameText } from "@/components/GameText";
import { useItems, ddVersions, useTooltipPack } from "@/hooks/useItems";
import { itemTooltip } from "@/lib/itemTooltips";
import { itemHistoryAll, patchVersions } from "@/lib/itemArchive";
import { descriptionBody, diffAll, goldWorth, itemHistory, loadItems, patchLabel, sumStats, type DDItem, type Item, type ItemCategory, type PatchChanges, type StatKey } from "@/lib/items";
import type { ShopId } from "@/lib/modeItems";
import { formatPercent, formatStat, statLabel } from "@/lib/statNames";
import { formatNumber, errorMessage } from "@/lib/format";
import { getSessionValue, setSessionValue, useSessionState } from "@/stores/sessionState";
import { useItemBuilds } from "@/stores/itemBuilds";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { localeTag, t, tk } from "@/i18n";
import { BuildSlots, CATEGORY_LABEL, CATEGORY_ORDER, ChangeList, StatFilters, ItemIcon, matchesSearch, StatRows, TAG_FILTERS } from "./ItemParts";
import { SetsPane } from "@/features/item-sets/SetsPane";
import { setDesk, TO_NEW_SET, TO_OPEN_SET, type PaneId } from "./itemDesk";

const SHOP_LABELS: { id: ShopId; label: string }[] = [
  { id: "sr", label: tk("Summoner's Rift") },
  { id: "aram", label: tk("Howling Abyss") },
  { id: "mayhem", label: tk("ARAM: Mayhem") },
  { id: "arena", label: tk("Arena") },
  { id: "removed", label: tk("Removed items") },
];
/** Saved choices from before the mode shops (map ids). */
const OLD_IDS: Record<string, ShopId> = { "11": "sr", "12": "aram", "30": "arena" };

/** Into the build's first free slot. */
function addToBuild(item: Item, quiet = false) {
  if (item.raw) return;
  const build = getSessionValue<string[]>("items.build") ?? [];
  const slots = Array.from({ length: 6 }, (_, i) => build[i] ?? "");
  const free = slots.findIndex((x) => !x);
  if (free < 0) return void notify.info(t("The build is full"));
  slots[free] = item.id;
  setSessionValue("items.build", slots);
  if (!quiet) notify.success(t("Added to the build ({n}/6)", { n: slots.filter(Boolean).length }), item.name);
}

export default function ItemsPage() {
  const [saved, setMap] = useSessionState<string>("items.map", "sr");
  const map: ShopId = OLD_IDS[saved] ?? (SHOP_LABELS.some((m) => m.id === saved) ? (saved as ShopId) : "sr");
  const [pane, setPane] = useSessionState<PaneId>("items.tab", "sets");
  const [selectedId, setSelectedId] = useSessionState<string | null>("items.selected", null);
  /** Under the catalogue, while a set or the build is open beside it. */
  const [quickId, setQuickId] = useState<string | null>(null);
  const data = useItems(map);
  const { shop, byId, version, gold, keep, locale } = data;
  const ready = shop && byId && version && gold && keep ? { shop, byId, version, gold, keep } : null;
  // What this mode's shop sells now: items it builds into that left the game aren't offered.
  const sold = useMemo(() => new Set((shop ?? []).map((i) => i.id)), [shop]);
  const selected = (selectedId && byId?.get(selectedId)) || null;
  const beside = pane === "sets" || pane === "build";
  const quick = (beside && quickId && byId?.get(quickId)) || null;

  const paneRef = useRef(pane);
  paneRef.current = pane;
  const open = useCallback(
    (id: string) => {
      setSelectedId(id);
      setPane("item");
    },
    [setSelectedId, setPane],
  );
  /** A click on an item: its page, or a quick look when that would hide the set or build at hand. */
  const look = useCallback((id: string) => (setDesk.current || paneRef.current === "build" ? setQuickId(id) : open(id)), [open]);
  const add = useCallback((item: Item) => (setDesk.current ? setDesk.current.add(Number(item.raw ? 0 : item.id)) : addToBuild(item, paneRef.current === "build")), []);
  const lookNumber = useCallback((id: number) => look(String(id)), [look]);
  const toBuild = useCallback(
    (ids: string[]) => {
      setSessionValue("items.build", ids);
      setPane("build");
    },
    [setPane],
  );

  const wait = !data.error && (
    <div className="flex h-60 items-center justify-center">
      <Spinner size={26} />
    </div>
  );
  return (
    <>
      <PageHeader title={t("Items")} />
      <div className="-mb-5 flex h-[calc(100vh-138px)] min-h-[500px] gap-[22px]">
        <aside data-item-grid className="flex w-[372px] shrink-0 flex-col">
          {data.error && <InlineError message={data.error} />}
          {ready ? (
            <Catalog shop={ready.shop} version={ready.version} locale={locale} archive={data.archive} map={map} onMap={setMap} selectedId={beside ? quickId : selectedId} onLook={look} onAdd={add} />
          ) : (
            wait
          )}
          {ready && <QuickLook item={quick} byId={ready.byId} sold={sold} version={ready.version} gold={ready.gold} onLook={setQuickId} onAdd={add} onOpen={open} onClose={() => setQuickId(null)} />}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <Tabs
            value={pane}
            onChange={setPane}
            tabs={[
              { id: "sets", label: t("My item sets") },
              { id: "item", label: t("Item") },
              { id: "build", label: t("Build") },
              { id: "changes", label: t("Patch changes") },
            ]}
          />
          <FadeSwitch id={pane === "item" ? `item/${selected?.id}` : pane} className={`mt-[14px] min-h-0 flex-1 ${pane === "sets" ? "" : "overflow-y-auto pb-5 pr-1 [scrollbar-gutter:stable]"}`}>
            {pane === "sets" ? (
              <SetsPane onLook={lookNumber} onBuild={toBuild} />
            ) : !ready ? (
              wait
            ) : pane === "build" ? (
              <BuildTab shop={ready.shop} byId={ready.byId} version={ready.version} gold={ready.gold} />
            ) : pane === "changes" ? (
              <ChangesTab map={map} keep={ready.keep} shop={ready.shop} byId={ready.byId} version={ready.version} locale={locale} />
            ) : selected ? (
              <ItemDetail item={selected} byId={ready.byId} sold={sold} version={ready.version} locale={locale} gold={ready.gold} onOpen={setSelectedId} />
            ) : (
              <Panel>
                <EmptyState icon={<FlaskConical size={28} />} title={t("Pick an item")} detail={t("Its stats, recipe, gold value and patch history show here.")} />
              </Panel>
            )}
          </FadeSwitch>
        </div>
      </div>
    </>
  );
}

/** What an item is, under the catalogue: enough to choose by, without leaving the set or build. */
function QuickLook({
  item,
  byId,
  sold,
  version,
  gold,
  onLook,
  onAdd,
  onOpen,
  onClose,
}: {
  item: Item | null;
  byId: Map<string, Item>;
  sold: Set<string>;
  version: string;
  gold: Partial<Record<StatKey, number>>;
  onLook: (id: string) => void;
  onAdd: (item: Item) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  // The last one stays drawn while the panel closes.
  const last = useRef(item);
  if (item) last.current = item;
  const it = last.current;
  const worth = it ? goldWorth(it.totals, gold) : 0;
  const into = (it?.into ?? []).map((id) => byId.get(id)).filter((i): i is Item => !!i && sold.has(i.id));
  const from = (it?.from ?? []).map((id) => byId.get(id)).filter((i): i is Item => !!i);
  return (
    <Collapse open={!!item} className="shrink-0">
      {it && (
        <div className="lol-panel mb-5 mt-[10px] p-[12px]">
          <div className="flex items-start gap-[10px]">
            <ItemIcon version={version} item={it} size={40} className="border-gold-3" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[13px] font-bold text-gold-1">{it.name}</div>
              <div className="mt-0.5 flex gap-3 text-[12px] tabular-nums">
                <span className="text-gold-3">{t("{n} gold", { n: formatNumber(it.gold.total) })}</span>
                {worth > 0 && it.gold.total > 0 && <span className="text-grey-faint">{t("Gold efficiency")} {formatPercent((worth / it.gold.total) * 100)}</span>}
              </div>
            </div>
            <button type="button" onClick={() => onAdd(it)} title={t("Add")} aria-label={t("Add")} className="text-gold-2 transition-colors hover:text-gold-1">
              <Plus size={16} />
            </button>
            <button type="button" onClick={() => onOpen(it.id)} title={t("All about it")} aria-label={t("All about it")} className="text-gold-2 transition-colors hover:text-gold-1">
              <Info size={15} />
            </button>
            <button type="button" data-sound="close" onClick={onClose} aria-label={t("Close")} className="text-grey-1 transition-colors hover:text-gold-1">
              <X size={15} />
            </button>
          </div>
          {it.stats.length > 0 && (
            <div className="mt-[8px] flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-grey-1">
              {it.stats.map((s, k) => (
                <span key={k}>{s.key ? `${formatStat(s.key, s.value)} ${statLabel(s.key)}` : s.text}</span>
              ))}
            </div>
          )}
          {(from.length > 0 || into.length > 0) && (
            <div className="mt-[8px] flex gap-[16px] border-t border-hex-line pt-[8px]">
              {(
                [
                  [t("Recipe"), from],
                  [t("Builds into"), into],
                ] as const
              ).map(
                ([label, list]) =>
                  list.length > 0 && (
                    <div key={label} className="min-w-0">
                      <div className="mb-[4px] text-[11px] text-grey-faint">{label}</div>
                      <div className="flex max-h-[61px] flex-wrap gap-[5px] overflow-y-auto">
                        {list.map((i, k) => (
                          <ItemPress key={k} item={i} onLook={onLook} onAdd={onAdd} title={i.name}>
                            <ItemIcon version={version} item={i} size={28} />
                          </ItemPress>
                        ))}
                      </div>
                    </div>
                  ),
              )}
            </div>
          )}
        </div>
      )}
    </Collapse>
  );
}

/** An item anywhere outside a set: click to look, right-click to add, drag into the open set. */
function ItemPress({ item, onLook, onAdd, children, className = "", ...rest }: { item: Item; onLook: (id: string) => void; onAdd?: (item: Item) => void; children: ReactNode; className?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  return (
    <button
      type="button"
      aria-label={item.name}
      {...rest}
      onPointerDown={(e) => !item.raw && setDesk.current?.grab(e, Number(item.id))}
      onDragStart={(e) => e.preventDefault()}
      onClick={() => !setDesk.current?.dragged() && onLook(item.id)}
      onContextMenu={(e) => {
        if (!onAdd) return;
        e.preventDefault();
        onAdd(item);
      }}
      className={`hover:brightness-125 ${className}`}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

interface DataProps {
  shop: Item[];
  byId: Map<string, Item>;
  version: string;
  gold: Partial<Record<StatKey, number>>;
}

type ArchiveState = ReturnType<typeof useItems>["archive"];
type ItemSort = "default" | "price-asc" | "price-desc" | "name-asc" | "name-desc";

const ITEM_SORTS: { id: ItemSort; label: string }[] = [
  { id: "default", label: tk("Default") },
  { id: "price-asc", label: tk("Price: low to high") },
  { id: "price-desc", label: tk("Price: high to low") },
  { id: "name-asc", label: tk("Name: A–Z") },
  { id: "name-desc", label: tk("Name: Z–A") },
];

/** Apart from the panes, so a drag or a change in a set doesn't draw every item again. */
const Catalog = memo(function Catalog({
  shop,
  version,
  locale,
  archive,
  map,
  onMap,
  selectedId,
  onLook,
  onAdd,
}: {
  shop: Item[];
  version: string;
  locale: string;
  archive: ArchiveState;
  map: ShopId;
  onMap: (id: string) => void;
  selectedId: string | null;
  onLook: (id: string) => void;
  onAdd: (item: Item) => void;
}) {
  const [q, setQ] = useSessionState("items.query", "");
  const [cat, setCat] = useSessionState<ItemCategory | "all">("items.category", "all");
  const [sort, setSort] = useSessionState<ItemSort>("items.sort", "default");
  const [tags, setTags] = useSessionState<string[]>("items.tags", []);

  const searching = q.trim().length > 0;
  const list = useMemo(
    () => shop.filter((i) => matchesSearch(i, q) && (searching || cat === "all" || i.category === cat) && tags.every((tg) => i.tags.includes(tg))),
    [shop, q, searching, cat, tags],
  );
  const sortedList = useMemo(() => {
    if (sort === "default") return list;
    const loc = localeTag();
    return [...list].sort((a, b) => {
      switch (sort) {
        case "price-asc":
          return a.gold.total - b.gold.total || a.name.localeCompare(b.name, loc);
        case "price-desc":
          return b.gold.total - a.gold.total || a.name.localeCompare(b.name, loc);
        case "name-asc":
          return a.name.localeCompare(b.name, loc);
        case "name-desc":
          return b.name.localeCompare(a.name, loc);
      }
    });
  }, [list, sort]);
  const groups = useMemo(
    () => CATEGORY_ORDER.map((c) => ({ c, items: list.filter((i) => i.category === c) })).filter((g) => g.items.length),
    [list],
  );
  const usedTags = TAG_FILTERS.filter((f) => shop.some((i) => i.tags.includes(f.tag)));

  // Hover card: shown after a short pause on an item, gone on leave, click or scroll.
  const pack = useTooltipPack(version, locale);
  const [hover, setHover] = useState<{ item: Item; rect: DOMRect } | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const endHover = useCallback(() => {
    clearTimeout(hoverTimer.current);
    setHover(null);
  }, []);
  useEffect(() => {
    if (!hover) return;
    window.addEventListener("scroll", endHover, true);
    return () => window.removeEventListener("scroll", endHover, true);
  }, [hover, endHover]);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  const renderCard = (i: Item) => (
    <ItemPress
      key={i.id}
      item={i}
      className="lol-card group flex flex-col items-center gap-1 p-1 hover:brightness-100"
      data-selected={selectedId === i.id}
      onLook={(id) => {
        endHover();
        onLook(id);
      }}
      onAdd={onAdd}
      onMouseEnter={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        clearTimeout(hoverTimer.current);
        // Not while something is dragged past.
        if (!e.buttons) hoverTimer.current = setTimeout(() => setHover({ item: i, rect }), 220);
      }}
      onMouseLeave={endHover}
    >
      <ItemIcon version={version} item={i} size={42} tip={false} />
      <span className="text-[11px] tabular-nums text-gold-3">{formatNumber(i.gold.total)}</span>
    </ItemPress>
  );
  const grid = "grid grid-cols-6 gap-[6px]";

  return (
    <>
      {hover && <ItemHoverCard item={hover.item} rect={hover.rect} version={version} pack={pack} />}
      <div className="flex shrink-0 flex-col gap-[8px]">
        <div className="relative">
          <Search size={12} className="absolute left-[9px] top-1/2 -translate-y-1/2 text-gold-1" />
          <input className="lol-input h-[32px] pl-[26px] text-[12px]" placeholder={t("Search items")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="grid grid-cols-3 gap-[8px]">
          <Select size="sm" aria-label={t("Game mode")} value={map} onChange={onMap} options={SHOP_LABELS.map((m) => ({ value: m.id, label: t(m.label) }))} />
          <Select
            size="sm"
            aria-label={t("Item type")}
            value={cat}
            onChange={(v) => setCat(v as ItemCategory | "all")}
            options={[{ value: "all", label: t("All") }, ...CATEGORY_ORDER.filter((c) => shop.some((i) => i.category === c)).map((c) => ({ value: c, label: t(CATEGORY_LABEL[c]) }))]}
          />
          <Select size="sm" aria-label={t("Sort items")} value={sort} onChange={(v) => setSort(v as ItemSort)} options={ITEM_SORTS.map((s) => ({ value: s.id, label: t(s.label) }))} />
        </div>
        <StatFilters tags={usedTags} selected={tags} onToggle={(tag) => setTags((v) => (v.includes(tag) ? v.filter((x) => x !== tag) : [...v, tag]))} />
        <div className="flex h-[16px] items-center justify-between gap-3 text-[11px] text-grey-faint">
          <span className="truncate">
            {tags.length > 0
              ? TAG_FILTERS.filter((f) => tags.includes(f.tag))
                  .map((f) => t(f.label))
                  .join(" · ")
              : t("{n} items · patch {patch}", { n: shop.length, patch: patchLabel(version) })}
          </span>
          {tags.length > 0 && (
            <button type="button" className="shrink-0 transition-colors hover:text-gold-1" onClick={() => setTags([])}>
              {t("Clear filters")}
            </button>
          )}
        </div>
      </div>
      <div className="mt-[6px] min-h-0 flex-1 overflow-y-auto border-t border-gold-5/60 pr-1 pt-[10px] [scrollbar-gutter:stable]">
        <FadeSwitch id={`${map}|${cat}|${sort}|${tags.join(",")}`} className="flex flex-col gap-[14px] pb-5">
          {archive && <ArchiveNote archive={archive} />}
          {sort === "default"
            ? groups.map((g) => (
                <section key={g.c}>
                  <div className="lol-eyebrow mb-[6px]">
                    {t(CATEGORY_LABEL[g.c])} <span className="text-grey-2">{g.items.length}</span>
                  </div>
                  <div className={grid}>{g.items.map(renderCard)}</div>
                </section>
              ))
            : sortedList.length > 0 && <div className={grid}>{sortedList.map(renderCard)}</div>}
          {list.length === 0 && <div className="p-10 text-center text-[12px] text-grey-faint">{t("No items match.")}</div>}
        </FadeSwitch>
      </div>
    </>
  );
});

/** A client-style card next to a hovered item: name, price, stats and the start of its passive. */
function ItemHoverCard({ item, rect, version, pack }: { item: Item; rect: DOMRect; version: string; pack: ReturnType<typeof useTooltipPack> }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReduceMotion();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const EDGE = 8;
    const GAP = 8;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    // Right of the item when it fits, otherwise left of it.
    const left = rect.right + GAP + w <= window.innerWidth - EDGE ? rect.right + GAP : Math.max(EDGE, rect.left - GAP - w);
    const top = Math.max(EDGE, Math.min(rect.top, window.innerHeight - EDGE - h));
    setPos({ left, top });
  }, [rect]);
  const markup = (!item.raw && pack && itemTooltip(item.id, pack)) || descriptionBody(item.description);
  const textRef = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const el = textRef.current;
    setClipped(!!el && el.scrollHeight > el.clientHeight + 1);
  }, [markup]);
  return createPortal(
    <motion.div
      ref={ref}
      role="tooltip"
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: pos ? 1 : 0, y: 0 }}
      transition={{ duration: 0.16, ease: EASE }}
      style={pos ?? { left: -9999, top: 0 }}
      className="pointer-events-none fixed z-[150] w-[300px] border border-gold-4 bg-hex-black/95 p-3 shadow-[0_10px_30px_rgba(0,0,0,0.85)]"
    >
      <div className="flex items-start gap-2.5">
        <ItemIcon version={version} item={item} size={40} tip={false} className="border-gold-3" />
        <div className="min-w-0 flex-1">
          <div className="font-display text-[13px] font-bold leading-tight text-gold-1">{item.name}</div>
          <div className="mt-0.5 text-[12px] tabular-nums text-gold-3">{t("{n} gold", { n: formatNumber(item.gold.total) })}</div>
        </div>
      </div>
      {item.stats.length > 0 && (
        <div className="mt-2.5 flex flex-col gap-0.5 border-t border-hex-line pt-2">
          {item.stats.map((st, k) => (
            <div key={k} className="flex justify-between gap-3 text-[12px]">
              <span className="text-grey-1">{st.key ? statLabel(st.key) : st.text}</span>
              {st.key && <span className="font-semibold tabular-nums text-gold-1">{formatStat(st.key, st.value)}</span>}
            </div>
          ))}
        </div>
      )}
      {markup ? (
        <div ref={textRef} className="relative mt-2 max-h-[150px] overflow-hidden border-t border-hex-line pt-2">
          <GameText markup={markup} className="text-[11.5px]" />
          {clipped && <div className="absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-hex-black to-transparent" />}
        </div>
      ) : (
        item.plaintext && <div className="mt-2 border-t border-hex-line pt-2 text-[11.5px] text-grey-faint">{item.plaintext}</div>
      )}
      {setDesk.current && !item.raw ? (
        <div className="mt-2 text-[10.5px] text-teal-2">
          <div>{t("Drag and drop to add it to a block")}</div>
          <div>{t("Right-click to add it to the highlighted block")}</div>
        </div>
      ) : (
        <div className="mt-2 text-[10.5px] text-grey-faint">{t("Click for recipe and patch history")}</div>
      )}
    </motion.div>,
    document.body,
  );
}

/** The removed shop: older patches' items are read once (progress), then come from the cache. */
function ArchiveNote({ archive }: { archive: NonNullable<ArchiveState> }) {
  if (archive.error) return <InlineError message={archive.error} />;
  if (archive.loading)
    return (
      <div className="flex items-start gap-3 border border-hex-line2 bg-hex-black/40 px-3 py-2.5 text-[12px] text-grey-1">
        <Spinner size={14} />
        <div>
          <div>
            {archive.progress
              ? t("Reading older patches for removed items: {done}/{total}", { done: archive.progress.done, total: archive.progress.total })
              : t("Reading older patches for removed items…")}
          </div>
          <div className="mt-0.5 text-[11px] text-grey-faint">{t("The first time, every patch's item list is downloaded once (about 18 MB) and kept on this computer.")}</div>
        </div>
      </div>
    );
  return archive.count > 0 ? <div className="text-[11px] text-grey-faint">{t("Includes {n} items from older patches, shown as they were in the last patch they were in.", { n: archive.count })}</div> : null;
}

function RecipeTree({ id, byId, version, onOpen, onAdd, depth = 0 }: { id: string; byId: Map<string, Item>; version: string; onOpen: (id: string) => void; onAdd?: (item: Item) => void; depth?: number }) {
  const item = byId.get(id);
  if (!item) return null;
  return (
    <div className="flex flex-col items-center">
      <ItemPress item={item} onLook={onOpen} onAdd={onAdd} className="flex flex-col items-center gap-0.5" title={item.name}>
        <ItemIcon version={version} item={item} size={depth === 0 ? 40 : 30} />
        <span className="text-[10px] tabular-nums text-gold-3">{formatNumber(item.gold.total)}</span>
      </ItemPress>
      {item.from.length > 0 && depth < 3 && (
        <div className="mt-1 flex gap-2 border-t border-hex-line2 pt-1.5">
          {item.from.map((f, k) => (
            <RecipeTree key={`${f}-${k}`} id={f} byId={byId} version={version} onOpen={onOpen} onAdd={onAdd} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function ItemDetail({
  item,
  byId,
  sold,
  version,
  locale,
  gold,
  onOpen,
}: {
  item: Item;
  byId: Map<string, Item>;
  /** Ids the shop sells now; an upgrade that isn't sold any more (removed from the game) is left out. */
  sold?: Set<string>;
  version: string;
  locale: string;
  gold: Partial<Record<StatKey, number>>;
  onOpen: (id: string) => void;
}) {
  const worth = goldWorth(item.totals, gold);
  // Items from older patches have no tooltip data; their own text is used.
  const pack = useTooltipPack(item.raw ? null : version, locale);
  const into = item.into.map((id) => byId.get(id)).filter((i): i is Item => !!i && (!sold || sold.has(i.id)));
  // The build lives in session state, so this shows what is in it right now.
  const [build] = useSessionState<string[]>("items.build", []);
  const [openSet] = useSessionState<string | null>("itemSets.open", null);
  const [, setTab] = useSessionState<PaneId>("items.tab", "sets");
  const slots = Array.from({ length: 6 }, (_, i) => build[i] ?? "");
  const filled = slots.filter(Boolean).length;
  const inBuild = slots.filter((x) => x === item.id).length;
  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <div className="flex items-start gap-3">
          <ItemIcon version={version} item={item} size={56} className="border-gold-3" />
          <div className="min-w-0 flex-1">
            <div className="font-display text-[15px] font-bold text-gold-1">{item.name}</div>
            <div className="mt-0.5 text-[12px] text-grey-faint">{item.plaintext}</div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 text-[12px] tabular-nums">
              <span className="text-gold-3">{t("{n} gold", { n: formatNumber(item.gold.total) })}</span>
              {item.from.length > 0 && <span className="text-grey-faint">{t("Combine: {n}", { n: formatNumber(item.gold.base) })}</span>}
              <span className="text-grey-faint">{t("Sells for {n}", { n: formatNumber(item.gold.sell) })}</span>
            </div>
            {item.version && <div className="mt-1 text-[11px] text-grey-faint">{t("Last in patch {patch}", { patch: patchLabel(item.version) })}</div>}
            <button className="mt-1.5 flex items-center gap-1 text-[11px] text-gold-2 hover:text-gold-1" onClick={() => openPatchNotesFor(item.name)}>
              <ScrollText size={11} /> {t("Open in patch notes")}
            </button>
          </div>
        </div>
        {item.stats.length > 0 && (
          <div className="mt-4 flex flex-col gap-1 border-t border-hex-line pt-3">
            {item.stats.map((s, k) => (
              <div key={k} className="flex justify-between gap-3 text-[13px]">
                <span className="text-grey-1">{s.key ? statLabel(s.key) : s.text}</span>
                {s.key && <span className="font-semibold tabular-nums text-gold-1">{formatStat(s.key, s.value)}</span>}
              </div>
            ))}
            {worth > 0 && item.gold.total > 0 && (
              <div className="mt-1 flex justify-between gap-3 text-[12px]" title={t("Stats priced at the cost of the basic items that sell them; passives are not counted.")}>
                <span className="text-grey-faint">{t("Gold efficiency")}</span>
                <span className={`tabular-nums ${worth >= item.gold.total ? "text-[#7fe39a]" : "text-grey-muted"}`}>
                  {formatPercent((worth / item.gold.total) * 100)} · {formatNumber(Math.round(worth))}
                </span>
              </div>
            )}
          </div>
        )}
        <GameText markup={(pack && itemTooltip(item.id, pack)) ?? descriptionBody(item.description)} className="mt-3 border-t border-hex-line pt-3 empty:hidden" />
        {!item.raw && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button className="lol-btn-ghost lol-btn-sm" onClick={() => addToBuild(item, true)} disabled={filled >= 6}>
              {inBuild > 0 ? <Check size={12} className="text-[#7fe39a]" /> : <Plus size={12} />}
              {filled >= 6 ? t("The build is full") : inBuild > 0 ? t("Add another") : t("Add to build")}
            </button>
            {openSet && (
              <button
                type="button"
                className="lol-btn-ghost lol-btn-sm"
                onClick={() => {
                  setSessionValue(TO_OPEN_SET, item.id);
                  setTab("sets");
                }}
              >
                <ListPlus size={12} /> {t("Add to the open item set")}
              </button>
            )}
            {filled > 0 && (
              <button type="button" className="text-[11.5px] text-grey-faint transition-colors hover:text-gold-1" onClick={() => setTab("build")}>
                {inBuild > 0 ? t("In the build ({n}/6)", { n: filled }) : t("Build: {n}/6", { n: filled })} · <span className="underline underline-offset-2">{t("Go to build")}</span>
              </button>
            )}
          </div>
        )}
      </Panel>
      {(item.from.length > 0 || into.length > 0) && (
        <Panel title={t("Recipe")}>
          {item.from.length > 0 && (
            <div className="flex justify-center overflow-x-auto pb-1">
              <RecipeTree id={item.id} byId={byId} version={version} onOpen={onOpen} />
            </div>
          )}
          {into.length > 0 && (
            <div className={item.from.length ? "mt-4 border-t border-hex-line pt-3" : ""}>
              <div className="mb-2 text-[11px] uppercase tracking-[0.08em] text-grey-faint">{t("Builds into")}</div>
              <div className="flex flex-wrap gap-1.5">
                {into.map((i) => (
                  <button key={i.id} aria-label={i.name} onClick={() => onOpen(i.id)} className="hover:brightness-125">
                    <ItemIcon version={version} item={i} size={32} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </Panel>
      )}
      <ItemHistory item={item} byId={byId} version={version} locale={locale} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

/** Patches to look back; 0 = every patch on Data Dragon (back to 2011). */
const HISTORY_DEPTHS = [6, 12, 24, 0];
let historyAuto = false;
/** The patch a Data Dragon version belongs to ("14.1.1" → "14.1"). */
const patchOf = (v: string) => v.split(".").slice(0, 2).join(".");

function ItemHistory({ item, byId, version, locale }: { item: Item; byId: Map<string, Item>; version: string; locale: string }) {
  const [depth, setDepth] = useSessionState("items.historyDepth", 12);
  const [state, setState] = useState<{ loading: boolean; done: number; total: number; list: PatchChanges[] | null; error: string | null }>({
    loading: false,
    done: 0,
    total: 0,
    list: null,
    error: null,
  });
  // Items from older patches: their own id, looked at back from their last patch.
  const id = item.raw ?? item.id;
  const from = item.version ?? version;
  const runId = useRef(0);
  const load = (n: number) => {
    historyAuto = true;
    const req = ++runId.current;
    const alive = () => runId.current === req;
    setState({ loading: true, done: 0, total: n ? n + 1 : 0, list: null, error: null });
    ddVersions()
      .then((all) => {
        const patches = patchVersions(all);
        const idx = patches.findIndex((v) => patchOf(v) === patchOf(from));
        // For removed items, start one patch newer so the "Removed from the shop" transition is included.
        const start = item.version && idx > 0 ? idx - 1 : Math.max(0, idx);
        const progress = (done: number, total?: number) => alive() && setState((s) => ({ ...s, done, total: total ?? s.total }));
        if (!n) return itemHistoryAll(id, patches.slice(start), locale, (p) => progress(p.done, p.total));
        return itemHistory(id, patches.slice(start, start + n + 1), locale, (done) => progress(done));
      })
      .then((list) => alive() && setState((s) => ({ ...s, loading: false, list })))
      .catch((e) => alive() && setState((s) => ({ ...s, loading: false, error: errorMessage(e) })));
  };
  useEffect(() => {
    if (historyAuto) load(depth);
    return () => {
      runId.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, depth]);

  const all = depth === 0;
  return (
    <Panel
      title={t("Patch history")}
      actions={
        <Select
          className="w-36"
          size="xs"
          aria-label={t("Patch history")}
          value={String(depth)}
          onChange={(v) => setDepth(Number(v))}
          options={HISTORY_DEPTHS.map((n) => ({
            value: String(n),
            label: n ? t("Last {n} patches", { n }) : t("All patches"),
          }))}
        />
      }
    >
      {state.error && <InlineError message={state.error} />}
      {!state.list && !state.loading && (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <History size={22} className="text-grey-2" />
          <p className="text-[12px] text-grey-faint">
            {all
              ? t("Compares this item across every patch since 2011: price, stats, recipe and passive text.")
              : t("Compares this item across the last {n} patches: price, stats, recipe and passive text.", { n: depth })}
          </p>
          {all && <p className="text-[11px] text-grey-faint">{t("The first time, every patch's item list is downloaded once (about 18 MB) and kept on this computer.")}</p>}
          <button className="lol-btn lol-btn-sm" onClick={() => load(depth)}>
            {t("Show history")}
          </button>
        </div>
      )}
      {state.loading && (
        <div className="flex items-center justify-center gap-3 py-6 text-[12px] text-grey-faint">
          <Spinner size={16} /> {state.total ? t("Loading patches {done}/{total}", { done: state.done, total: state.total }) : t("Loading")}
        </div>
      )}
      {state.list && state.list.length === 0 && (
        <div className="py-4 text-center text-[12px] text-grey-faint">{all ? t("No changes in any patch.") : t("No changes in the last {n} patches.", { n: depth })}</div>
      )}
      {state.list && state.list.length > 0 && (
        <ol className="relative flex flex-col gap-4 border-l border-gold-5 pl-4">
          {state.list.map((p) => (
            <li key={p.version} className="relative">
              <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rotate-45 border border-gold-3 bg-hex-black" />
              <div className="mb-1.5 font-display text-[12px] font-bold tracking-client text-gold-2">{t("Patch {patch}", { patch: patchLabel(p.version) })}</div>
              <ChangeList changes={p.changes} byId={byId} version={p.version} older={p.older} />
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */

function BuildTab({ shop, byId, version, gold }: DataProps) {
  const [build, setBuild] = useSessionState<string[]>("items.build", []);
  const [, setTab] = useSessionState<PaneId>("items.tab", "sets");
  const { builds, save, remove } = useItemBuilds();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const items = build.map((id) => (id ? byId.get(id) : undefined)).filter((i): i is Item => !!i);
  const totals = sumStats(items.flatMap((i) => i.stats));
  const cost = items.reduce((n, i) => n + i.gold.total, 0);
  const worth = goldWorth(totals, gold);
  // The largest one-item value of each stat, so bars show how stacked a stat is.
  const per = useMemo(() => {
    const m: Partial<Record<StatKey, number>> = {};
    for (const k of Object.keys(totals) as StatKey[]) m[k] = Math.max(totals[k]!, ...items.map((i) => (i.totals[k] ?? 0) * 3));
    return m;
  }, [totals, items]);

  return (
    <div className="flex flex-col gap-4">
        <Panel>
            <div className="mb-4 flex flex-wrap gap-2">
              <button className="lol-btn-ghost lol-btn-sm" disabled={!items.length} onClick={() => setBuild([])}>
                <X size={12} /> {t("Clear")}
              </button>
              <button className="lol-btn-ghost lol-btn-sm" disabled={!items.length} onClick={() => setSaving(true)}>
                <Save size={12} /> {t("Save build")}
              </button>
              <button
                className="lol-btn lol-btn-sm"
                disabled={!items.length}
                onClick={() => {
                  setSessionValue("scenario.items", build);
                  useNav.getState().go("scenario");
                }}
              >
                <Play size={12} /> {t("Open in Scenario builder")}
              </button>
              <button
                className="lol-btn-ghost lol-btn-sm"
                disabled={!items.length}
                onClick={() => {
                  setSessionValue(TO_NEW_SET, items.map((i) => i.id));
                  setTab("sets");
                }}
              >
                <ListPlus size={12} /> {t("Make it an item set")}
              </button>
            </div>
          <BuildSlots items={build} byId={byId} shop={shop} version={version} onChange={setBuild} size={60} />
          {items.length > 0 ? (
            <div className="mt-5 grid grid-cols-3 gap-3 border-t border-hex-line pt-4">
              <Big label={t("Total cost")} value={formatNumber(cost)} />
              <Big label={t("Stat value")} value={formatNumber(Math.round(worth))} title={t("Stats priced at the cost of the basic items that sell them; passives are not counted.")} />
              <Big label={t("Gold efficiency")} value={cost ? formatPercent((worth / cost) * 100) : "—"} good={cost > 0 && worth >= cost} />
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-hex-line pt-4 text-[12px] text-grey-faint">
              <span>
                {builds.length > 0
                  ? t("Right-click items in the list to add them, click a slot to choose one, or load a saved build.")
                  : t("Right-click items in the list to add them, or click a slot to choose one.")}
              </span>
            </div>
          )}
        </Panel>
      <div className="grid grid-cols-2 items-start gap-4">
        <Panel title={t("Total stats")}>
          {items.length ? <StatRows totals={totals} max={per} /> : <div className="text-[12px] text-grey-faint">{t("Add items to see what they give together.")}</div>}
        </Panel>
        <Panel title={t("Saved builds")} bodyClassName="p-0">
          {builds.length === 0 && <div className="p-4 text-[12px] text-grey-faint">{t("Saved builds show here.")}</div>}
          {builds.map((b) => (
            <div key={b.id} className="group flex items-center gap-2 border-b border-hex-line px-3 py-2 last:border-0">
              <button className="min-w-0 flex-1 text-left" onClick={() => setBuild(b.items)} title={t("Load")}>
                <div className="truncate text-[12px] text-gold-1">{b.name}</div>
                <div className="mt-1 flex gap-1">
                  {b.items.filter(Boolean).map((id, k) => (
                    <ItemIcon key={k} version={version} id={id} item={byId.get(id)} size={22} />
                  ))}
                </div>
              </button>
              <button className="text-grey-2 opacity-0 hover:text-loss group-hover:opacity-100" onClick={() => remove(b.id)} aria-label={t("Delete")}>
                <X size={14} />
              </button>
            </div>
          ))}
        </Panel>
      </div>
        {items.length > 0 && (
          <Panel title={t("Item by item")} bodyClassName="p-0">
            {items.map((i, k) => {
              const w = goldWorth(i.totals, gold);
              return (
                <div key={`${i.id}-${k}`} className="flex items-start gap-3 border-b border-hex-line px-4 py-3 last:border-0">
                  <ItemIcon version={version} item={i} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] text-gold-1">{i.name}</div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-grey-1">
                      {i.stats.map((s, n) => (
                        <span key={n}>{s.key ? `${formatStat(s.key, s.value)} ${statLabel(s.key)}` : s.text}</span>
                      ))}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[12px] tabular-nums">
                    <div className="text-gold-3">{formatNumber(i.gold.total)}</div>
                    {w > 0 && i.gold.total > 0 && <div className="text-[11px] text-grey-faint">{formatPercent((w / i.gold.total) * 100)}</div>}
                  </div>
                </div>
              );
            })}
          </Panel>
        )}
      <ConfirmDialog
        open={saving}
        title={t("Save build")}
        confirmLabel={t("Save")}
        confirmDisabled={!name.trim()}
        onCancel={() => setSaving(false)}
        onConfirm={() => {
          save(name.trim(), build);
          setSaving(false);
          setName("");
          notify.success(t("Build saved"));
        }}
      >
        <input autoFocus className="lol-input" placeholder={t("Build name")} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <p className="mt-2 text-[11px] text-grey-faint">{t("A build with this name is replaced.")}</p>
      </ConfirmDialog>
    </div>
  );
}

function Big({ label, value, good, title }: { label: string; value: string; good?: boolean; title?: string }) {
  return (
    <div title={title}>
      <div className="text-[11px] uppercase tracking-[0.08em] text-grey-faint">{label}</div>
      <div className={`mt-1 font-display text-[22px] font-bold tabular-nums ${good ? "text-[#7fe39a]" : "text-gold-1"}`}>{value}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Patch changes                                                       */
/* ------------------------------------------------------------------ */

function foldSearch(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

interface SuggestItem {
  id: string;
  name: string;
  search?: string;
  changed?: boolean;
}

function ItemSuggestInput({
  items,
  version,
  value,
  onChange,
  placeholder,
  className = "w-56",
}: {
  items: SuggestItem[];
  version: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const matches = useMemo(() => {
    const dedup = new Map<string, SuggestItem>();
    for (const it of items) {
      const prev = dedup.get(it.id);
      if (!prev || (it.changed && !prev.changed)) dedup.set(it.id, it);
    }
    const q = foldSearch(value.trim());
    const loc = localeTag();
    const filtered = [...dedup.values()].filter((it) => {
      if (!q) return true;
      return foldSearch(it.name).includes(q) || (it.search ? foldSearch(it.search).includes(q) : false) || it.id === q;
    });
    filtered.sort((a, b) => {
      const aChanged = a.changed ? 0 : 1;
      const bChanged = b.changed ? 0 : 1;
      if (aChanged !== bChanged) return aChanged - bChanged;
      if (q) {
        const aPrefix = foldSearch(a.name).startsWith(q) ? 0 : 1;
        const bPrefix = foldSearch(b.name).startsWith(q) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      }
      return a.name.localeCompare(b.name, loc);
    });
    return filtered.slice(0, 30);
  }, [items, value]);

  const showMenu = open && matches.length > 0;

  const updatePos = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const EDGE = 8;
    const GAP = 4;
    const MAX_H = 260;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = Math.max(0, vh - rect.bottom - EDGE - GAP);
    const spaceAbove = Math.max(0, rect.top - EDGE - GAP);
    const flipUp = spaceBelow < 160 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(80, Math.min(MAX_H, flipUp ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 240);
    const clampedW = Math.min(width, vw - EDGE * 2);
    const left = Math.max(EDGE, Math.min(rect.left, vw - EDGE - clampedW));
    setPos({
      left,
      ...(flipUp ? { bottom: vh - rect.top + GAP } : { top: rect.bottom + GAP }),
      width: clampedW,
      maxHeight,
    });
  }, []);

  useLayoutEffect(() => {
    if (!showMenu) {
      setPos(null);
      return;
    }
    updatePos();
  }, [showMenu, matches.length, value, updatePos]);

  useLayoutEffect(() => {
    if (!showMenu || highlighted < 0) return;
    const box = listRef.current;
    const item = optionRefs.current[highlighted];
    if (!box || !item) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  }, [showMenu, highlighted]);

  useEffect(() => {
    if (!showMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (inputRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && listRef.current && (target === listRef.current || listRef.current.contains(target))) return;
      setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [showMenu]);

  const choose = (name: string) => {
    onChange(name);
    setOpen(false);
    setHighlighted(-1);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      if (!matches.length) return;
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlighted(0);
      } else {
        setHighlighted((i) => (i + 1) % matches.length);
      }
    } else if (e.key === "ArrowUp" && showMenu) {
      e.preventDefault();
      setHighlighted((i) => (i <= 0 ? matches.length - 1 : i - 1));
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setHighlighted(-1);
    } else if (e.key === "Enter" && showMenu) {
      const pick = highlighted >= 0 ? matches[highlighted] : matches[0];
      if (pick) {
        e.preventDefault();
        choose(pick.name);
      }
    } else if (e.key === "Tab" && showMenu) {
      const pick = highlighted >= 0 ? matches[highlighted] : matches[0];
      if (pick && foldSearch(pick.name) !== foldSearch(value.trim())) {
        e.preventDefault();
        choose(pick.name);
      } else {
        setOpen(false);
      }
    }
  };

  return (
    <div className={`relative ${className}`}>
      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
      <input
        ref={inputRef}
        className={`lol-input pl-9 ${value ? "pr-8" : ""}`}
        placeholder={placeholder}
        value={value}
        spellCheck={false}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlighted(-1);
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={showMenu}
        aria-autocomplete="list"
      />
      {value && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange("");
            setHighlighted(-1);
            setOpen(true);
            inputRef.current?.focus();
          }}
          aria-label={t("Clear")}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-grey-2 hover:text-gold-1"
        >
          <X size={13} />
        </button>
      )}
      {showMenu &&
        createPortal(
          <div
            ref={listRef}
            role="listbox"
            style={
              pos
                ? { left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxHeight }
                : { left: -9999, top: -9999, visibility: "hidden" }
            }
            className="fixed z-[110] overflow-y-auto border border-gold-5 bg-hex-black py-1 shadow-xl shadow-black/80"
          >
            {matches.map((it, idx) => {
              const active = foldSearch(it.name) === foldSearch(value.trim());
              const isHighlighted = idx === highlighted;
              return (
                <button
                  key={it.id}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(it.name);
                  }}
                  onMouseEnter={() => setHighlighted(idx)}
                  className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                    active ? "bg-gold-6 text-gold-1" : isHighlighted ? "bg-hex-raised text-gold-1" : it.changed === false ? "text-grey-faint hover:bg-hex-raised hover:text-gold-1" : "text-grey-1 hover:bg-hex-raised hover:text-gold-1"
                  }`}
                >
                  <ItemIcon version={version} id={it.id} size={22} />
                  <span className="min-w-0 flex-1 truncate">{it.name}</span>
                  {it.changed && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold-3" />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}

interface PatchSection {
  version: string;
  older: string;
  items: ReturnType<typeof diffAll>;
}

function ChangesTab({ map, keep, shop, byId, version, locale }: { map: ShopId; keep: (id: string, item: DDItem) => boolean; shop: Item[]; byId: Map<string, Item>; version: string; locale: string }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const [versions, setVersions] = useState<string[] | null>(null);
  const [startSel, setStartSel] = useSessionState<string | null>("items.changesStart", null);
  const [endSel, setEndSel] = useSessionState<string | null>("items.changesEnd", null);
  const [viewMode, setViewMode] = useSessionState<"patch" | "item">("items.changesView", "patch");
  const [q, setQ] = useState("");
  const reduceMotion = useReduceMotion();
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [state, setState] = useState<{ key: string; sections: PatchSection[] | null; error: string | null }>({
    key: "",
    sections: null,
    error: null,
  });

  useEffect(() => {
    void ddVersions().then((all) => {
      const start = Math.max(0, all.indexOf(version));
      // Patches since 2023 (older files describe a very different item system).
      setVersions(all.slice(start).filter((v) => Number(v.split(".")[0]) >= 13 && !v.includes("lolpatch")));
    }).catch((e) => setState({ key: "", sections: null, error: errorMessage(e) }));
  }, [version]);

  const startIdx = useMemo(() => {
    if (!versions?.length) return 0;
    const i = startSel ? versions.indexOf(startSel) : 0;
    return i >= 0 && i < versions.length - 1 ? i : 0;
  }, [versions, startSel]);

  const endIdx = useMemo(() => {
    if (!versions?.length) return 0;
    const i = endSel ? versions.indexOf(endSel) : -1;
    if (i > startIdx) return i;
    return Math.min(versions.length - 1, startIdx + 1);
  }, [versions, endSel, startIdx]);

  const startV = versions?.[startIdx] ?? null;
  const endV = endIdx > startIdx ? (versions?.[endIdx] ?? null) : null;
  const key = `${startV}>${endV}>${map}`;

  useEffect(() => {
    if (!versions || !startV || !endV || endIdx <= startIdx) return;
    const range = versions.slice(startIdx, endIdx + 1);
    let alive = true;
    setState({ key, sections: null, error: null });
    setProgress({ done: 0, total: range.length });

    void (async () => {
      try {
        const loaded = new Map<string, Record<string, DDItem>>();
        let idx = 0;
        let done = 0;
        const worker = async () => {
          while (idx < range.length && alive) {
            const v = range[idx++]!;
            const data = await loadItems(v, locale).catch((err) => {
              if (locale !== "en_US") return loadItems(v, "en_US");
              throw err;
            });
            loaded.set(v, data);
            done += 1;
            if (alive) setProgress({ done, total: range.length });
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, range.length) }, worker));
        if (!alive) return;

        const sections: PatchSection[] = [];
        for (let k = 0; k < range.length - 1; k++) {
          const newerVer = range[k]!;
          const olderVer = range[k + 1]!;
          const newerData = loaded.get(newerVer);
          const olderData = loaded.get(olderVer);
          if (!newerData || !olderData) continue;
          const items = diffAll(olderData, newerData, keep);
          if (items.length > 0) {
            sections.push({ version: newerVer, older: olderVer, items });
          }
        }
        setState({ key, sections, error: null });
      } catch (e) {
        if (alive) setState({ key, sections: null, error: errorMessage(e) });
      }
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keep follows map (in key)
  }, [versions, startV, endV, startIdx, endIdx, locale, key]);

  const rawSections = state.key === key ? state.sections : null;
  const changedItemIds = useMemo(() => {
    const mapById = new Map<string, { id: string; name: string }>();
    for (const sec of rawSections ?? []) {
      for (const it of sec.items) {
        if (!mapById.has(it.id)) mapById.set(it.id, { id: it.id, name: it.name });
      }
    }
    return mapById;
  }, [rawSections]);

  const suggestItems = useMemo<SuggestItem[]>(() => {
    const out: SuggestItem[] = [...changedItemIds.values()].map((x) => ({
      id: x.id,
      name: x.name,
      search: byId.get(x.id)?.search,
      changed: true,
    }));
    for (const it of shop) {
      const id = it.raw ?? it.id;
      if (!changedItemIds.has(id)) out.push({ id, name: it.name, search: it.search, changed: false });
    }
    return out;
  }, [changedItemIds, shop, byId]);

  const s = foldSearch(q.trim());
  const matchesItemQuery = (x: { id: string; name: string }) => {
    if (!s) return true;
    const extra = byId.get(x.id)?.search;
    return foldSearch(x.name).includes(s) || (extra ? foldSearch(extra).includes(s) : false) || x.id === s;
  };

  const filteredSections = useMemo(() => {
    if (!rawSections) return null;
    if (!s) return rawSections;
    return rawSections
      .map((sec) => ({ ...sec, items: sec.items.filter(matchesItemQuery) }))
      .filter((sec) => sec.items.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawSections, s, byId]);

  const byItemEntries = useMemo(() => {
    if (!filteredSections) return null;
    const loc = localeTag();
    const mapItems = new Map<
      string,
      { id: string; name: string; latestVersion: string; entries: { version: string; older: string; changes: PatchSection["items"][number]["changes"] }[] }
    >();
    for (const sec of filteredSections) {
      for (const it of sec.items) {
        let rec = mapItems.get(it.id);
        if (!rec) {
          rec = { id: it.id, name: it.name, latestVersion: sec.version, entries: [] };
          mapItems.set(it.id, rec);
        }
        rec.entries.push({ version: sec.version, older: sec.older, changes: it.changes });
      }
    }
    return [...mapItems.values()].sort((a, b) => a.name.localeCompare(b.name, loc));
  }, [filteredSections]);

  const applyPreset = (steps: number) => {
    if (!versions?.length || versions.length < 2) return;
    setStartSel(versions[0]!);
    setEndSel(versions[Math.min(versions.length - 1, steps)]!);
  };

  const activeSteps = endIdx - startIdx;
  const totalUniqueItems = byItemEntries?.length ?? 0;
  const totalPatchCount = filteredSections?.length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <Panel bodyClassName="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 text-[12px] text-grey-1">
              <span className="text-[11px] font-semibold uppercase tracking-client text-grey-faint">{t("Older patch")}</span>
              <Select
                className="w-28"
                size="sm"
                placeholder="—"
                disabled={!versions?.length}
                value={endV ?? ""}
                onChange={setEndSel}
                options={(versions ?? []).slice(startIdx + 1).map((v) => ({ value: v, label: patchLabel(v) }))}
              />
            </label>
            <span className="text-grey-faint">→</span>
            <label className="flex items-center gap-2 text-[12px] text-grey-1">
              <span className="text-[11px] font-semibold uppercase tracking-client text-grey-faint">{t("Newer patch")}</span>
              <Select
                className="w-28"
                size="sm"
                placeholder="—"
                disabled={!versions?.length}
                value={startV ?? ""}
                onChange={(v) => {
                  setStartSel(v);
                  if (versions) {
                    const nextStart = versions.indexOf(v);
                    if (endSel && versions.indexOf(endSel) <= nextStart) {
                      setEndSel(versions[nextStart + 1] ?? null);
                    }
                  }
                }}
                options={(versions ?? []).slice(0, -1).map((v) => ({ value: v, label: patchLabel(v) }))}
              />
            </label>

            <div className="ml-1 flex flex-wrap items-center gap-1">
              {[
                { steps: 1, label: t("Last patch") },
                { steps: 3, label: t("Last 3 patches") },
                { steps: 5, label: t("Last 5 patches") },
              ].map((preset) => {
                const maxAvail = versions ? versions.length - 1 : 1;
                const clampedSteps = Math.min(maxAvail, preset.steps);
                const active = startIdx === 0 && activeSteps === clampedSteps;
                return (
                  <button
                    key={preset.steps}
                    type="button"
                    disabled={!versions || versions.length < 2}
                    onClick={() => applyPreset(preset.steps)}
                    className={`relative h-7 border px-2.5 text-[11px] font-medium transition-colors ${
                      active ? "border-transparent text-gold-1" : "border-hex-line bg-hex-black/60 text-grey-1 hover:border-gold-4 hover:text-gold-1"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutDependency={0} layoutId={`item-changes-preset-${rail}`}
                        className="absolute -inset-px border border-gold-3 bg-gold-6"
                        transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: EASE }}
                      />
                    )}
                    <span className="relative">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-8 items-stretch border border-hex-line2 bg-hex-black/80 p-0.5">
              {(
                [
                  { id: "patch", label: t("By patch") },
                  { id: "item", label: t("By item") },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`relative flex h-full items-center px-3 text-[11px] font-medium transition-colors ${
                    viewMode === m.id ? "text-gold-1" : "text-grey-2 hover:text-gold-1"
                  }`}
                >
                  {viewMode === m.id && (
                    <motion.span
                      layoutDependency={0} layoutId={`item-changes-view-${rail}`}
                      className="absolute inset-0 border border-gold-4/70 bg-gold-6/80"
                      transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: EASE }}
                    />
                  )}
                  <span className="relative">{m.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hex-line/70 pt-3">
          <ItemSuggestInput
            className="w-full sm:w-72"
            items={suggestItems}
            version={startV ?? version}
            value={q}
            onChange={setQ}
            placeholder={t("Search changed items")}
          />
          {filteredSections && (
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-grey-faint tabular-nums">
              <span>{t("{n} items changed", { n: totalUniqueItems })}</span>
              {activeSteps > 1 && (
                <>
                  <span>·</span>
                  <span>{t("{n} patches scanned", { n: activeSteps })}</span>
                </>
              )}
              {totalPatchCount > 0 && activeSteps > 1 && (
                <>
                  <span>·</span>
                  <span className="text-gold-2">{t("{n} patches with changes", { n: totalPatchCount })}</span>
                </>
              )}
            </div>
          )}
        </div>
      </Panel>

      {state.error && (
        <Panel>
          <InlineError message={state.error} />
        </Panel>
      )}

      {!filteredSections && !state.error && (
        <Panel>
          <div className="flex h-44 flex-col items-center justify-center gap-2.5 text-[12px] text-grey-faint">
            <Spinner size={22} />
            {progress.total > 2 && (
              <span>{t("Scanning patches {done}/{total}", { done: progress.done, total: progress.total })}</span>
            )}
          </div>
        </Panel>
      )}

      {filteredSections && filteredSections.length === 0 && (
        <Panel>
          <div className="p-8 text-center text-[12px] text-grey-faint">
            {s && changedItemIds.size > 0 ? t("No items match.") : t("No item changes between these patches.")}
            {!s && startIdx === 0 && activeSteps < 3 && (versions?.length ?? 0) > 3 && (
              <div className="mt-3">
                <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => applyPreset(3)}>
                  <History size={12} /> {t("Look at the last 3 patches")}
                </button>
              </div>
            )}
          </div>
        </Panel>
      )}

      {filteredSections && filteredSections.length > 0 && viewMode === "patch" && (
        <FadeSwitch id={`patch|${key}`} className="flex flex-col gap-4">
          {filteredSections.map((sec) => (
            <Panel
              key={`${sec.older}>${sec.version}`}
              title={
                <span className="flex items-center gap-2">
                  <span>{t("Patch {patch}", { patch: patchLabel(sec.version) })}</span>
                  <span className="font-sans text-[11px] font-normal text-grey-faint">
                    ({patchLabel(sec.older)} → {patchLabel(sec.version)})
                  </span>
                </span>
              }
              actions={
                <span className="border border-gold-5/50 bg-gold-6/20 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-gold-1">
                  {t("{n} items##shop", { n: sec.items.length })}
                </span>
              }
              bodyClassName="p-0"
            >
              <div className="grid grid-cols-1 gap-px bg-hex-line">
                {sec.items.map((x) => (
                  <div key={`${sec.version}-${x.id}`} className="flex gap-3 bg-hex-panel p-4">
                    <ItemIcon version={sec.version} id={x.id} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 text-[13px] font-semibold text-gold-1">{x.name}</div>
                      <ChangeList changes={x.changes} byId={byId} version={sec.version} older={sec.older} />
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          ))}
        </FadeSwitch>
      )}

      {byItemEntries && byItemEntries.length > 0 && viewMode === "item" && (
        <FadeSwitch id={`item|${key}`} className="flex flex-col gap-4">
          {byItemEntries.map((itemEntry) => (
            <Panel key={itemEntry.id} bodyClassName="p-4">
              <div className="flex items-center gap-3 border-b border-hex-line pb-3">
                <ItemIcon version={itemEntry.latestVersion} id={itemEntry.id} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold text-gold-1">{itemEntry.name}</div>
                  <div className="text-[11px] text-grey-faint">
                    {t("Changed in {n} patches", { n: itemEntry.entries.length })}
                  </div>
                </div>
              </div>
              <ol className="relative mt-3 flex flex-col gap-3.5 border-l border-gold-5/70 pl-4">
                {itemEntry.entries.map((entry) => (
                  <li key={`${itemEntry.id}-${entry.version}`} className="relative">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rotate-45 border border-gold-3 bg-hex-black" />
                    <div className="mb-1 flex items-center gap-2 font-display text-[11.5px] font-bold tracking-client text-gold-2">
                      <span>{t("Patch {patch}", { patch: patchLabel(entry.version) })}</span>
                      <span className="font-sans text-[10.5px] font-normal text-grey-faint">
                        ({patchLabel(entry.older)} → {patchLabel(entry.version)})
                      </span>
                    </div>
                    <ChangeList changes={entry.changes} byId={byId} version={entry.version} older={entry.older} />
                  </li>
                ))}
              </ol>
            </Panel>
          ))}
        </FadeSwitch>
      )}
    </div>
  );
}
