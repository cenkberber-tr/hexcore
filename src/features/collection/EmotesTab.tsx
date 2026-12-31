// Collection › Emotes: the client's inventory of emotes beside the wheel and the reactions. An emote
// goes on the wheel by dragging it there, by right or double clicking it (the first empty place), or
// by clicking it and then a place; a place is emptied by right or double clicking it or dragging its
// emote out. Changes are saved at once (PATCH /lol-loadouts/v4/loadouts/{id}, account scope).
import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { Pencil, Plus, Save, Search, Trash2 } from "lucide-react";
import { HoverTip } from "@/components/HoverTip";
import { DURATION, FadeSwitch, useTransition } from "@/components/motion";
import { ConfirmDialog, GameImage, Select } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { usePointerDrag } from "@/hooks/usePointerDrag";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import { pickSales, toStoreItems, type CatalogItem, type Sale } from "@/lib/store";
import { useEmoteWheels } from "@/stores/emoteWheels";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { fold } from "@/lib/searchText";
import { localeTag, t, tk } from "@/i18n";
import { ItemTip } from "./InfoCards";
import { Loading, useOwned } from "./parts";
import { useNewItems } from "./newItems";
import { openPurchase } from "./PurchaseHost";

const BORDER_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images";

type Sort = "alpha" | "purchase";
/** The client's id for a place with nothing in it. */
const EMPTY = -1;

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

/** The order the client fills empty places in. */
const FILL = [
  "EMOTES_WHEEL_CENTER",
  "EMOTES_WHEEL_UPPER",
  "EMOTES_WHEEL_RIGHT",
  "EMOTES_WHEEL_UPPER_RIGHT",
  "EMOTES_WHEEL_UPPER_LEFT",
  "EMOTES_WHEEL_LOWER",
  "EMOTES_WHEEL_LEFT",
  "EMOTES_WHEEL_LOWER_RIGHT",
  "EMOTES_WHEEL_LOWER_LEFT",
  ...REACTIONS.map((r) => r.slot),
];

interface Loadout {
  id: string;
  loadout: Record<string, { inventoryType: string; itemId: number; contentId?: string }>;
}
interface Emote {
  id: number;
  name: string;
  image: string | null;
  owned: boolean;
  bought: number;
  /** Names of the champions on it, for the search. */
  champions: string[];
  price?: Partial<Record<"IP" | "RP" | "ME", number>>;
  regular?: Partial<Record<"IP" | "RP" | "ME", number>>;
}
/** What is being dragged, and where to: a place's name, or "list" to take it off. */
interface Held {
  emote: number;
  from?: string;
}

