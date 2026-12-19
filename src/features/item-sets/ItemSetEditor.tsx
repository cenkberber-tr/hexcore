// One item set, laid out like the client's editor: filters on the left, the shop's items with the
// picked one's recipe in the middle, the set's blocks on the right, and above them its name, maps,
// champions and buttons. Items are dragged into blocks (or right-clicked into the lit one), between
// blocks, and back to the list to take them out. Nothing is sent until Save.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Copy, Eraser, Pencil, Search, Trash2, Upload, X } from "lucide-react";
import { motion } from "framer-motion";
import { GameText } from "@/components/GameText";
import { RoundChampionIcon } from "@/components/league";
import { Collapse, DURATION, useTransition } from "@/components/motion";
import { ToolbarPopover } from "@/components/Popover";
import { Checkbox, GameImage, Select } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import {
  addBlock,
  addItem,
  changeCount,
  gridItems,
  isListed,
  isTrinket,
  ITEM_FILTERS,
  MAX_TITLE,
  moveBlock,
  moveItem,
  onMap,
  removeItem,
  renameBlock,
  setSlot,
  slotKey,
  slotOf,
  toggleChampion,
  toggleMap,
  type ClientItem,
  type ItemSet,
  type ItemSort,
} from "@/lib/itemSets";
import { playSound } from "@/lib/sounds";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";
import { ChampionPicker, COLLECTIONS, MapMarks, MenuButton, RoundButton } from "./parts";

const FILTER_LABEL: Record<string, string> = {
  Damage: tk("Attack Damage"),
  CriticalStrike: tk("Critical Strike"),
  AttackSpeed: tk("Attack Speed"),
  OnHit: tk("On-Hit Effects"),
  ArmorPenetration: tk("Armor Penetration"),
  SpellDamage: tk("Ability Power"),
  Mana: tk("Mana & Regeneration"),
  MagicPenetration: tk("Magic Penetration"),
  Health: tk("Health & Regeneration"),
  Armor: tk("Armor"),
  SpellBlock: tk("Magic Resist"),
  AbilityHaste: tk("Ability Haste"),
  Movement: tk("Movement"),
  LifeSteal: tk("Life Steal & Vamp"),
};
const SORTS: { value: ItemSort; label: string }[] = [
  { value: "gold_asc", label: tk("Gold ▲") },
  { value: "gold_desc", label: tk("Gold ▼") },
  { value: "name_asc", label: tk("Name ▲") },
  { value: "name_desc", label: tk("Name ▼") },
];
const SLOTS = [0, 1, 2, 3, 4, 5];

/** Where an item card's hints come from: the list, a recipe, or a block. */
type Source = "list" | "recipe" | "block";
interface Dragged {
  id: number;
  from?: { block: number; index: number };
}
/** Where a drop would go: a block (before place `at`), a new block, or back to the list. */
type Over = { kind: "block"; block: number; at: number } | { kind: "new" } | { kind: "list" } | null;

const price = (i: ClientItem) => (i.priceTotal ? formatNumber(i.priceTotal) : t("Free"));
const sameOver = (a: Over, b: Over) => a === b || JSON.stringify(a) === JSON.stringify(b);

