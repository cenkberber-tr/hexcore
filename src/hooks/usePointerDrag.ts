// Dragging one thing onto another with the pointer: a picture follows it, and what lies under it is
// asked for by the caller. Native drag and drop isn't used: inside the client's frame its picture
// and cursor can't be controlled.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export function usePointerDrag<T, O>({ targetAt, onStart, onDrop, size }: { targetAt: (x: number, y: number, held: T) => O | null; onStart?: (held: T) => void; onDrop: (held: T, over: O | null) => void; size: [number, number] }) {
  const [held, setHeld] = useState<T | null>(null);
  const [over, setOver] = useState<O | null>(null);
  /** Put on a fixed box at 0, 0: it is carried along, its middle under the pointer. */
  const ghost = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  /** A drag just ended on what it began on: that press isn't a click. */
  const wasDrag = useRef(false);
  const calls = useRef({ targetAt, onStart, onDrop });
  calls.current = { targetAt, onStart, onDrop };
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);
  const [w, h] = size;
  const follow = useCallback(() => {
    if (ghost.current) ghost.current.style.transform = `translate(${Math.round(at.current.x - w / 2)}px, ${Math.round(at.current.y - h / 2)}px)`;
  }, [w, h]);
  useLayoutEffect(() => {
    if (held) follow();
  }, [held, follow]);

  const grab = useCallback(
    (e: ReactPointerEvent, what: T) => {
      wasDrag.current = false;
      if (e.button !== 0) return;
      const from = { x: e.clientX, y: e.clientY };
      let on = false;
      let target: O | null = null;
      const move = (ev: PointerEvent) => {
        at.current = { x: ev.clientX, y: ev.clientY };
        if (!on) {
          if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
          on = true;
          wasDrag.current = true;
          calls.current.onStart?.(what);
          setHeld(() => what);
        }
        follow();
        const next = calls.current.targetAt(ev.clientX, ev.clientY, what);
        if (next !== target) {
          target = next;
          setOver(() => next);
        }
      };
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", end);
        window.removeEventListener("blur", end);
        setHeld(null);
        setOver(null);
      };
      const up = () => {
        end();
        // The click that ends the drag comes right after; later ones count again.
        setTimeout(() => (wasDrag.current = false));
        if (on) calls.current.onDrop(what, target);
      };
      stop.current = end;
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", end);
      window.addEventListener("blur", end);
    },
    [follow],
  );
  return { held, over, grab, ghost, wasDrag };
}