/** Also opened from champion select, in a dialog. */
export function EmotesTab() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { data: catalog } = useGameData<{ id: number; name: string; inventoryIcon?: string; taggedChampionsIds?: number[] }[]>("summoner-emotes.json");
  const champions = useChampions();
  const owned = useOwned("EMOTE");
  const isNew = useNewItems("EMOTE");
  const loadoutQ = useLcuQuery<Loadout[]>("/lol-loadouts/v4/loadouts/scope/account");
  // What the client lists: what the store sells plus what you own. Game data alone has thousands of
  // emotes that were never sold (event, test), which the client doesn't count.
  const storeQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/EMOTE");
  const salesQ = useLcuQuery<Sale[]>("/lol-store/v1/catalog/sales", { disk: true, pick: pickSales });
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
  // Places changed and not yet confirmed by the client show their new emote at once.
  const [pending, setPending] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [view, setView] = useSessionState<"wheel" | "reactions">("collection.emotes.view", "wheel");
  const swap = useTransition(DURATION.fade);

  const items = useMemo<Emote[] | null>(() => {
    if (!catalog || !storeQ.data || !champions) return null;
    const priced = new Set(storeQ.data.filter((i) => i.prices?.length).map((i) => i.itemId));
    const offers = new Map(toStoreItems("EMOTE", storeQ.data, salesQ.data ?? []).map((i) => [i.itemId, i]));
    return catalog
      .filter((e) => e.id > 0 && e.inventoryIcon && (priced.has(e.id) || owned.map.has(e.id)))
      .map((e) => ({
        id: e.id,
        name: e.name,
        image: lcuAssetUrl(e.inventoryIcon),
        owned: owned.map.has(e.id),
        bought: owned.map.get(e.id) ?? 0,
        champions: (e.taggedChampionsIds ?? []).map((c) => champions.get(c)?.name ?? "").filter(Boolean),
        price: offers.get(e.id)?.prices,
        regular: offers.get(e.id)?.regular,
      }));
  }, [catalog, storeQ.data, salesQ.data, champions, owned.map]);
  const list = useMemo(() => {
    const locale = localeTag();
    const q = fold(query.trim());
    const byName = (a: Emote, b: Emote) => a.name.localeCompare(b.name, locale);
    return (items ?? [])
      .filter((i) => (showUnowned || i.owned) && (!q || [i.name, ...i.champions].some((n) => fold(n).includes(q))))
      .sort((a, b) => (sort === "purchase" ? Number(b.owned) - Number(a.owned) || b.bought - a.bought || byName(a, b) : byName(a, b)));
  }, [items, query, showUnowned, sort]);
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items]);
  const loadout = loadoutQ.data?.find((l) => l.loadout && Object.keys(l.loadout).some((k) => k.startsWith("EMOTES_WHEEL")));

  /** What each place holds now (nothing for an empty one). */
  const placed = useMemo(() => {
    const out: Record<string, number> = {};
    for (const s of FILL) {
      const id = pending[s] ?? loadout?.loadout[s]?.itemId;
      if (id && id > 0) out[s] = id;
    }
    return out;
  }, [loadout, pending]);
  /** The wheel alone, which saved wheels keep. */
  const current = useMemo(() => Object.fromEntries(Object.entries(placed).filter(([s]) => s.startsWith("EMOTES_WHEEL"))), [placed]);

  /** Changes places in one go; EMPTY clears one. */
  async function change(slots: Record<string, number>): Promise<boolean> {
    if (!loadout) return false;
    setPicked(null);
    setPickedSlot(null);
    setPending((p) => ({ ...p, ...slots }));
    setSaving(true);
    try {
      await lcu.patch(`/lol-loadouts/v4/loadouts/${loadout.id}`, {
        id: loadout.id,
        loadout: Object.fromEntries(Object.entries(slots).map(([slot, itemId]) => [slot, { inventoryType: "EMOTE", itemId, contentId: "" }])),
      });
      await loadoutQ.refetch();
      return true;
    } catch (e) {
      notify.error(t("Could not change the emote wheel"), errorMessage(e));
      return false;
    } finally {
      setPending((p) => Object.fromEntries(Object.entries(p).filter(([s, id]) => slots[s] !== id)));
      setSaving(false);
    }
  }
  /** Puts a saved wheel on: its places, and nothing in the others. */
  async function applyWheel(slots: Record<string, number>): Promise<boolean> {
    const ok = await change(Object.fromEntries(FILL.filter((s) => s.startsWith("EMOTES_WHEEL")).map((s) => [s, slots[s] ?? EMPTY])));
    if (ok) notify.success(t("Emote wheel changed"));
    return ok;
  }
  const place = (slot: string, emote: number) => {
    if (placed[slot] === emote) {
      setPicked(null);
      setPickedSlot(null);
      return;
    }
    playSound("emotePlace");
    void change({ [slot]: emote });
  };
  const clear = (slot: string) => {
    if (!placed[slot]) return;
    playSound("emoteRemove");
    void change({ [slot]: EMPTY });
  };
  /** Right or double click on an emote: the first empty place, the wheel's before the reactions'. */
  const placeFirst = (emote: number) => {
    const slot = FILL.find((s) => !placed[s]);
    if (slot) place(slot, emote);
    else playSound("emoteFull");
  };

  const drag = usePointerDrag<Held, string>({
    size: [70, 70],
    targetAt: (x, y, held) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-emote-slot],[data-emote-list]");
      if (el?.dataset.emoteSlot) return el.dataset.emoteSlot;
      return el && held.from ? "list" : null;
    },
    onStart: () => {
      setPicked(null);
      setPickedSlot(null);
      playSound("emotePickup");
    },
    onDrop: (held, over) => {
      if (!over || over === held.from) return;
      if (over === "list") clear(held.from!);
      else if (held.from) {
        // From place to place: the two change over.
        playSound("emotePlace");
        void change({ [over]: held.emote, [held.from]: placed[over] ?? EMPTY });
      } else place(over, held.emote);
    },
  });

  if (!items) return <Loading error={owned.error ?? storeQ.error} />;
  const ownedCount = items.filter((i) => i.owned).length;
  const R = 148;
  const inHand = drag.held ? byId.get(drag.held.emote) : picked !== null ? byId.get(picked) : undefined;
  const slot = (s: string, x: number, y: number, size: number) => {
    const e = byId.get(placed[s] ?? 0);
    const over = drag.held ? drag.over === s : hovered === s;
    // With an emote in hand, a place under the pointer shows it there.
    const preview = inHand && over && drag.held?.from !== s;
    const ring =
      pickedSlot === s || (drag.held && over)
        ? "shadow-[0_0_0_3px_rgb(var(--gold-1)),0_0_14px_rgb(var(--gold-2)/0.6)]"
        : inHand
          ? "shadow-[0_0_0_2px_rgb(var(--gold-2)/0.7)] hover:shadow-[0_0_0_3px_rgb(var(--gold-1))]"
          : "hover:shadow-[0_0_0_2px_rgb(var(--gold-2)/0.5)]";
    return (
      <button
        key={s}
        type="button"
        data-sound="none"
        data-emote-slot={s}
        onPointerDown={(ev) => e && drag.grab(ev, { emote: e.id, from: s })}
        onClick={() => {
          if (drag.wasDrag.current) return;
          if (picked !== null) place(s, picked);
          else setPickedSlot(pickedSlot === s ? null : s);
        }}
        onDoubleClick={() => clear(s)}
        onContextMenu={(ev) => {
          ev.preventDefault();
          clear(s);
        }}
        onMouseEnter={() => setHovered(s)}
        onMouseLeave={() => setHovered((h) => (h === s ? null : h))}
        title={picked !== null ? t("Put it here") : e?.name}
        className={`absolute flex touch-none items-center justify-center rounded-full transition-[box-shadow] duration-150 ${ring}`}
        style={{ width: size, height: size, left: `calc(50% + ${x}px - ${size / 2}px)`, top: `calc(50% + ${y}px - ${size / 2}px)` }}
      >
        {e && <GameImage src={e.image} alt={e.name} className={`pointer-events-none h-full w-full object-contain transition-opacity duration-150 ${preview || drag.held?.from === s ? "opacity-25" : ""}`} />}
        {preview && <GameImage src={inHand.image} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-80" />}
      </button>
    );
  };

  return (
    // Measured on the client at 1280 x 720: a 329 wide column from x 10 (title, search, sort with
    // "Show unowned", a line, four columns of 73 tiles) and the wheel on a disc to its right.
    <div className="-mb-5 flex h-[calc(100vh-138px)] min-h-[500px]">
      {/* Above the wheel's side: the list reaches 18 past the column, and its scrollbar lies there. */}
      <aside className="relative z-[1] ml-[10px] flex w-[329px] shrink-0 flex-col">
        <div className="flex items-baseline gap-[10px]">
          <h3 className="font-display text-[20px] font-bold leading-[24px] text-gold-1">{t("Emotes")}</h3>
          <span className="font-display text-[16px] italic text-gold-2">
            {ownedCount} / {items.length}
          </span>
        </div>
        <div className="relative mt-[5px]">
          <Search size={13} strokeWidth={2.5} className="absolute left-[10px] top-1/2 -translate-y-1/2 text-gold-soft" />
          <input className="lol-input h-[29px] border-gold-4 pl-[28px] text-[12px]" placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="mt-[12px] flex h-[32px] items-center gap-[6px]">
          <Select
            size="sm"
            className="min-w-0 flex-1"
            buttonClassName="!gap-[4px] !px-[6px]"
            value={sort}
            onChange={(v) => setSort(v as Sort)}
            options={(["purchase", "alpha"] as Sort[]).map((v) => ({ value: v, label: ({ purchase: t("Sort by purchase date"), alpha: t("Sort alphabetically") })[v as "purchase" | "alpha"] }))}
          />
          <label className="flex shrink-0 cursor-pointer items-center gap-[6px] whitespace-nowrap text-[12px] leading-[15px] text-grey-1">
            <input type="checkbox" checked={showUnowned} onChange={(e) => setShowUnowned(e.target.checked)} />
            {t("Show unowned")}
          </label>
        </div>
        <div className="mt-[10px] h-px bg-grey-3" />
        <div data-emote-list className="relative -mr-[18px] mt-[10px] min-h-0 flex-1">
          <div className="h-full overflow-y-auto [scrollbar-gutter:stable]">
            {list.length === 0 && <div className="p-6 text-[13px] text-grey-2">{t("Nothing to show.")}</div>}
            <div className="grid grid-cols-[repeat(4,73px)] gap-[12px] pb-[12px] pt-[4px]">
              {list.map((i) => (
                <EmoteTile
                  key={i.id}
                  emote={i}
                  fresh={isNew(i.id)}
                  selected={picked === i.id}
                  onGrab={(e) => i.owned && drag.grab(e, { emote: i.id })}
                  onClick={() => {
                    if (drag.wasDrag.current) return;
                    if (!i.owned) openPurchase({ category: "EMOTE", itemId: i.id, name: i.name, art: { src: i.image, cover: false } });
                    else if (pickedSlot) place(pickedSlot, i.id);
                    else setPicked(picked === i.id ? null : i.id);
                  }}
                  onPlace={() => i.owned && placeFirst(i.id)}
                />
              ))}
            </div>
          </div>
          {/* An emote dragged off the wheel: let go here to take it off. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-hex-black/80 transition-opacity duration-150 ${drag.held?.from ? "opacity-100" : "opacity-0"}`}
          >
            <span className={`flex h-[56px] w-[56px] items-center justify-center rounded-full border text-gold-1 transition-[opacity,box-shadow,border-color] duration-150 ${drag.over === "list" ? "border-gold-1 opacity-100 shadow-[0_0_14px_rgb(var(--gold-1)/0.5)]" : "border-gold-4 opacity-60"}`}>
              <Trash2 size={22} />
            </span>
          </div>
        </div>
      </aside>
      <div className="relative min-w-0 flex-1">
        {/* Hexcore's own: saved wheels, in the empty space above the tabs. */}
        {view === "wheel" && (
          <div className="absolute left-[calc(50%+28px)] top-[6px] z-10 w-[560px] -translate-x-1/2">
            <SavedWheels current={current} onApply={applyWheel} busy={saving || !loadout} />
          </div>
        )}
        {/* The client's two views: the wheel, and the reactions played at moments of the game. */}
        <div className="absolute left-[calc(50%+28px)] top-[58px] z-10 flex -translate-x-1/2 gap-[22px]">
          {(["wheel", "reactions"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`relative pb-[5px] font-display text-[13px] font-bold tracking-[0.03em] transition-colors duration-150 ${view === v ? "text-gold-1" : "text-grey-1 hover:text-gold-1"}`}
            >
              {v === "wheel" ? t("Emote Wheel") : t("Reactions")}
              {view === v && <motion.span layoutDependency={0} layoutId={`emote-view-${rail}`} transition={swap} className="absolute inset-x-0 bottom-0 h-[2px] bg-gold-2" />}
            </button>
          ))}
        </div>
        <FadeSwitch id={view} className="absolute inset-0">
          {view === "wheel" ? (
            // The wheel's middle 249 under the tabs, on the client's dark disc with eight spokes.
            <div className="absolute left-[calc(50%+28px)] top-[319px] h-0 w-0">
              <div className="absolute left-[-197px] top-[-197px] h-[394px] w-[394px] rounded-full bg-[radial-gradient(circle,rgba(30,35,40,0.85)_0%,rgb(var(--hex-black)/0.55)_62%,rgb(var(--hex-black)/0)_72%)]" />
              <svg aria-hidden className="pointer-events-none absolute left-[-197px] top-[-197px]" width="394" height="394" viewBox="-197 -197 394 394">
                {Array.from({ length: 8 }, (_, k) => {
                  const a = ((k * 45 + 22.5) * Math.PI) / 180;
                  return <line key={k} x1={Math.sin(a) * 92} y1={-Math.cos(a) * 92} x2={Math.sin(a) * 190} y2={-Math.cos(a) * 190} stroke="rgb(var(--gold-4))" strokeOpacity="0.7" strokeWidth="1.5" />;
                })}
              </svg>
              <div className="absolute left-[-88px] top-[-88px] h-[176px] w-[176px] rounded-full border-[5px] border-gold-4 bg-hex-black shadow-[0_0_0_2px_rgb(var(--gold-2))_inset]" />
              {WHEEL.map((w) => slot(w.slot, w.x * R, w.y * R, 66))}
              {slot("EMOTES_WHEEL_CENTER", 0, 0, 64)}
            </div>
          ) : (
            <div className="absolute left-[calc(50%+28px)] top-[319px] h-[360px] w-[380px] -translate-x-1/2 -translate-y-1/2">
              <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
                <line x1="0" y1="0" x2="100%" y2="100%" stroke="rgb(var(--gold-4))" strokeOpacity="0.5" />
                <line x1="100%" y1="0" x2="0" y2="100%" stroke="rgb(var(--gold-4))" strokeOpacity="0.5" />
              </svg>
              {REACTIONS.map((r) => (
                <div key={r.slot} className="absolute flex flex-col items-center gap-[6px]" style={{ left: `calc(50% + ${r.x}px - 45px)`, top: `calc(50% + ${r.y}px - 60px)`, width: 90 }}>
                  <span className="text-[13px] font-bold text-gold-1">{t(r.label)}</span>
                  <div className="relative h-[84px] w-[84px] rounded-full border-[3px] border-grey-3 bg-hex-black shadow-[inset_0_0_14px_rgba(0,0,0,0.8)]">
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
              : t("Drag an emote to a place, or right-click it to fill the first empty one. Right-click a place to empty it.")}
        </p>
      </div>
      {drag.held &&
        inHand &&
        createPortal(
          <div ref={drag.ghost} className="pointer-events-none fixed left-0 top-0 z-[190] h-[70px] w-[70px] drop-shadow-[0_6px_12px_rgba(0,0,0,0.7)]">
            <GameImage src={inHand.image} alt="" className="h-full w-full object-contain" />
          </div>,
          document.body,
        )}
    </div>
  );
}

/** The client's plain square; dimmed when it isn't yours, with a ribbon while it is on sale. */
function EmoteTile({ emote, fresh, selected, onGrab, onClick, onPlace }: { emote: Emote; fresh: boolean; selected: boolean; onGrab: (e: React.PointerEvent) => void; onClick: () => void; onPlace: () => void }) {
  const [seen, setSeen] = useState(false);
  const sale = !emote.owned && emote.price && emote.regular && (["IP", "RP"] as const).some((c) => (emote.price![c] ?? 0) < (emote.regular![c] ?? 0));
  return (
    <HoverTip side="right" delay={150} tip={<ItemTip item={emote} />} className="relative block h-[73px] w-[73px]">
      <button
        type="button"
        data-sound={emote.owned ? "none" : undefined}
        aria-label={emote.name}
        aria-pressed={emote.owned ? selected : undefined}
        onPointerDown={onGrab}
        onClick={onClick}
        onDoubleClick={onPlace}
        onContextMenu={(e) => {
          e.preventDefault();
          onPlace();
        }}
        onMouseEnter={() => setSeen(true)}
        className={`block h-full w-full touch-none border bg-hex-black p-[5px] transition-[border-color,box-shadow] duration-150 ${selected ? "border-gold-1 shadow-[0_0_10px_rgb(var(--gold-2)/0.45)]" : "border-grey-3 hover:border-gold-3"}`}
      >
        <GameImage src={emote.image} alt="" className={`pointer-events-none h-full w-full object-contain transition-[opacity,filter] duration-150 ${emote.owned ? "" : "opacity-50 grayscale hover:opacity-80"}`} />
      </button>
      {sale && <img src={`${BORDER_ART}/border_images/sales-banner-compact.png`} alt="" className="pointer-events-none absolute left-[-1px] top-[-1px] h-[24px] object-contain" />}
      <img src={`${BORDER_ART}/border_images/new_state.png`} alt="" className={`pointer-events-none absolute left-[-12px] top-[-12px] h-[96px] w-[96px] max-w-none object-contain transition-opacity duration-300 ${fresh && !seen ? "opacity-100" : "opacity-0"}`} />
    </HoverTip>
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
