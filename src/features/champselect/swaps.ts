// Champion select swaps, as the client offers them: champion trades (Ranked once champions are
// locked, ARAM: Mayhem), pick order swaps (draft, before picks) and position swaps (Ranked).
// The client lists who you can swap with under /session/<kind>-swaps ({ id, cellId, state }),
// a request goes to <list>/{id}/request, the other side answers with accept / decline, the
// sender may cancel, and the request in flight is /ongoing-<kind>-swap, cleared once it ends.
// These are the client's own calls (rcp-fe-lol-champ-select).
import { useEffect, useMemo, useRef, useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import { logInfo } from "@/lib/log";
import { useConnection } from "@/stores/connection";

export type SwapType = "CHAMPION" | "PICK_ORDER" | "POSITION";
export const SWAP_TYPES: SwapType[] = ["CHAMPION", "PICK_ORDER", "POSITION"];

const LIST: Record<SwapType, string> = {
  CHAMPION: "/lol-champ-select/v1/session/champion-swaps",
  PICK_ORDER: "/lol-champ-select/v1/session/pick-order-swaps",
  POSITION: "/lol-champ-select/v1/session/position-swaps",
};
const ONGOING: Record<SwapType, string> = {
  CHAMPION: "/lol-champ-select/v1/ongoing-champion-swap",
  PICK_ORDER: "/lol-champ-select/v1/ongoing-pick-order-swap",
  POSITION: "/lol-champ-select/v1/ongoing-position-swap",
};

/** One teammate you could swap with. `state` is AVAILABLE when a request can be sent. */
export interface SwapSlot {
  id: number;
  cellId: number;
  state: string;
}

/** The request in flight: SENT / RECEIVED while open, then ACCEPTED, DECLINED, CANCELLED or BUSY. */
export interface OngoingSwap {
  id: number;
  state: string;
  initiatedByLocalPlayer?: boolean;
  /** The other player's place in your team (`swapPartner`). */
  otherSummonerIndex?: number;
  requestorIndex?: number;
  responderIndex?: number;
  requesterChampionName?: string;
  responderChampionName?: string;
  requesterPosition?: string;
  responderPosition?: string;
}

/**
 * The row of the player a request is with, or -1. The client counts places in the team, from 0 on
 * either side (cells start at 5 on the red one); in Arena, whose teams are smaller, it says the cell.
 */
export function swapPartner(team: { cellId: number }[], s: Pick<OngoingSwap, "otherSummonerIndex">): number {
  const at = s.otherSummonerIndex ?? -1;
  return at >= 0 && at < team.length ? at : team.findIndex((p) => p.cellId === at);
}

export const OPEN_STATES = new Set(["SENT", "RECEIVED"]);
const ENDED_STATES = new Set(["ACCEPTED", "DECLINED", "CANCELLED", "BUSY"]);

export interface SwapCalls {
  request(type: SwapType, id: number): Promise<unknown>;
  accept(type: SwapType, id: number): Promise<unknown>;
  decline(type: SwapType, id: number): Promise<unknown>;
  cancel(type: SwapType, id: number): Promise<unknown>;
  clear(type: SwapType, id: number): Promise<unknown>;
}

export const liveSwapCalls: SwapCalls = {
  request: (type, id) => lcu.post(`${LIST[type]}/${id}/request`),
  accept: (type, id) => lcu.post(`${LIST[type]}/${id}/accept`),
  decline: (type, id) => lcu.post(`${LIST[type]}/${id}/decline`),
  cancel: (type, id) => lcu.post(`${LIST[type]}/${id}/cancel`),
  clear: (type, id) => lcu.post(`${ONGOING[type]}/${id}/clear`),
};

export interface SwapState {
  /** What each teammate's cell offers now, by kind. */
  available: Map<number, { type: SwapType; id: number }[]>;
  /**
   * Teammates the client lists for a champion trade that can't happen now (one of you doesn't
   * own the other's champion, or they are busy): their row shows the button greyed out.
   */
  blocked: Set<number>;
  ongoing: { type: SwapType; swap: OngoingSwap } | null;
  calls: SwapCalls;
}

/** The request to show: an open one before those that ended and only wait to be cleared. */
export function currentSwap(list: [SwapType, OngoingSwap | null | undefined][]): SwapState["ongoing"] {
  const there = list.flatMap(([type, swap]) => (swap && typeof swap.id === "number" && swap.id >= 0 && swap.state ? [{ type, swap }] : []));
  return there.find((o) => OPEN_STATES.has(o.swap.state)) ?? there[0] ?? null;
}

/**
 * The requests in flight, taken from the client's own events as its screen does: asked for again after an
 * event, one can be gone, or its answer come too late.
 */
function useOngoing(on: boolean): Record<SwapType, OngoingSwap | null> {
  const [swaps, setSwaps] = useState<Record<SwapType, OngoingSwap | null>>({ CHAMPION: null, PICK_ORDER: null, POSITION: null });
  const addListener = useConnection((s) => s.addListener);
  const epoch = useConnection((s) => s.epoch);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const told = new Set<SwapType>();
    const put = (type: SwapType, swap: OngoingSwap | null) => alive && setSwaps((s) => ({ ...s, [type]: swap }));
    const off = addListener((e) => {
      const type = SWAP_TYPES.find((k) => e.uri === ONGOING[k]);
      if (!type) return;
      told.add(type);
      const swap = e.eventType === "Delete" ? null : ((e.data as OngoingSwap | null) ?? null);
      logInfo(`swaps: ${type} ${swap ? `${swap.state} ${swap.initiatedByLocalPlayer ? "ours" : "theirs"}, id ${swap.id}, place ${swap.otherSummonerIndex}` : "over"}`);
      put(type, swap);
    });
    if (isTauri()) void subscribe(SWAP_TYPES.map((k) => ONGOING[k])).catch(() => undefined);
    // One under way already when the screen opens.
    for (const type of SWAP_TYPES)
      void lcu.get<OngoingSwap>(ONGOING[type]).then(
        (swap) => !told.has(type) && put(type, swap),
        () => !told.has(type) && put(type, null),
      );
    return () => {
      alive = false;
      off();
    };
  }, [on, addListener, epoch]);
  return swaps;
}