export interface EditorProps {
  set: ItemSet;
  sets: ItemSet[];
  dirty: boolean;
  saving: boolean;
  full: boolean;
  maxBlocks: number;
  sharing: boolean;
  renaming: boolean;
  slots: boolean;
  items: ClientItem[];
  byId: Map<number, ClientItem>;
  onChange: (f: (set: ItemSet) => ItemSet) => void;
  /** Checks the name with the client, and says no itself. */
  nameAllowed: (name: string) => Promise<boolean>;
  onSave: () => void;
  onBack: () => void;
  onSelect: (uid: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClear: () => void;
  onDeleteBlock: (block: number) => void;
  onCopy: () => void;
  onFile: () => void;
}

export function ItemSetEditor(p: EditorProps) {
  const { set, items, byId, onChange, maxBlocks } = p;
  const champions = useChampions();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
  const [sort, setSort] = useSessionState<string>("itemSets.itemSort", "gold_asc");
  const [recipe, setRecipe] = useState<ClientItem | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [picking, setPicking] = useState(false);
  const champButton = useRef<HTMLButtonElement>(null);
  const [lit, setLit] = useState(Math.max(0, set.blocks.length - 1));
  const sections = useRef<HTMLDivElement>(null);
  const block = Math.min(lit, set.blocks.length - 1);

  // Another set: its last block is lit, and what was open here closes.
  const uid = set.uid;
  useEffect(() => {
    setLit(Number.MAX_SAFE_INTEGER);
    setRenaming(false);
    setPicking(false);
    if (sections.current) sections.current.scrollTop = 0;
  }, [uid]);

  const shown = useMemo(() => gridItems(items, { query, filters, sort: sort as ItemSort, locale: localeTag() }), [items, query, filters, sort]);

  const scrollToEnd = () => requestAnimationFrame(() => sections.current?.scrollTo({ top: sections.current.scrollHeight, behavior: "smooth" }));
  const newBlock = (s: ItemSet, id: number) => addBlock(s, t("New Block"), [{ id: String(id), count: 1 }]);

  /** Right click: into the lit block, or a new one when there is none. */
  const addToLit = (i: ClientItem) => {
    playSound("drop");
    onChange((s) => (s.blocks.length ? addItem(s, Math.min(lit, s.blocks.length - 1), { id: String(i.id), count: 1 }) : newBlock(s, i.id)));
  };
  const addRef = useRef(addToLit);
  addRef.current = addToLit;
  const onAdd = useCallback((i: ClientItem) => addRef.current(i), []);

  /* Dragging -------------------------------------------------------- */
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [over, setOver] = useState<Over>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  /** A drag just ended on what it began on: that press isn't a click. */
  const wasDrag = useRef(false);
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);

  const drop = (d: Dragged, to: Over) => {
    if (!to) return;
    playSound("drop");
    const item = { id: String(d.id), count: 1 };
    if (to.kind === "list") {
      if (d.from) onChange((s) => removeItem(s, d.from!.block, d.from!.index));
    } else if (to.kind === "block") {
      setLit(to.block);
      onChange((s) => (d.from ? moveItem(s, d.from, to) : addItem(s, to.block, item, to.at)));
    } else if (set.blocks.length < maxBlocks) {
      setLit(Number.MAX_SAFE_INTEGER);
      onChange((s) => (d.from ? moveItem(addBlock(s, t("New Block")), d.from, { block: s.blocks.length, at: 0 }) : newBlock(s, d.id)));
      scrollToEnd();
    }
  };
  const dropRef = useRef(drop);
  dropRef.current = drop;

  const onGrab = useCallback((e: ReactPointerEvent, d: Dragged) => {
    wasDrag.current = false;
    if (e.button !== 0) return;
    const from = { x: e.clientX, y: e.clientY };
    let on = false;
    let target: Over = null;
    const move = (ev: PointerEvent) => {
      if (!on) {
        if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
        on = true;
        wasDrag.current = true;
        playSound("drag");
        setDragged(d);
      }
      at.current = { x: ev.clientX, y: ev.clientY };
      if (ghost.current) ghost.current.style.transform = `translate(${ev.clientX - 23}px, ${ev.clientY - 23}px)`;
      // Near the ends of the blocks they scroll along.
      const box = sections.current?.getBoundingClientRect();
      if (box && ev.clientX > box.left && ev.clientX < box.right) {
        if (ev.clientY > box.top - 20 && ev.clientY < box.top + 35) sections.current!.scrollTop -= 12;
        else if (ev.clientY > box.bottom - 35 && ev.clientY < box.bottom + 10) sections.current!.scrollTop += 12;
      }
      const next = targetAt(ev.clientX, ev.clientY);
      if (!sameOver(next, target)) setOver((target = next));
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", end);
      setDragged(null);
      setOver(null);
    };
    const up = () => {
      end();
      if (on) dropRef.current(d, target);
    };
    stop.current = end;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", end);
  }, []);
  useLayoutEffect(() => {
    if (dragged && ghost.current) ghost.current.style.transform = `translate(${at.current.x - 23}px, ${at.current.y - 23}px)`;
  }, [dragged]);

  /* The card over a hovered item ------------------------------------ */
  const [card, setCard] = useState<{ item: ClientItem; box: DOMRect; source: Source } | null>(null);
  const onHover = useCallback((item: ClientItem | null, el?: Element, source: Source = "list") => setCard(item && el ? { item, box: el.getBoundingClientRect(), source } : null), []);
  const onPick = useCallback((i: ClientItem) => {
    if (!wasDrag.current) setRecipe(i);
  }, []);

