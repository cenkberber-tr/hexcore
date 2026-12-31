// The client's champion grid: lane filters, sort and search over six columns of 67px tiles,
// and the Ban / Lock In button under it. Hexcore adds its suggestions: "Recommended" sorts by
// the pick advisor (for your team, the enemy team and your lane), and in a ban the champions
// you struggle against and your ban list come first, each marked on its tile.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Search } from "lucide-react";
import { ConfirmDialog, Select, Spinner } from "@/components/ui";
import { ContextMenu, type MenuAt } from "@/components/ContextMenu";
import { TipCard } from "@/components/HoverTip";
import { EASE, useReduceMotion } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl, lcuAssetUrl } from "@/lib/assets";
import type { ChampionRecord } from "@/lib/banSuggest";
import { aliasFitsLane, LANES, type Lane } from "@/lib/laneMeta";
import { errorMessage } from "@/lib/format";
import { loadChampionSounds, playChampionVoice, playSound } from "@/lib/sounds";
import type { ChampionSummary } from "@/lib/types";
import { BRAVERY_ID, NO_BAN_ID } from "@/lib/champSelectLogic";
import { useGridSort, type GridSort } from "@/stores/gridSort";
import { notify } from "@/stores/notifications";
import { fold } from "@/lib/searchText";
import { useSettings } from "@/stores/settings";
import { localeTag, t, tk } from "@/i18n";
import { CS_ART } from "./art";
import { ChampionCard, type Mastery } from "./ChampionCard";
import type { GridChampions } from "./gridChampions";
import { COLUMNS, LOOP_FROM, useFullEffects, useSphere } from "./gridSphere";
import { nextTile, startsSearch } from "./gridKeys";
import "./banShowcase.css";
import { useHeldOrder, type OrderSource } from "./heldOrder";
import { useClockValue, type ChampSelectCalls, type DraftClock, type DraftView } from "./model";
import { laneName } from "./TeamColumn";

/** How long the pointer rests on a champion before its card, as in the client. */
const CARD_DELAY = 700;
const SORTS: { value: GridSort; label: string }[] = [
  { value: "recommended", label: tk("Sort by Hexcore's picks") },
  { value: "name", label: tk("Sort By Name") },
  { value: "favorite", label: tk("Sort By Favorite") },
  { value: "mastery", label: tk("Sort By Mastery") },
];
const LANE_FILTER: Record<Lane, string> = {
  top: tk("Show champions played at Top"),
  jungle: tk("Show champions played at Jungle"),
  middle: tk("Show champions played at Mid"),
  bottom: tk("Show champions played at Bot"),
  utility: tk("Show champions played at Support"),
};
const FAVORITE: Record<Lane, [add: string, remove: string]> = {
  top: [tk("Favorite as Top"), tk("Unfavorite as Top")],
  jungle: [tk("Favorite as Jungle"), tk("Unfavorite as Jungle")],
  middle: [tk("Favorite as Middle"), tk("Unfavorite as Middle")],
  bottom: [tk("Favorite as Bottom"), tk("Unfavorite as Bottom")],
  utility: [tk("Favorite as Support"), tk("Unfavorite as Support")],
};
const LANE_SVG: Record<Lane, string> = { top: "top", jungle: "jungle", middle: "middle", bottom: "bottom", utility: "utility" };

export interface Suggestion {
  championId: number;
  /** Shown on hover: why Hexcore suggests it. */
  note: string;
}