function useLiveSwaps(on: boolean): SwapState {
  const opts = (path: string) => ({ refetchOn: [path, "/lol-champ-select/v1/session"], retry: false });
  const champ = useLcuQuery<SwapSlot[]>(on ? LIST.CHAMPION : null, { ...opts(LIST.CHAMPION), debounce: 40 });
  const order = useLcuQuery<SwapSlot[]>(on ? LIST.PICK_ORDER : null, opts(LIST.PICK_ORDER));
  const pos = useLcuQuery<SwapSlot[]>(on ? LIST.POSITION : null, opts(LIST.POSITION));
  const ongoing = useOngoing(on);
  return useMemo(() => {
    const available = new Map<number, { type: SwapType; id: number }[]>();
    const blocked = new Set<number>();
    for (const s of Array.isArray(champ.data) ? champ.data : []) if (s.state !== "AVAILABLE") blocked.add(s.cellId);
    const lists: [SwapType, SwapSlot[] | undefined][] = [
      ["CHAMPION", champ.data],
      ["PICK_ORDER", order.data],
      ["POSITION", pos.data],
    ];
    for (const [type, list] of lists) {
      for (const s of Array.isArray(list) ? list : []) {
        if (s.state !== "AVAILABLE" || s.id < 0) continue;
        available.set(s.cellId, [...(available.get(s.cellId) ?? []), { type, id: s.id }]);
      }
    }
    for (const cell of available.keys()) blocked.delete(cell);
    return { available, blocked, ongoing: currentSwap(SWAP_TYPES.map((k) => [k, ongoing[k]])), calls: liveSwapCalls };
  }, [champ.data, order.data, pos.data, ongoing]);
}

/**
 * The dev app's sample: every teammate offers the swaps that fit the phase; a request waits four
 * seconds and is accepted, so the whole flow can be looked at without a real champion select.
 */
function useSampleSwaps(on: boolean, phase: string, local: number, cells: number[]): SwapState {
  const [ongoing, setOngoing] = useState<{ type: SwapType; swap: OngoingSwap } | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // A teammate asks for your role once, so that box can be looked at too.
  const asks = on && phase === "PLANNING";
  useEffect(() => {
    if (!asks) return;
    const id = window.setTimeout(() => setOngoing((o) => o ?? { type: "POSITION", swap: { id: 1, state: "RECEIVED", initiatedByLocalPlayer: false, otherSummonerIndex: cells.findIndex((c) => c !== local) } }), 3000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asks]);
  const calls: SwapCalls = {
    async request(type, id) {
      const other = cells.indexOf(id % 100);
      setOngoing({ type, swap: { id, state: "SENT", initiatedByLocalPlayer: true, otherSummonerIndex: other } });
      timer.current = window.setTimeout(() => setOngoing((o) => (o && o.swap.id === id ? { type, swap: { ...o.swap, state: "ACCEPTED" } } : o)), 4000);
    },
    async accept(type, id) {
      setOngoing((o) => (o && o.swap.id === id ? { type, swap: { ...o.swap, state: "ACCEPTED" } } : o));
    },
    async decline(type, id) {
      setOngoing((o) => (o && o.swap.id === id ? { type, swap: { ...o.swap, state: "DECLINED" } } : o));
    },
    async cancel(type, id) {
      window.clearTimeout(timer.current);
      setOngoing((o) => (o && o.swap.id === id ? { type, swap: { ...o.swap, state: "CANCELLED" } } : o));
    },
    async clear() {
      setOngoing(null);
    },
  };
  const available = new Map<number, { type: SwapType; id: number }[]>();
  const blocked = new Set<number>();
  if (on && !ongoing) {
    const types: SwapType[] = phase === "PLANNING" ? ["POSITION"] : phase === "BAN_PICK" ? ["PICK_ORDER", "POSITION"] : phase === "FINALIZATION" ? ["CHAMPION", "POSITION"] : [];
    // In the sample the last teammate can't trade, to show the greyed button.
    const others = cells.filter((c) => c !== local);
    const stuck = phase === "FINALIZATION" ? others[others.length - 1] : undefined;
    for (const c of others) {
      if (c === stuck) blocked.add(c);
      else available.set(c, types.map((type, i) => ({ type, id: (i + 1) * 1000 + c })));
    }
  }
  return { available, blocked, ongoing, calls };
}

/** Swaps for the screen: the client's, or the sample's in the dev app. */
export function useSwaps(opts: { sample: boolean; phase: string; local: number; cells: number[] }): SwapState {
  const live = useLiveSwaps(!opts.sample);
  const sample = useSampleSwaps(opts.sample, opts.phase, opts.local, opts.cells);
  const state = opts.sample ? sample : live;
  // A finished request stays up briefly (an accepted one doesn't), then is cleared, as in the client.
  const ongoing = state.ongoing;
  useEffect(() => {
    if (!ongoing || !ENDED_STATES.has(ongoing.swap.state)) return;
    const id = window.setTimeout(() => void state.calls.clear(ongoing.type, ongoing.swap.id).catch(() => {}), ongoing.swap.state === "ACCEPTED" ? 200 : 1700);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ongoing?.type, ongoing?.swap.id, ongoing?.swap.state]);
  return state;
}