  /* Item slots ------------------------------------------------------ */
  const { data: input } = useLcuQuery<{ GameEvents?: Record<string, string> }>("/lol-game-settings/v1/input-settings", { retry: false });
  const [slotFor, setSlotFor] = useState<{ id: string; el: HTMLElement } | null>(null);
  const slotAnchor = useMemo(() => ({ current: slotFor?.el ?? null }), [slotFor]);
  const closeSlots = useCallback(() => setSlotFor(null), []);
  const closePicker = useCallback(() => setPicking(false), []);

  const names = p.sets.map((s) => ({ value: s.uid, label: s.uid === uid ? set.title : s.title }));
  const firstChampion = set.associatedChampions[0];

  return (
    <div className="flex h-[calc(100vh-168px)] min-h-[470px] w-full max-w-[1010px] flex-col">
      {/* Name, maps, champions, buttons */}
      <div className="flex h-[36px] shrink-0 items-center gap-[8px]">
        <RoundButton icon={<ArrowLeft size={14} />} title={t("Back to all item sets")} onClick={p.onBack} />
        {p.renaming && <RoundButton icon={<Pencil size={12} />} title={t("Rename the item set")} onClick={() => setRenaming(true)} />}
        {renaming ? (
          <NameInput
            className="h-[32px] w-[280px]"
            value={set.title}
            onDone={(name) => {
              setRenaming(false);
              if (name && name !== set.title) void p.nameAllowed(name).then((ok) => ok && onChange((s) => (s.uid === uid ? { ...s, title: name } : s)));
            }}
          />
        ) : (
          <Select size="sm" className="w-[280px]" aria-label={t("Item set")} value={uid} onChange={p.onSelect} options={names} />
        )}
        <div className="ml-auto flex items-center">
          <MapMarks size={30} gap={6} isOn={(m) => onMap(set, m)} onToggle={(m) => onChange((s) => toggleMap(s, m))} />
          <button
            ref={champButton}
            type="button"
            title={firstChampion ? t("Choose the champions this set is for") : t("For all champions")}
            onClick={() => setPicking((o) => !o)}
            className="ml-[14px] flex min-w-[62px] items-center gap-[6px] transition-[filter] duration-150 hover:brightness-125"
          >
            {firstChampion ? (
              <RoundChampionIcon id={firstChampion} size={30} />
            ) : (
              <span className="flex h-[30px] w-[30px] items-center justify-center overflow-hidden rounded-full border-2 border-[#c8aa6e]">
                <GameImage src={`${COLLECTIONS}/icon-helmet.png`} alt="" className="h-full w-full object-contain" />
              </span>
            )}
            {set.associatedChampions.length > 1 && <span className="text-[12px] text-[#a09b8c]">+{set.associatedChampions.length - 1}</span>}
          </button>
          <div className="ml-[10px] flex items-center gap-[10px]">
            {p.sharing && (
              <MenuButton
                icon={<Upload size={13} />}
                title={p.dirty ? t("Save this set before you export it") : t("Export this set")}
                disabled={p.dirty}
                items={[
                  { label: t("Copy to clipboard"), onClick: p.onCopy },
                  { label: t("Export to a file"), onClick: p.onFile },
                ]}
              />
            )}
            <RoundButton icon={<Copy size={12} />} title={t("Duplicate this set")} disabled={p.full || p.saving} onClick={p.onDuplicate} />
            <RoundButton icon={<Eraser size={13} />} title={t("Clear this set")} disabled={!set.blocks.length} onClick={p.onClear} />
            <RoundButton icon={<Trash2 size={13} />} title={t("Delete this set")} disabled={p.saving} onClick={p.onDelete} />
            <button type="button" className="lol-btn ml-[6px] h-[32px] min-w-[110px]" disabled={!p.dirty || p.saving} onClick={p.onSave}>
              {t("Save")}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-[14px] flex min-h-0 flex-1">
        {/* Filters */}
        <div className="w-[180px] shrink-0">
          <button
            type="button"
            title={t("Clear all filters")}
            disabled={!filters.length}
            onClick={() => setFilters([])}
            className="mb-[10px] h-[20px] font-display text-[12px] font-bold uppercase tracking-[0.075em] text-[#c8aa6e] transition-colors duration-150 hover:text-[#f0e6d2] disabled:text-[#5c5b57]"
          >
            ✕ {t("Clear")}
          </button>
          <div className="flex flex-col gap-[11px] pr-[8px]">
            {ITEM_FILTERS.map((f) => (
              <Checkbox key={f.id} checked={filters.includes(f.id)} onChange={(v) => setFilters((c) => (v ? [...c, f.id] : c.filter((x) => x !== f.id)))} label={t(FILTER_LABEL[f.id]!)} />
            ))}
          </div>
        </div>

        {/* The shop's items, and the picked one's recipe */}
        <div data-item-grid className="flex w-[345px] shrink-0 flex-col">
          <div className="flex w-[307px] shrink-0 gap-[8px]">
            <div className="relative flex-1">
              <Search size={12} className="absolute left-[9px] top-1/2 -translate-y-1/2 text-gold-1" />
              <input className="lol-input h-[32px] pl-[26px] text-[12px]" maxLength={25} placeholder={t("Search items")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <Select size="sm" className="w-[92px]" aria-label={t("Sort")} value={sort} onChange={setSort} options={SORTS.map((s) => ({ value: s.value, label: t(s.label) }))} />
          </div>
          <div className={`relative mt-[10px] min-h-0 w-[322px] flex-1 transition-shadow duration-150 ${over?.kind === "list" && dragged?.from ? "shadow-[0_0_0_1px_#785a28]" : ""}`}>
            <ItemGrid items={shown} onGrab={onGrab} onPick={onPick} onAdd={onAdd} onHover={onHover} />
          </div>
          <Recipe item={recipe} byId={byId} onClose={() => setRecipe(null)} onGrab={onGrab} onPick={onPick} onAdd={onAdd} onHover={onHover} />
        </div>

        {/* The set's blocks */}
        <div className="flex min-w-0 flex-1 flex-col">
          {set.blocks.length > 0 && (
            <div ref={sections} className="mb-[16px] min-h-0 shrink overflow-y-auto" style={{ scrollbarGutter: "stable" }}>
              <div className="flex flex-col gap-[16px]">
                {set.blocks.map((b, bi) => (
                  <section
                    key={bi}
                    data-block={bi}
                    onPointerDown={() => setLit(bi)}
                    className={`relative min-h-[136px] border-2 p-[2px] transition-colors duration-150 ${over?.kind === "block" && over.block === bi ? "border-[#785a28]" : bi === block ? "border-[#0a323c]" : "border-[#1e282d]"}`}
                  >
                    <BlockTitle
                      name={b.type}
                      lit={bi === block}
                      first={bi === 0}
                      last={bi === set.blocks.length - 1}
                      gold={b.items.reduce((sum, i) => sum + (byId.get(Number(i.id))?.priceTotal ?? 0) * i.count, 0)}
                      canRename={p.renaming}
                      onRename={(name) => void p.nameAllowed(name).then((ok) => ok && onChange((s) => (s.uid === uid ? renameBlock(s, bi, name) : s)))}
                      onMove={(by) => {
                        setLit(bi + by);
                        onChange((s) => moveBlock(s, bi, by));
                      }}
                      onRemove={() => p.onDeleteBlock(bi)}
                    />
                    <div className="flex min-h-[85px] flex-wrap pl-[26px]">
                      {b.items.map((i, n) => {
                        const item = byId.get(Number(i.id));
                        // An item the client no longer knows isn't drawn, as there; it stays in the set.
                        if (!item) return null;
                        const slot = slotOf(set, i.id);
                        const stacks = item.maxStacks > 1;
                        return (
                          <div key={n} data-tile={n} className={`group relative mr-[28px] mt-[12px] w-[48px] transition-opacity duration-100 ${dragged?.from?.block === bi && dragged.from.index === n ? "opacity-30" : ""}`}>
                            {over?.kind === "block" && over.block === bi && (over.at === n || (over.at === b.items.length && n === b.items.length - 1)) && (
                              <span aria-hidden className={`absolute top-0 h-[48px] w-[2px] bg-[#c8aa6e] ${over.at === n ? "-left-[14px]" : "-right-[14px]"}`} />
                            )}
                            <ItemButton
                              item={item}
                              source="block"
                              onGrab={(e) => onGrab(e, { id: item.id, from: { block: bi, index: n } })}
                              onHover={onHover}
                              onClick={() => {
                                if (wasDrag.current) return;
                                if (stacks) onChange((s) => changeCount(s, bi, n, 1, item.maxStacks));
                                else setRecipe(item);
                              }}
                              onRight={() => {
                                setCard(null);
                                onChange((s) => changeCount(s, bi, n, -1, item.maxStacks));
                              }}
                              count={stacks ? i.count : undefined}
                            />
                            {p.slots && isListed(item) && !isTrinket(item) && (
                              <button
                                type="button"
                                title={t("Choose the slot this item goes to")}
                                aria-label={t("Choose the slot this item goes to")}
                                onClick={(e) => setSlotFor({ id: i.id, el: e.currentTarget })}
                                className={`absolute left-1/2 top-[-7px] grid -translate-x-1/2 grid-cols-3 bg-[#010a13] px-[2px] transition-opacity duration-150 group-hover:opacity-100 ${slot === null ? "opacity-0 focus-visible:opacity-100" : "opacity-70"}`}
                              >
                                {SLOTS.map((x) => (
                                  <span key={x} className={`h-[7px] w-[7px] border border-[#010a13] ${x === slot ? "bg-[#f0e6d2]" : "bg-[#5b5a56]"}`} />
                                ))}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            data-new-block
            disabled={set.blocks.length >= maxBlocks}
            onClick={() => {
              setLit(Number.MAX_SAFE_INTEGER);
              onChange((s) => addBlock(s, t("New Block")));
              scrollToEnd();
            }}
            className={`mr-[10px] flex h-[80px] shrink-0 items-center gap-[18px] border-2 px-[25px] text-left text-[14px] leading-[20px] text-[#c89b3c] transition-colors duration-150 disabled:opacity-40 ${over?.kind === "new" ? "border-[#785a28] bg-[#785a28]/10" : "border-[#1e282d] hover:border-[#3c3c41]"}`}
          >
            <img src={`${COLLECTIONS}/images/icon_drop.png`} alt="" draggable={false} className="h-[41px] w-[48px] object-contain" />
            {set.blocks.length >= maxBlocks ? t("This set has as many blocks as it can.") : t("Drag an item here, or click, to make a new block")}
          </button>
        </div>
      </div>

      <ToolbarPopover open={picking} anchorRef={champButton} onClose={closePicker} className="w-[555px]">
        <ChampionPicker selected={set.associatedChampions} onToggle={(id) => onChange((s) => toggleChampion(s, id))} onClear={() => onChange((s) => ({ ...s, associatedChampions: [] }))} />
      </ToolbarPopover>
      <ToolbarPopover open={!!slotFor} anchorRef={slotAnchor} onClose={closeSlots} className="w-[190px]">
        <div className="p-[10px]">
          <div className="mb-[8px] text-center text-[13px] text-[#cdbe91]">{t("Choose an item slot")}</div>
          <div className="grid grid-cols-3 gap-[8px]">
            {SLOTS.map((x) => {
              const key = slotKey(input?.GameEvents?.[`evtUseItem${x + 1}`], x);
              const on = !!slotFor && slotOf(set, slotFor.id) === x;
              return (
                <button
                  key={x}
                  type="button"
                  aria-pressed={on}
                  data-sound="gridClick"
                  onClick={() => {
                    const { id } = slotFor!;
                    onChange((s) => setSlot(s, id, on ? null : x));
                    closeSlots();
                  }}
                  className={`h-[50px] truncate border-2 font-display font-bold uppercase text-[#f0e6d2] transition-colors duration-150 hover:bg-[#f0e6d2]/10 ${on ? "border-[#c8aa6e]" : "border-[#1e282d]"} ${key.length < 3 ? "text-[24px]" : key.length > 5 ? "text-[9px]" : "text-[12px]"}`}
                >
                  {key}
                </button>
              );
            })}
          </div>
        </div>
      </ToolbarPopover>
      {card && !dragged && !slotFor && (
        <ItemCard
          key={`${card.item.id}/${card.box.left}/${card.box.top}`}
          {...card}
          only={{
            champion: card.item.requiredChampion && [...(champions?.values() ?? [])].find((c) => c.alias === card.item.requiredChampion)?.name,
            ally: card.item.requiredAlly && [...(champions?.values() ?? [])].find((c) => c.alias === card.item.requiredAlly)?.name,
          }}
        />
      )}
      {dragged &&
        createPortal(
          <div ref={ghost} className="pointer-events-none fixed left-0 top-0 z-[160] h-[46px] w-[46px] border border-[#c8aa6e] shadow-[0_6px_16px_rgba(0,0,0,0.6)]">
            <GameImage src={lcuAssetUrl(byId.get(dragged.id)?.iconPath)} alt="" className="h-full w-full" />
          </div>,
          document.body,
        )}
    </div>
  );
}

/** What lies under the pointer, as a place to drop on. */
function targetAt(x: number, y: number): Over {
  const el = document.elementFromPoint(x, y);
  if (el?.closest("[data-new-block]")) return { kind: "new" };
  if (el?.closest("[data-item-grid]")) return { kind: "list" };
  const box = el?.closest<HTMLElement>("[data-block]");
  if (!box) return null;
  // Before the first tile whose middle is past the pointer in its row, else at the end.
  const tiles = [...box.querySelectorAll<HTMLElement>("[data-tile]")];
  const next = tiles.find((tile) => {
    const r = tile.getBoundingClientRect();
    return y < r.bottom && x < r.left + r.width / 2;
  });
  const last = tiles[tiles.length - 1];
  return { kind: "block", block: Number(box.dataset.block), at: next ? Number(next.dataset.tile) : last ? Number(last.dataset.tile) + 1 : 0 };
}

/* ---------------------------------------------------------------- */
/* Pieces                                                            */
/* ---------------------------------------------------------------- */

type Hover = (item: ClientItem | null, el?: Element, source?: Source) => void;
interface ItemActions {
  onGrab: (e: ReactPointerEvent, d: Dragged) => void;
  onPick: (i: ClientItem) => void;
  onAdd: (i: ClientItem) => void;
  onHover: Hover;
}

/** An item's picture with its price under it. */
function ItemButton({ item, source, size = 46, count, onGrab, onHover, onClick, onRight, bare }: { item: ClientItem; source: Source; size?: number; count?: number; onGrab: (e: ReactPointerEvent) => void; onHover: Hover; onClick: () => void; onRight: () => void; bare?: boolean }) {
  const removed = !isListed(item);
  return (
    <button
      type="button"
      aria-label={item.name}
      data-sound="gridClick"
      onPointerDown={onGrab}
      onMouseEnter={(e) => onHover(item, e.currentTarget, source)}
      onMouseLeave={() => onHover(null)}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault();
        onRight();
      }}
      className="flex cursor-pointer flex-col items-center"
    >
      <span className={`relative block border p-px transition-[border-color,filter] duration-100 hover:border-[#c8aa6e] hover:brightness-110 ${item.active && !isTrinket(item) ? "border-[#785a28]" : "border-[#3c3732]"}`} style={{ width: size, height: size }}>
        <GameImage src={lcuAssetUrl(item.iconPath)} alt="" className={`h-full w-full ${removed ? "grayscale" : ""}`} />
        {count !== undefined && <span className="absolute bottom-0 right-0 h-[15px] min-w-[15px] bg-[#010a13] px-[3px] text-center text-[12px] leading-[15px] text-[#f0e6d2]">{count}</span>}
      </span>
      {!bare && <span className="mt-[4px] text-[13px] leading-[20px] text-[#a09b8c]">{price(item)}</span>}
    </button>
  );
}

/** Kept apart from the editor, so a drag or a change in the blocks doesn't draw every item again. */
const ItemGrid = memo(function ItemGrid({ items, onGrab, onPick, onAdd, onHover }: { items: ClientItem[] } & ItemActions) {
  if (!items.length) return <div className="pt-[60px] text-center text-[13px] text-[#a09b8c]">{t("No item matches your search.")}</div>;
  return (
    <div className="h-full overflow-y-auto overflow-x-hidden" style={{ scrollbarGutter: "stable" }} onScroll={() => onHover(null)}>
      <div className="grid grid-cols-4">
        {items.map((i) => (
          <div key={i.id} className="h-[78px] w-[48px]">
            <ItemButton item={i} source="list" onGrab={(e) => onGrab(e, { id: i.id })} onHover={onHover} onClick={() => onPick(i)} onRight={() => onAdd(i)} />
          </div>
        ))}
      </div>
    </div>
  );
});

/** What an item builds into, and what it is made of, as a tree. */
function Recipe({ item, byId, onClose, ...actions }: { item: ClientItem | null; byId: Map<number, ClientItem>; onClose: () => void } & ItemActions) {
  // The last one stays drawn while the panel closes.
  const last = useRef(item);
  if (item) last.current = item;
  const it = last.current;
  const into = (it?.to ?? []).map((id) => byId.get(id)).filter((i): i is ClientItem => !!i && isListed(i));
  const icon = (i: ClientItem, size = 35) => (
    <ItemButton item={i} source="recipe" size={size} bare onGrab={(e) => actions.onGrab(e, { id: i.id })} onHover={actions.onHover} onClick={() => actions.onPick(i)} onRight={() => actions.onAdd(i)} />
  );
  const tree = (i: ClientItem, depth: number): ReactNode => {
    const parts = depth < 4 ? i.from.map((id) => byId.get(id)).filter((x): x is ClientItem => !!x) : [];
    return (
      <div className="flex flex-col items-center">
        {icon(i)}
        {parts.length > 0 && (
          <>
            <span className="h-[8px] w-px bg-[#785a28]" />
            <div className="flex">
              {parts.map((c, n) => (
                <div key={n} className="relative flex flex-col items-center px-[4px]">
                  {parts.length > 1 && <span className={`absolute top-0 h-px bg-[#785a28] ${n === 0 ? "left-1/2 right-0" : n === parts.length - 1 ? "left-0 right-1/2" : "inset-x-0"}`} />}
                  <span className="h-[8px] w-px bg-[#785a28]" />
                  {tree(c, depth + 1)}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };
  return (
    <Collapse open={!!item} className="w-[310px] shrink-0">
      {it && (
        <div className="relative border-t border-[#1e282d] pb-[4px] pt-[10px]">
          <button type="button" data-sound="close" title={t("Close the recipe")} aria-label={t("Close the recipe")} onClick={onClose} className="absolute right-0 top-[8px] z-10 text-[#f0e6d2] opacity-80 transition-opacity hover:opacity-100">
            <X size={16} />
          </button>
          {into.length > 0 && (
            <div className="mb-[12px]">
              <div className="mb-[6px] text-[12px] text-[#a09b8c]">{t("Builds into:")}</div>
              <div className="flex max-h-[82px] flex-wrap gap-[6px] overflow-y-auto">{into.map((i) => <span key={i.id}>{icon(i)}</span>)}</div>
            </div>
          )}
          <div className="flex justify-center">{tree(it, 0)}</div>
        </div>
      )}
    </Collapse>
  );
}

function NameInput({ value, onDone, className }: { value: string; onDone: (name: string) => void; className: string }) {
  const [text, setText] = useState(value);
  // Escape and Enter take the field away, which also blurs it: only the first one counts.
  const done = useRef(false);
  const finish = (name: string) => {
    if (done.current) return;
    done.current = true;
    onDone(name.trim());
  };
  return (
    <input
      autoFocus
      className={`lol-input px-[8px] text-[13px] ${className}`}
      maxLength={MAX_TITLE}
      value={text}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(text)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(text);
        else if (e.key === "Escape") finish(value);
      }}
    />
  );
}

function BlockTitle({
  name,
  lit,
  first,
  last,
  gold,
  canRename,
  onRename,
  onMove,
  onRemove,
}: {
  name: string;
  lit: boolean;
  first: boolean;
  last: boolean;
  /** What the whole block costs; Hexcore's own. */
  gold: number;
  canRename: boolean;
  onRename: (name: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const arrow = "h-0 w-0 border-x-[6px] border-x-transparent opacity-80 transition-opacity hover:opacity-100 disabled:opacity-100";
  if (editing)
    return (
      <NameInput
        className="h-[25px]"
        value={name}
        onDone={(v) => {
          setEditing(false);
          if (v && v !== name) onRename(v);
        }}
      />
    );
  return (
    <div className={`flex h-[25px] items-center gap-[8px] px-[8px] transition-colors duration-150 ${lit ? "bg-[#0a323c]" : "bg-[#1e282d]"}`}>
      {canRename && (
        <button type="button" title={t("Edit the block's name")} aria-label={t("Edit the block's name")} onClick={() => setEditing(true)} className="shrink-0 text-[#cdbe91] transition-colors hover:text-[#f0e6d2]">
          <Pencil size={11} />
        </button>
      )}
      <span className="min-w-0 flex-1 truncate font-display text-[12px] font-bold uppercase tracking-[0.0375em] text-[#f0e6d2]" onDoubleClick={() => canRename && setEditing(true)}>
        {name}
      </span>
      {gold > 0 && (
        <span className="shrink-0 text-[12px] text-[#c8aa6e]" title={t("Cost of the whole block")}>
          {t("{n} gold", { n: formatNumber(gold) })}
        </span>
      )}
      <div className="flex shrink-0 items-center gap-[8px]">
        <button type="button" title={t("Move the block up")} aria-label={t("Move the block up")} disabled={first} onClick={() => onMove(-1)} className={`${arrow} border-b-[10px] ${first ? "border-b-[#5c5b57]" : "border-b-[#f0e6d2]"}`} />
        <button type="button" title={t("Move the block down")} aria-label={t("Move the block down")} disabled={last} onClick={() => onMove(1)} className={`${arrow} border-t-[10px] ${last ? "border-t-[#5c5b57]" : "border-t-[#f0e6d2]"}`} />
        <button type="button" title={t("Remove the block")} aria-label={t("Remove the block")} onClick={onRemove} className="text-[#f0e6d2] opacity-80 transition-opacity hover:opacity-100">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

const HINTS: Record<Source, string[]> = {
  list: [tk("Drag and drop to add it to a block"), tk("Right-click to add it to the highlighted block"), tk("Left-click to see its recipe")],
  recipe: [tk("Drag and drop to add it to a block"), tk("Right-click to add it to the highlighted block"), tk("Left-click to see its recipe")],
  block: [tk("Left-click to see its recipe"), tk("Drag it back to the list or right-click to remove it")],
};
const STACK_HINTS = [tk("Left or right-click to change the amount"), tk("Drag it back to the list to remove it")];

/** The card beside a hovered item: to its left as in the client, to its right where there is no room. */
function ItemCard({ item, box, source, only }: { item: ClientItem; box: DOMRect; source: Source; only: { champion?: string; ally?: string } }) {
  const el = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const fade = useTransition(DURATION.fade);
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = el.current!;
    const left = box.left - w - 10;
    setPos({ left: left >= 8 ? left : box.right + 10, top: Math.max(8, Math.min(box.top + box.height / 2 - h / 2, window.innerHeight - h - 8)) });
  }, [box]);
  const hints = source === "block" && item.maxStacks > 1 ? STACK_HINTS : HINTS[source];
  return createPortal(
    <motion.div
      ref={el}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={fade}
      className="pointer-events-none fixed z-[200] w-[325px] border-2 border-[#463714] bg-[#010a13] p-[16px] text-[12px] leading-[16px] text-[#f0e6d2]"
      style={pos ?? { left: -9999, top: 0 }}
    >
      <div className="flex gap-[10px]">
        <span className="h-[42px] w-[42px] shrink-0 border border-[#3c3c41] p-px">
          <GameImage src={lcuAssetUrl(item.iconPath)} alt="" className={`h-full w-full ${isListed(item) ? "" : "grayscale"}`} />
        </span>
        <div className="min-w-0">
          <div className="font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.0375em]">{item.name}</div>
          <div className="mt-[6px] text-[#c8aa6e]">{price(item)}</div>
        </div>
      </div>
      {!isListed(item) && <div className="mt-[12px] text-[#be1e37]">{t("This item was removed and is no longer in the game")}</div>}
      <div className="mt-[12px]">
        <GameText markup={item.description} />
      </div>
      {only.champion && <div className="mt-[10px] text-[#c89b3c]">{t("Only usable by {champion}", { champion: only.champion })}</div>}
      {only.ally && <div className="mt-[10px] text-[#c89b3c]">{t("Only usable when {champion} is your teammate", { champion: only.ally })}</div>}
      <div className="mt-[12px] text-[#0ac8b9]">
        {hints.map((h) => (
          <div key={h}>{t(h)}</div>
        ))}
      </div>
    </motion.div>,
    document.body,
  );
}
