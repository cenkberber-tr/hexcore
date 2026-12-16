// The grid's suggested order, held still. Suggestions change with every batch of matches and
// every bit of draft data that loads, and the tiles would move each time. The grid takes a first
// order early (from the matches kept on this computer, or after a few seconds of loading), then
// the final one when everything is in, and never moves while the pointer is over it.
import { useEffect, useRef, useState } from "react";

/** Loading must have stopped for this long: one step often starts the next. */
const SETTLE_MS = 400;
/** Without matches kept on this computer, a first order is taken after this long. */
const FIRST_MS = 3000;

export interface OrderSource<T> {
  items: T[];
  loading: boolean;
  /** Already shows the matches kept on this computer, while newer ones load. */
  fromDisk: boolean;
}

type Stage = "none" | "first" | "full";

/**
 * `pointerOver`: the player may be about to click, so changes wait. `context`: what the grid
 * shows (ban or pick, filter, search); when it changes, the tiles change anyway and the newest
 * order comes with them.
 */
export function useHeldOrder<T>(source: OrderSource<T>, pointerOver: boolean, context: string): { items: T[]; loading: boolean } {
  const { items, loading, fromDisk } = source;
  const latest = useRef(items);
  latest.current = items;
  const [held, setHeld] = useState<{ items: T[]; stage: Stage; context: string }>({ items: [], stage: "none", context });
  const [settled, setSettled] = useState(false);

  if (held.context !== context) setHeld({ items: held.stage === "none" ? [] : items, stage: held.stage, context });

  useEffect(() => {
    if (loading) {
      setSettled(false);
      return;
    }
    const id = window.setTimeout(() => setSettled(true), SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [loading]);

  // The first order, once.
  const opened = useRef(Date.now());
  const waiting = held.stage === "none" && !settled && !pointerOver && items.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(
      () => setHeld((h) => (h.stage === "none" ? { ...h, items: latest.current, stage: "first" } : h)),
      Math.max(SETTLE_MS, fromDisk ? 0 : opened.current + FIRST_MS - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, [waiting, fromDisk]);

  // The final order, and later changes (the enemy's picks), while nothing is loading.
  useEffect(() => {
    if (!settled || pointerOver) return;
    setHeld((h) => (h.items === items && h.stage === "full" ? h : { ...h, items, stage: "full" }));
  }, [settled, pointerOver, items]);

  return { items: held.items, loading: !settled };
}
