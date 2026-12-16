// The client's champion grid: lane filters, sort and search over six columns of 67px tiles,
// and the Ban / Lock In button under it. Hexcore adds its suggestions: "Recommended" sorts by
// the pick advisor (for your team, the enemy team and your lane), and in a ban the champions
// you struggle against and your ban list come first, each marked on its tile.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Search } from "lucide-react";
import { Select, Spinner } from "@/components/ui";
import { EASE, useReduceMotion } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl } from "@/lib/assets";
import { aliasFitsLane, LANES, type Lane } from "@/lib/laneMeta";
import { errorMessage } from "@/lib/format";
import { loadChampionSounds, playChampionVoice, playSound } from "@/lib/sounds";
import type { ChampionSummary } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { localeTag, t, tk } from "@/i18n";
import { CS_ART } from "./art";
import { useHeldOrder, type OrderSource } from "./heldOrder";
import type { ChampSelectCalls, DraftView } from "./model";
import { laneName } from "./TeamColumn";

type Sort = "name" | "mastery" | "recommended";
const SORTS: { value: Sort; label: string }[] = [
  { value: "recommended", label: tk("Sort by Hexcore's picks") },
  { value: "name", label: tk("Sort By Name") },
  { value: "mastery", label: tk("Sort By Mastery") },
];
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
  offered,
}: {
  view: DraftView;
  champs: Map<number, ChampionSummary> | null;
  calls: ChampSelectCalls;
  sample: boolean;
  /** Hexcore's pick suggestions, best first. */
  picks: OrderSource<Suggestion>;
  /** Hexcore's ban suggestions, best first. */
  bans: OrderSource<Suggestion>;
  /** Modes that offer a few champions (subset picks): only these. */
  offered: number[] | null;
}) {
  const banning = view.turn === "ban";
  const action = banning ? view.myBan : view.myPick;
  const canAct = view.turn !== null && !!action;
  const { data: pickable } = useLcuQuery<number[]>(sample ? null : "/lol-champ-select/v1/pickable-champion-ids", { refetchOn: ["/lol-champ-select/v1/pickable-champion-ids"] });
  const { data: bannable } = useLcuQuery<number[]>(sample || !banning ? null : "/lol-champ-select/v1/bannable-champion-ids", { refetchOn: ["/lol-champ-select/v1/bannable-champion-ids"] });
  const { data: mastery } = useLcuQuery<{ championId: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const points = useMemo(() => new Map((mastery ?? []).map((m) => [m.championId, m.championPoints])), [mastery]);

  const [lane, setLane] = useState<Lane | null>(null);
  const [sort, setSort] = useState<Sort>("recommended");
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
    const q = query.trim().toLocaleLowerCase(localeTag());
    const shown = all.filter(
      (c) => (!allowed || allowed.has(c.id)) && (!lane || aliasFitsLane(c.alias, lane, c.roles)) && (!q || c.name.toLocaleLowerCase(localeTag()).includes(q)),
    );
    const byName = (a: ChampionSummary, b: ChampionSummary) => a.name.localeCompare(b.name, localeTag());
    if (sort === "mastery") return shown.sort((a, b) => (points.get(b.id) ?? 0) - (points.get(a.id) ?? 0) || byName(a, b));
    if (sort === "recommended") return shown.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) || byName(a, b));
    return shown.sort(byName);
  }, [champs, offered, banning, bannable, pickable, query, lane, sort, points, rank]);

  const unavailable = (id: number) => view.taken.has(id) || (!banning && view.allyIntents.has(id));
  // The suggestions marked on their tiles: the first few still available.
  const marked = useMemo(() => new Set(suggestions.filter((s) => !unavailable(s.championId)).slice(0, banning ? 6 : 5).map((s) => s.championId)), [suggestions, view, banning]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new order fades in rather than jumping into place.
  const gridRef = useRef<HTMLDivElement>(null);
  const order = suggestions.map((s) => s.championId).join(",");
  const ordered = useRef(order);
  useLayoutEffect(() => {
    if (ordered.current === order) return;
    ordered.current = order;
    if (sort === "recommended" && !reduceMotion) gridRef.current?.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
  }, [order, sort, reduceMotion]);

  async function hover(id: number) {
    if (!canAct || !action || busy || unavailable(id)) return;
    setPicked(id);
    playSound("gridClick");
    loadChampionSounds(id, banning);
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
  async function lock() {
    if (!action || !selected || busy) return;
    playSound(banning ? "ban" : "lockIn");
    setBusy(true);
    try {
      await calls.lock(action, selected);
      if (!banning) playChampionVoice(selected);
    } catch (e) {
      notify.error(banning ? t("Could not ban the champion") : t("Could not lock in champion"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const lockable = canAct && view.turn !== "intent" && selected > 0 && !unavailable(selected);
  return (
    <>
      {/* The client's header: lane filters, sort, search. */}
      <div className="absolute left-[351px] top-[88px] flex h-[40px] w-[578px] items-center border-b border-[rgba(120,90,40,0.6)]">
        <div className="flex items-center gap-[12px]">
          {LANES.map((l) => {
            const on = lane === l;
            const mask = `url(${CS_ART.position(LANE_SVG[l])}) center / contain no-repeat`;
            return (
              <button
                key={l}
                type="button"
                title={laneName(l)}
                aria-pressed={on}
                onClick={() => setLane(on ? null : l)}
                className={`group flex h-[28px] w-[28px] items-center justify-center transition-colors duration-200 ${on ? "text-[#f0e6d2]" : "text-[#5b5a56] hover:text-[#a09b8c]"}`}
              >
                <span aria-hidden className="block h-[22px] w-[22px] bg-current" style={{ mask, WebkitMask: mask }} />
              </button>
            );
          })}
        </div>
        <div className="flex-1" />
        <Select size="sm" className="mr-[3px] w-[170px]" value={sort} onChange={(v) => setSort(v as Sort)} options={SORTS.map((s) => ({ value: s.value, label: t(s.label) }))} />
        <label className="relative flex h-[24px] w-[195px] items-center border border-[#1e2328] bg-[#010a13]/80 focus-within:border-[#785a28]">
          <Search size={12} className="ml-[8px] shrink-0 text-[#5b5a56]" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search")} className="h-full min-w-0 flex-1 bg-transparent px-[6px] text-[12px] text-[#f0e6d2] outline-none placeholder:text-[#5b5a56]" />
        </label>
      </div>
      {sort === "recommended" && <LoadMark loading={loading} />}

      {/* The grid: six columns, faded at the top and bottom edges as in the client. */}
      <div
        data-sound="none"
        onPointerEnter={() => setPointerOver(true)}
        onPointerLeave={() => setPointerOver(false)}
        className="absolute left-[344px] top-[132px] h-[444px] w-[612px] overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]"
        style={{ WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 2%,#000 97%,transparent)" }}
      >
        <div ref={gridRef} className="grid grid-cols-[repeat(6,67px)] gap-x-[35px] gap-y-[13px] pb-[12px] pl-[10px] pt-[6px]">
          {!banning && !offered && (
            <Tile name={t("Random")} img={CS_ART.random} disabled={!canAct} selected={false} banning={false} onClick={() => void random()} />
          )}
          {list.map((c) => (
            <Tile
              key={c.id}
              name={c.name}
              img={championIconUrl(c.id)}
              disabled={unavailable(c.id)}
              idle={!canAct}
              selected={selected === c.id}
              banning={banning}
              mark={marked.has(c.id) ? (banning ? "ban" : "pick") : undefined}
              note={noteOf.get(c.id)}
              onClick={() => void hover(c.id)}
            />
          ))}
        </div>
      </div>

      {/* Ban / Lock In: the client's button art, red for a ban. */}
      <AnimatePresence>
        {view.turn && view.turn !== "intent" && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.25, ease: EASE }}
            data-sound="none"
            disabled={!lockable || busy}
            onClick={() => void lock()}
            onMouseEnter={() => lockable && !busy && playSound(banning ? "banHover" : "lockInHover")}
            className={`group absolute left-[556px] top-[580px] flex h-[46px] w-[168px] items-center justify-center bg-contain bg-no-repeat pb-[6px] font-display text-[14px] font-bold uppercase tracking-[0.1em] transition-[filter] ${
              lockable ? "text-[#f0e6d2] hover:brightness-110" : "cursor-default text-[#5b5a56]"
            }`}
            style={{ backgroundImage: `url(${lockable ? (banning ? CS_ART.ban : CS_ART.lockIn) : banning ? CS_ART.banDisabled : CS_ART.lockInDisabled})` }}
          >
            {busy ? <Spinner size={14} /> : banning ? t("Ban") : t("Lock In")}
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}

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
          className="absolute left-[934px] top-[97px] z-10 flex h-[24px] w-[24px] items-center justify-center rounded-full bg-[#010a13]/80"
        >
          {loading ? <Spinner size={14} /> : <Check size={14} className="text-[#0acbe6]" />}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function Tile({
  name,
  img,
  disabled,
  idle,
  selected,
  banning,
  mark,
  note,
  onClick,
}: {
  name: string;
  img: string;
  disabled: boolean;
  idle?: boolean;
  selected: boolean;
  banning: boolean;
  mark?: "pick" | "ban";
  note?: string;
  onClick: () => void;
}) {
  const roundSel = selected && !banning;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={note ? `${name} · ${note}` : name}
      className={`group relative flex w-[67px] flex-col items-center ${disabled || idle ? "cursor-default" : ""}`}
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
              ? "border-[#f0e6d2] shadow-[inset_0_0_0_1px_#f0e6d2]"
              : selected && banning
                ? "border-[#fe734f] shadow-[0_0_0_1px_rgba(1,10,19,.85),0_0_7px_1px_rgba(190,30,55,.85)]"
                : `border-transparent ${disabled || idle ? "" : banning ? "group-hover:border-[#fe734f]" : "group-hover:border-[#c89b3c]"}`
          }`}
          style={{ borderRadius: roundSel ? "50%" : "0%" }}
        />
        {selected && banning && <span aria-hidden className="absolute left-1/2 top-1/2 h-[2px] w-[90px] -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#e84057]/90" />}
      </span>
      {/* The client's gold corners round the champion you are hovering. */}
      {roundSel && (
        <motion.span aria-hidden initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2, ease: EASE }} className="pointer-events-none absolute -left-[4px] -top-[4px] h-[75px] w-[75px]">
          {["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2", "left-0 bottom-0 border-b-2 border-l-2", "right-0 bottom-0 border-b-2 border-r-2"].map((c) => (
            <span key={c} className={`absolute h-[12px] w-[12px] border-[#c8aa6e] ${c}`} />
          ))}
        </motion.span>
      )}
      {mark && (
        <span
          aria-hidden
          className={`absolute right-[-5px] top-[-5px] flex h-[16px] w-[16px] items-center justify-center rounded-full border text-[9px] font-bold leading-none ${
            mark === "ban" ? "border-[#e84057] bg-[#3c0d16] text-[#ff8a9a]" : "border-[#c8aa6e] bg-[#1e2328] text-[#f0e6d2]"
          }`}
        >
          {mark === "ban" ? "!" : "★"}
        </span>
      )}
      <span className={`mt-[3px] w-[140%] truncate text-center text-[12px] leading-[14px] tracking-[0.025em] ${selected ? "text-[#f0e6d2]" : "text-[#a09b8c]"}`}>{name}</span>
    </button>
  );
}
