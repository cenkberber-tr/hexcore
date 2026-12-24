// Hovering a player in the right column: your own card at the top and every friend in the social
// list go through this one piece, so they open, move and close the same way.
//
// - One card on screen at a time, drawn by PlayerHoverLayer (mounted once in the shell).
// - Hovering a player starts loading their card at once; the card opens after a short pause, and
//   only when everything in it has loaded (background picture included), so nothing appears or
//   moves inside it once it shows.
// - While a card is open, moving onto another player swaps it in place, without a new fade (as
//   in the client); the old card stays until the new one is ready, so there is never a gap.
// - The card is measured before it is shown and placed with its pointer on the hovered row,
//   inside the window.
//
// Motion: a plain fade in and out (no movement or scaling, so text and the pointer stay sharp).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { create } from "zustand";
import { DURATION, EASE, useReduceMotion } from "@/components/motion";
import { cachedCardDetails, cardDetailsKey, loadCardDetails, PlayerHoverCard, type CardDetails, type CardPlayer } from "./PlayerHoverCard";

/** Where the card goes for a card height: its right edge's distance from the window's right, its top, and the pointer's height in it. */
export interface CardPlace {
  right: number;
  top: number;
  notch: number;
  /** The card is right of its target: its pointer is on the left edge. */
  flip?: boolean;
}

interface Target {
  /** Who is hovered: the same key keeps the card (presence updates refresh it in place). */
  id: string;
  p: CardPlayer;
  place: (height: number) => CardPlace;
}

const useHover = create<{ target: Target | null; open: boolean }>(() => ({ target: null, open: false }));

/** Before a card opens: long enough that passing over the column opens nothing. */
const OPEN_DELAY = 220;
/** After leaving: long enough to move onto the next row and keep the card open. */
const CLOSE_DELAY = 90;
let openTimer: number | undefined;
let closeTimer: number | undefined;

function closeNow() {
  window.clearTimeout(openTimer);
  window.clearTimeout(closeTimer);
  useHover.setState({ target: null, open: false });
}

/**
 * Makes an element a hover target for a player's card. `place` is asked where the card goes once
 * its height is known. Returns the handlers to put on the element, whether its card is open, and
 * `close` (for a click, a menu or a drag, which put the card away at once).
 */
export function usePlayerHover(id: string, p: CardPlayer, place: (height: number) => CardPlace) {
  const active = useHover((s) => s.open && s.target?.id === id);
  const placeRef = useRef(place);
  placeRef.current = place;
  const target = (): Target => ({ id, p, place: (h) => placeRef.current(h) });

  // Presence changed while hovered: the card shows the new state.
  useEffect(() => {
    const s = useHover.getState();
    if (s.target?.id === id && s.target.p !== p) useHover.setState({ target: { ...s.target, p } });
  }, [id, p]);
  // The element went away while hovered (the friend moved folder, the list closed).
  useEffect(
    () => () => {
      if (useHover.getState().target?.id === id) closeNow();
    },
    [id],
  );

  const onMouseEnter = () => {
    window.clearTimeout(closeTimer);
    const s = useHover.getState();
    // Start loading now, while the pause runs.
    void loadCardDetails(p);
    if (s.open) {
      // A card is open: swap to this player at once.
      useHover.setState({ target: target() });
      return;
    }
    useHover.setState({ target: target() });
    window.clearTimeout(openTimer);
    openTimer = window.setTimeout(() => useHover.setState({ open: true }), OPEN_DELAY);
  };
  const onMouseLeave = () => {
    window.clearTimeout(openTimer);
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => useHover.setState({ target: null, open: false }), CLOSE_DELAY);
  };
  return { active, onMouseEnter, onMouseLeave, close: closeNow };
}

/** A player's card details: from the cache at once when fresh, else once loaded. */
function useCardDetails(p: CardPlayer | null): { key: string; d: CardDetails } | null {
  const key = p ? cardDetailsKey(p) : "";
  const [loaded, setLoaded] = useState<{ key: string; d: CardDetails } | null>(null);
  useEffect(() => {
    if (!p || cachedCardDetails(key)) return;
    let alive = true;
    void loadCardDetails(p).then((d) => alive && setLoaded({ key, d }));
    return () => {
      alive = false;
    };
    // The key holds everything that decides what to load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!p) return null;
  const hit = cachedCardDetails(key);
  if (hit) return { key, d: hit };
  return loaded?.key === key ? loaded : null;
}

interface Shown {
  target: Target;
  d: CardDetails;
}

/** The one card on screen; mounted once in the shell. */
export function PlayerHoverLayer() {
  const target = useHover((s) => s.target);
  const open = useHover((s) => s.open);
  const details = useCardDetails(target?.p ?? null);
  const reduce = useReduceMotion();
  // What is on screen: the hovered player once their card is ready; while the next one loads,
  // the one already showing stays. Closed, nothing (so a later hover never flashes an old card).
  const last = useRef<Shown | null>(null);
  let shown: Shown | null = null;
  if (open && target && details) shown = { target, d: details.d };
  else if (open && target && last.current) shown = last.current;
  last.current = shown;

  return createPortal(
    <AnimatePresence>
      {shown && (
        <motion.div
          key="player-card"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: reduce ? 0 : DURATION.micro, ease: EASE } }}
          transition={{ duration: reduce ? 0 : DURATION.micro, ease: EASE }}
          style={{ willChange: "opacity" }}
          className="pointer-events-none fixed inset-0 z-[150]"
        >
          <Placed shown={shown} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Measures the card before the first paint and puts it where its target wants it. */
function Placed({ shown }: { shown: Shown }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CardPlace | null>(null);
  const { target, d } = shown;
  useLayoutEffect(() => {
    const h = box.current?.offsetHeight ?? 0;
    const next = target.place(h);
    setAt((cur) => (cur && cur.right === next.right && cur.top === next.top && cur.notch === next.notch && cur.flip === next.flip ? cur : next));
  });
  return (
    <div ref={box} className="absolute" style={at ? { right: at.right, top: at.top } : { right: 0, top: 0, visibility: "hidden" }}>
      <PlayerHoverCard p={target.p} d={d} notch={at?.notch ?? 0} flip={at?.flip} />
    </div>
  );
}