export function ChampionGrid({
  view,
  champs,
  calls,
  sample,
  picks,
  bans,
  bravery,
  offered,
  clock,
  grid,
  records,
  conflictOf,
}: {
  view: DraftView;
  champs: Map<number, ChampionSummary> | null;
  calls: ChampSelectCalls;
  sample: boolean;
  /** Hexcore's pick suggestions, best first. */
  picks: OrderSource<Suggestion>;
  /** Hexcore's ban suggestions, best first. */
  bans: OrderSource<Suggestion>;
  /** Arena: the client picks for you, with a reward (its own tile in the client's grid). */
  bravery: boolean;
  /** Modes that offer a few champions (subset picks): only these. */
  offered: number[] | null;
  /** The button's light breathes in its last ten seconds. */
  clock: DraftClock;
  grid: GridChampions;
  /** Your season with each champion. */
  records: Map<number, ChampionRecord>;
  /** Who on your team wants to play this champion, asked before a ban. */
  conflictOf: (id: number) => { who: "self" | "ally"; name: string; blocked: boolean } | null;
}) {
  const banning = view.turn === "ban";
  const action = banning ? view.myBan : view.myPick;
  const lastTen = useClockValue(clock, (c) => c.left !== null && c.left <= 10);
  const canAct = (view.turn !== null || view.intending) && !!action;
  const { data: pickable } = useLcuQuery<number[]>(sample ? null : "/lol-champ-select/v1/pickable-champion-ids", { refetchOn: ["/lol-champ-select/v1/pickable-champion-ids"] });
  const { data: bannable } = useLcuQuery<number[]>(sample || !banning ? null : "/lol-champ-select/v1/bannable-champion-ids", { refetchOn: ["/lol-champ-select/v1/bannable-champion-ids"] });
  const { data: mastery } = useLcuQuery<({ championId: number } & Mastery)[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const points = useMemo(() => new Map((mastery ?? []).map((m) => [m.championId, m])), [mastery]);

  const [lane, setLane] = useState<Lane | null>(null);
  const { sort, setSort } = useGridSort();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const shown = banning ? (view.myBan?.championId ?? 0) : view.myPick ? view.myPick.championId || view.me?.championPickIntent || 0 : 0;
  // A click shows at once; the client's answer catches up a moment later.
  const [picked, setPicked] = useState<number | null>(null);
  if (picked !== null && shown === picked) setPicked(null);
  const actionId = action?.id;
  const [pickedFor, setPickedFor] = useState(actionId);
  if (pickedFor !== actionId) {
    setPickedFor(actionId);
    setPicked(null);
  }
  const selected = picked ?? shown;
  const reduceMotion = useReduceMotion();
  const [pointerOver, setPointerOver] = useState(false);
  const source = banning ? bans : picks;
  const { items: suggestions, loading } = useHeldOrder(source, pointerOver && sort === "recommended", `${banning}|${lane}|${sort}|${query}`);
  const rank = useMemo(() => new Map(suggestions.map((s, i) => [s.championId, i])), [suggestions]);
  const noteOf = useMemo(() => new Map(source.items.map((s) => [s.championId, s.note])), [source.items]);

  const list = useMemo(() => {
    const all = [...(champs?.values() ?? [])].filter((c) => c.id > 0);
    // The client sends [-1] for "any champion": only real ids narrow the list.
    const real = (ids?: number[]) => {
      const list = (ids ?? []).filter((id) => id > 0);
      return list.length ? new Set(list) : null;
    };
    const allowed = offered ? new Set(offered) : banning ? real(bannable) : real(pickable);
    const q = fold(query.trim());
    const shown = all.filter(
      (c) => (!allowed || allowed.has(c.id)) && (!lane || aliasFitsLane(c.alias, lane, c.roles) || grid.favourite(c.id, lane)) && (!q || fold(c.name).includes(q)),
    );
    const byName = (a: ChampionSummary, b: ChampionSummary) => a.name.localeCompare(b.name, localeTag());
    if (sort === "mastery") return shown.sort((a, b) => (points.get(b.id)?.championPoints ?? 0) - (points.get(a.id)?.championPoints ?? 0) || byName(a, b));
    if (sort === "recommended") return shown.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) || byName(a, b));
    if (sort === "favorite") return shown.sort((a, b) => Number(grid.favourite(b.id, lane)) - Number(grid.favourite(a.id, lane)) || byName(a, b));
    return shown.sort(byName);
  }, [champs, offered, banning, bannable, pickable, query, lane, sort, points, rank, grid]);

  /** Why a champion can't be chosen now, in the client's words; undefined when it can. */
  const blockedBy = (id: number) =>
    grid.disabled(id)
      ? t("Temporarily disabled")
      : view.allyBans.includes(id) || view.enemyBans.includes(id)
        ? t("Banned")
        : view.taken.has(id) || (!banning && view.allyIntents.has(id))
          ? t("Selected")
          : undefined;
  // Any number of players may ban nobody.
  const unavailable = (id: number) => id !== NO_BAN_ID && blockedBy(id) !== undefined;
  // The suggestions marked on their tiles: the first few still available.
  const marked = useMemo(() => new Set(suggestions.filter((s) => !unavailable(s.championId)).slice(0, banning ? 6 : 5).map((s) => s.championId)), [suggestions, view, banning]); // eslint-disable-line react-hooks/exhaustive-deps

  // Another lane, order or search: champions glide to their new places and new ones fade in.
  const gridRef = useRef<HTMLDivElement>(null);
  const order = useMemo(() => list.map((c) => c.id).join(), [list]);
  // As the inside of a ball, unless effects are turned down in the client or here, or this one is off.
  const fullEffects = useFullEffects();
  const flat = useSettings((s) => s.flatChampionGrid);
  const ball = fullEffects && !reduceMotion && !flat;
  useSphere(gridRef, `${order}|${banning}|${bravery}|${!!offered}|${query}`, ball);
  // After the ball: it reads the places the tiles have in it.
  useTilesGlide(gridRef, order, !reduceMotion);

  async function hover(id: number) {
    if (!canAct || !action || busy || unavailable(id)) return;
    setPicked(id);
    playSound("gridClick");
    if (id > 0) loadChampionSounds(id, banning);
    try {
      await calls.hover(action, id);
    } catch (e) {
      setPicked(null);
      notify.error(banning ? t("Could not select the ban") : t("Could not select the champion"), errorMessage(e));
    }
  }
  async function random() {
    const free = list.filter((c) => !unavailable(c.id));
    const c = free[Math.floor(Math.random() * free.length)];
    if (c) await hover(c.id);
  }
  const conflict = banning && selected > 0 ? conflictOf(selected) : null;
  const [askFor, setAskFor] = useState<number | null>(null);
  async function lock(sure = false) {
    if (!action || !selected || busy || conflict?.blocked) return;
    // As in the client: banning what you or a teammate want to play is asked first.
    if (conflict && !sure) return setAskFor(selected);
    setAskFor(null);
    playSound(banning ? "ban" : "lockIn");
    setBusy(true);
    try {
      await calls.lock(action, selected);
      if (!banning && selected > 0) playChampionVoice(selected);
    } catch (e) {
      const text = errorMessage(e);
      if (text.includes("TEAMMATE_HOVERING_CHAMPION")) notify.error(t("Can't Ban Champion"), t("Your teammate has signaled that they want to play this champion."));
      else notify.error(banning ? t("Could not ban the champion") : t("Could not lock in champion"), text);
    } finally {
      setBusy(false);
    }
  }

  const lockable = canAct && (view.turn === "ban" || view.turn === "pick") && (selected > 0 || selected === (banning ? NO_BAN_ID : BRAVERY_ID)) && !unavailable(selected) && !conflict?.blocked;

  // One card for the whole grid, over the champion the pointer rests on.
  const [card, setCard] = useState<{ id: number; anchor: HTMLElement } | null>(null);
  const cardTimer = useRef(0);
  const closeCard = useCallback(() => {
    window.clearTimeout(cardTimer.current);
    setCard(null);
  }, []);
  useEffect(() => closeCard, [closeCard]);
  const restOn = (id: number, anchor: HTMLElement) => {
    window.clearTimeout(cardTimer.current);
    // A card already open moves on at once.
    cardTimer.current = window.setTimeout(() => setCard({ id, anchor }), card ? 80 : CARD_DELAY);
  };
  const carded = card && list.find((c) => c.id === card.id);

  const [menu, setMenu] = useState<MenuAt | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = (id: number, x: number, y: number) => {
    closeCard();
    if (!grid.ready) return;
    setMenu({
      x,
      y,
      items: LANES.map((l) => ({
        key: l,
        label: t(FAVORITE[l][grid.favourite(id, l) ? 1 : 0]),
        icon: <span aria-hidden className="block h-[16px] w-[16px] bg-current" style={maskOf(l)} />,
        onPick: () => void grid.toggle(id, l),
      })),
    });
  };

  // The keyboard: typing anywhere searches, arrows move through the grid, Enter chooses. Enter
  // never bans or locks in, so a hurried key can't cost you your pick.
  const search = useRef<HTMLInputElement>(null);
  // A search for the ban is over with the ban.
  useEffect(() => setQuery(""), [view.turn]);
  const tiles = () => [...(gridRef.current?.querySelectorAll<HTMLElement>("[data-tile]") ?? [])];
  const focusTile = (i: number) => {
    const el = tiles()[i];
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || !startsSearch(e) || el?.closest?.("input, textarea, [contenteditable=true], [role=menu], [role=listbox]") || document.querySelector("[role=dialog]")) return;
      // The letter itself lands in the box: it is focused before the key types.
      search.current?.select();
      search.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {/* The client's header: lane filters, sort, search. */}
      <div className="absolute left-[351px] top-[88px] flex h-[40px] w-[578px] items-center border-b border-[rgb(var(--gold-4)/0.6)]">
        <div className="flex items-center gap-[12px]">
          {LANES.map((l) => {
            const on = lane === l;
            return (
              <button
                key={l}
                type="button"
                title={t(LANE_FILTER[l])}
                aria-label={laneName(l)}
                aria-pressed={on}
                onClick={() => setLane(on ? null : l)}
                className={`group flex h-[28px] w-[28px] items-center justify-center transition-colors duration-200 ${on ? "text-gold-1" : "text-grey-2 hover:text-grey-1"}`}
              >
                <span aria-hidden className="block h-[22px] w-[22px] bg-current" style={maskOf(l)} />
              </button>
            );
          })}
        </div>
        <div className="flex-1" />
        <Select size="sm" className="mr-[3px] w-[170px]" value={sort} onChange={(v) => setSort(v as GridSort)} options={SORTS.map((s) => ({ value: s.value, label: t(s.label) }))} />
        <label className="relative flex h-[24px] w-[195px] items-center border border-grey-4 bg-hex-black/80 focus-within:border-gold-4">
          <Search size={12} className="ml-[8px] shrink-0 text-grey-2" />
          <input
            ref={search}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                focusTile(0);
              } else if (e.key === "Escape" && query) {
                setQuery("");
              } else if (e.key === "Enter" && query.trim()) {
                const first = list.find((c) => !unavailable(c.id));
                if (first) void hover(first.id);
              }
            }}
            value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search")} className="h-full min-w-0 flex-1 bg-transparent px-[6px] text-[12px] text-gold-1 outline-none placeholder:text-grey-2" />
        </label>
      </div>
      {sort === "recommended" && <LoadMark loading={loading} />}

      {/* The grid: six columns, faded at the top and bottom edges as in the client. */}
      <div
        data-sound="none"
        onPointerEnter={() => setPointerOver(true)}
        onPointerLeave={() => {
          setPointerOver(false);
          closeCard();
        }}
        onScroll={closeCard}
        onKeyDown={(e) => {
          const all = tiles();
          const at = all.indexOf(document.activeElement as HTMLElement);
          if (at < 0) return;
          const to = nextTile(at, e.key, all.length, COLUMNS, ball && all.length >= LOOP_FROM);
          if (to !== null) {
            e.preventDefault();
            focusTile(to);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            search.current?.focus();
          }
        }}
        className="absolute left-[344px] top-[132px] h-[444px] w-[612px] overflow-y-auto overflow-x-hidden [overflow-anchor:none] [scrollbar-gutter:stable]"
        style={{ WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 2%,#000 97%,transparent)" }}
      >
        <div ref={gridRef} className="grid grid-cols-[repeat(6,67px)] gap-x-[35px] gap-y-[13px] pb-[12px] pl-[10px] pt-[6px]">
          {!banning && !offered && (
            <Tile id={0} name={t("Random")} img={CS_ART.random} disabled={!canAct} selected={false} banning={false} onClick={() => void random()} />
          )}
          {bravery && !banning && !offered && (
            <Tile id={BRAVERY_ID} name={t("Bravery")} img={CS_ART.braveryTile} disabled={false} idle={!canAct} selected={selected === BRAVERY_ID} banning={false} onClick={() => void hover(BRAVERY_ID)} />
          )}
          {/* The client's first tile in a ban: nobody. */}
          {banning && (!query.trim() || fold(t("None")).includes(fold(query.trim()))) && (
            <Tile id={NO_BAN_ID} name={t("None")} img={lcuAssetUrl("/lol-game-data/assets/v1/champion-icons/-1.png")!} disabled={false} idle={!canAct} selected={selected === NO_BAN_ID} banning onClick={() => void hover(NO_BAN_ID)} />
          )}
          {list.map((c) => (
            <Tile
              key={c.id}
              id={c.id}
              name={c.name}
              img={championIconUrl(c.id)}
              disabled={unavailable(c.id)}
              favorite={grid.favourite(c.id, lane)}
              free={grid.free(c.id)}
              onRest={(el) => restOn(c.id, el)}
              onMenu={(x, y) => openMenu(c.id, x, y)}
              idle={!canAct}
              selected={selected === c.id}
              banning={banning}
              mark={marked.has(c.id) ? (banning ? "ban" : "pick") : undefined}
              onClick={() => void hover(c.id)}
            />
          ))}
        </div>
      </div>

      {createPortal(
        <AnimatePresence>
          {card && carded && !menu && (
            <TipCard
              key={card.id}
              anchor={card.anchor}
              side="right"
              onClose={closeCard}
              tip={<ChampionCard id={carded.id} name={carded.name} blocked={blockedBy(carded.id)} mastery={points.get(carded.id)} record={records.get(carded.id)} note={noteOf.get(carded.id)} />}
            />
          )}
        </AnimatePresence>,
        document.body,
      )}
      <ContextMenu at={menu} onClose={closeMenu} />
      <ConfirmDialog
        // Gone with the turn: the question never outlives the ban it is about.
        open={banning && askFor !== null && askFor === selected && !!conflict}
        title={conflict?.who === "self" ? t("Ban your own champion?") : t("Ban ally's champion?")}
        confirmLabel={t("Ban")}
        danger
        busy={busy}
        onCancel={() => setAskFor(null)}
        onConfirm={() => void lock(true)}
      >
        {conflict?.who === "self"
          ? t("You have declared intent to play the champion you are about to ban. Do you want to ban it anyway?")
          : t("{name} has declared intent to play the champion you are about to ban. Do you want to ban it anyway?", { name: conflict?.name ?? "" })}
      </ConfirmDialog>

      {/* Ban / Lock In: the client's button art, red for a ban. */}
      <AnimatePresence>
        {view.turn && view.turn !== "intent" && (
          <motion.div
            key={banning ? "ban" : "pick"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="!pointer-events-none absolute left-[240px] top-[580px] h-[82px] w-[800px]"
          >
            {/* The client's linework round the button, and its light: red for a ban, blue for a pick. */}
            <span aria-hidden className="absolute inset-0" style={{ background: `url(${CS_ART.buttonLines}) 50% -240px no-repeat` }} />
            <span aria-hidden className={`action-glow absolute inset-0 ${lastTen ? "pulse" : ""}`} style={{ background: `url(${CS_ART.buttonGlow}) 50% ${banning ? -120 : 0}px no-repeat` }} />
            {/* The reason sits on a frame over it: a disabled button hears no pointer. */}
            {conflict?.blocked && <span className="pointer-events-auto absolute left-[311px] top-[5px] z-10 h-[42px] w-[178px]" title={`${t("Can't Ban Champion")}\n${t("Your teammate has signaled that they want to play this champion.")}`} />}
            <button
              type="button"
              data-sound="none"
              disabled={!lockable || busy}
              onClick={() => void lock()}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              onMouseEnter={() => lockable && !busy && playSound(banning ? "banHover" : "lockInHover")}
              className={`group pointer-events-auto absolute left-[311px] top-[5px] flex h-[42px] w-[178px] items-center justify-center pb-[2px] font-display text-[14px] font-bold uppercase tracking-[0.0325em] transition-colors duration-150 disabled:cursor-default disabled:text-grey-2 ${
                banning ? "text-[#be1e37] enabled:hover:text-[#ff2345] enabled:active:text-[#802626]" : "text-[#b2d9db] enabled:hover:text-teal-1 enabled:active:text-teal-4"
              }`}
            >
              {/* Each state's picture lies over the last, so they fade into one another. */}
              {(
                [
                  [banning ? CS_ART.ban : CS_ART.lockIn, ""],
                  [banning ? CS_ART.banHover : CS_ART.lockInHover, "opacity-0 group-enabled:group-hover:opacity-100"],
                  [banning ? CS_ART.banPressed : CS_ART.lockInPressed, "opacity-0 group-enabled:group-active:opacity-100"],
                  [CS_ART.lockInDisabled, "opacity-0 group-disabled:opacity-100"],
                ] as const
              ).map(([art, when]) => (
                <span key={art} aria-hidden className={`absolute -inset-y-[4px] inset-x-0 transition-opacity duration-150 ${when}`} style={{ background: `url(${art}) center / 100% no-repeat` }} />
              ))}
              <span className="relative">{busy ? <Spinner size={14} /> : banning ? t("Ban") : t("Lock In")}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/**
 * Tiles move from where they were on screen to where they are now. Only between places in sight: one
 * that comes from outside fades in where it stands, so nothing reaches past the box (no scrollbar
 * that comes and goes).
 */
function useTilesGlide(grid: RefObject<HTMLDivElement | null>, order: string, on: boolean) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  const last = useRef(order);
  useLayoutEffect(() => {
    const box = grid.current?.parentElement;
    if (!box) return;
    // A tile stands in a place of its own, which the ball bends.
    const place = (el: HTMLElement) => el.parentElement!;
    const read = () => new Map([...box.querySelectorAll<HTMLElement>("[data-tile]")].map((el) => [el.dataset.tile!, { el, x: place(el).offsetLeft, y: place(el).offsetTop - box.scrollTop }]));
    const now = read();
    const inSight = (y: number) => y > -60 && y < box.clientHeight - 30;
    if (on && last.current !== order && places.current.size > 0) {
      for (const [id, { el, x, y }] of now) {
        if (!inSight(y)) continue;
        const was = places.current.get(id);
        const timing = { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
        if (was && inSight(was.y)) {
          if (was.x !== x || was.y !== y) el.animate([{ transform: `translate(${was.x - x}px, ${was.y - y}px)` }, { transform: "none" }], timing);
        } else el.animate([{ opacity: 0, transform: "scale(0.9)" }, { opacity: 1, transform: "none" }], timing);
      }
    }
    last.current = order;
    places.current = now;
    // Where they stand after scrolling is where the next move starts.
    // Read once it has stopped: every tile in every frame was the dearest part of scrolling. Meanwhile nothing glides.
    let timer = 0;
    const onScroll = () => {
      if (places.current.size) places.current = new Map();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (places.current = read()), 120);
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      box.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
    };
  }, [grid, order, on]);
}

const maskOf = (l: Lane) => {
  const mask = `url(${CS_ART.position(LANE_SVG[l])}) center / contain no-repeat`;
  return { mask, WebkitMask: mask };
};

/** At the grid's top right: turns while your matches and the draft's data load, then a tick that fades. */
function LoadMark({ loading }: { loading: boolean }) {
  const [was, setWas] = useState(loading);
  useEffect(() => {
    if (loading) {
      setWas(true);
      return;
    }
    const id = window.setTimeout(() => setWas(false), 1800);
    return () => window.clearTimeout(id);
  }, [loading]);
  return (
    <AnimatePresence>
      {(loading || was) && (
        <motion.span
          role="status"
          title={loading ? t("Loading your matches. The order updates once when they are in.") : t("Your matches are loaded")}
          aria-label={loading ? t("Loading your matches. The order updates once when they are in.") : t("Your matches are loaded")}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={{ duration: 0.2, ease: EASE }}
          className="absolute left-[934px] top-[97px] z-10 flex h-[24px] w-[24px] items-center justify-center rounded-full bg-hex-black/80"
        >
          {loading ? <Spinner size={14} /> : <Check size={14} className="text-[rgb(var(--cool-lit))]" />}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function Tile({
  id,
  name,
  img,
  disabled,
  idle,
  selected,
  banning,
  mark,
  favorite,
  free,
  onRest,
  onMenu,
  onClick,
}: {
  id: number;
  name: string;
  img: string;
  disabled: boolean;
  idle?: boolean;
  selected: boolean;
  banning: boolean;
  mark?: "pick" | "ban";
  favorite?: boolean;
  /** In the free rotation. */
  free?: boolean;
  /** The pointer came over it: its card opens if it rests here. */
  onRest?: (el: HTMLElement) => void;
  onMenu?: (x: number, y: number) => void;
  onClick: () => void;
}) {
  const roundSel = selected && !banning;
  return (
    <div data-place className="relative w-[67px]">
    <button
      type="button"
      data-tile={id}
      // Not `disabled`: a champion you can't choose still shows its card and takes the arrows.
      aria-disabled={disabled}
      onClick={() => !disabled && onClick()}
      onMouseEnter={(e) => onRest?.(e.currentTarget)}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu?.(e.clientX, e.clientY);
      }}
      className={`group relative flex w-[67px] outline-none flex-col items-center ${disabled || idle ? "cursor-default" : ""}`}
    >
      {/* The picture never moves: it is clipped from square to round, and the frame is drawn over it
          (a border on the picture's own box pushed it aside when its width changed). */}
      <span className="relative block h-[67px] w-[67px]">
        <span
          className={`absolute inset-0 block overflow-hidden transition-[clip-path,filter] duration-200 ${disabled ? "brightness-75 grayscale" : idle ? "" : "group-hover:brightness-125"}`}
          style={{ clipPath: roundSel ? "inset(0px round 50%)" : "inset(0px round 0%)" }}
        >
          <GameImage src={img} alt="" className="absolute -left-[3px] -top-[3px] h-[73px] w-[73px] max-w-none" />
        </span>
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-0 border transition-[border-radius,box-shadow,border-color] duration-200 ${
            roundSel
              ? "border-gold-1 shadow-[inset_0_0_0_1px_rgb(var(--gold-1))]"
              : selected && banning
                ? "border-[#fe734f] shadow-[0_0_0_1px_rgb(var(--hex-black)/.85),0_0_7px_1px_rgba(190,30,55,.85)]"
                : `border-transparent group-focus-visible:border-gold-1 ${disabled || idle ? "" : banning ? "group-hover:border-[#fe734f]" : "group-hover:border-gold-3"}`
          }`}
          style={{ borderRadius: roundSel ? "50%" : "0%" }}
        />
        {/* The client's red ban mark over the champion you are about to ban. */}
        <AnimatePresence>
          {selected && banning && (
            <motion.img key="ban" aria-hidden src={CS_ART.showcaseBanRed} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="pointer-events-none absolute inset-[5px] h-[57px] w-[57px]" />
          )}
        </AnimatePresence>
      </span>
      {/* The client's gold corners round the champion you are hovering. */}
      {roundSel && (
        <motion.span aria-hidden initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2, ease: EASE }} className="pointer-events-none absolute -left-[4px] -top-[4px] h-[75px] w-[75px]">
          {["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2", "left-0 bottom-0 border-b-2 border-l-2", "right-0 bottom-0 border-b-2 border-r-2"].map((c) => (
            <span key={c} className={`absolute h-[12px] w-[12px] border-gold-2 ${c}`} />
          ))}
        </motion.span>
      )}
      {free && <img src={CS_ART.freeToPlay} alt="" title={t("Free to play this week")} className="absolute right-[-9px] top-[-6px] z-10 h-[20px] w-[20px] object-contain" />}
      {favorite && <img src={CS_ART.favorite} alt="" className="pointer-events-none absolute left-0 top-0 h-[26px] w-[26px]" />}
      {mark && (
        <span
          aria-hidden
          className={`absolute right-[-5px] top-[-5px] flex h-[16px] w-[16px] items-center justify-center rounded-full border text-[9px] font-bold leading-none ${
            mark === "ban" ? "border-loss bg-[#3c0d16] text-[#ff8a9a]" : "border-gold-2 bg-grey-4 text-gold-1"
          }`}
        >
          {mark === "ban" ? "!" : "★"}
        </span>
      )}
      <span className={`mt-[3px] w-[140%] truncate text-center text-[12px] leading-[14px] tracking-[0.025em] ${selected ? "text-gold-1" : "text-grey-1"}`}>{name}</span>
    </button>
    </div>
  );
}
