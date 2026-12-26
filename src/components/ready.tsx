// New content comes in whole. What has just been opened (a page, a tab, a dialog) stays unseen
// while the first answers it asked for are on their way, then plays its entrance once. Before, the
// entrance ran on an empty page and the content popped in after it.
//
// A gate counts what its content waits for: hooks that load something call `useWaiting`. Content
// that waits for nothing shows on its first frame. A gate inside another holds the outer one too.
// Nothing waits longer than the gate's limit: slow content then shows its own loading state.
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

export interface Gate {
  /** Something is on its way; the returned call says it came. */
  wait: () => () => void;
}

export const GateContext = createContext<Gate | null>(null);

/** Whether the page this is in shows yet: for what it draws outside its own box (PageBackdrop), to come with it. */
export const PageShownContext = createContext(true);

/** Once the last answer is in, how long to see whether it asks for more (ms). */
const SETTLE_MS = 30;
/** The longest wait for pictures after the answers (ms). */
const PICTURES_MS = 300;

/** Holds the content this is in while `waiting`. */
export function useWaiting(waiting: boolean) {
  const gate = useContext(GateContext);
  useLayoutEffect(() => (waiting ? gate?.wait() : undefined), [gate, waiting]);
}

/** Pictures on screen in `root` that haven't come yet. */
function missingPictures(root: HTMLElement): HTMLImageElement[] {
  return [...root.querySelectorAll("img")].filter((img) => {
    if (img.complete || !img.getAttribute("src")) return false;
    const r = img.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  });
}

/**
 * Whether the content may show, and the gate to give it (GateContext.Provider). `limit` is the
 * longest wait in ms. With `pictures`, those on screen in it are waited for too, briefly.
 */
export function useGate(limit: number, pictures?: RefObject<HTMLElement>): { ready: boolean; gate: Gate } {
  const outer = useContext(GateContext);
  const [ready, setReady] = useState(false);
  const state = useRef({ waiting: 0, open: false, timer: 0, settle: () => {} });
  const gate = useMemo<Gate>(
    () => ({
      wait: () => {
        const s = state.current;
        if (s.open) return () => {};
        s.waiting++;
        window.clearTimeout(s.timer);
        let came = false;
        return () => {
          if (came) return;
          came = true;
          if (--s.waiting === 0 && !s.open) s.timer = window.setTimeout(() => s.settle(), SETTLE_MS);
        };
      },
    }),
    [],
  );
  // Runs after the content's own effects, so what it waits for is counted already.
  useLayoutEffect(() => {
    const s = state.current;
    if (s.open) return;
    let done: (() => void) | undefined;
    let latest = 0;
    const open = () => {
      s.open = true;
      window.clearTimeout(s.timer);
      window.clearTimeout(latest);
      setReady(true);
      done?.();
    };
    s.settle = () => {
      const missing = pictures?.current ? missingPictures(pictures.current) : [];
      if (!missing.length) return open();
      let left = missing.length;
      const came = () => --left === 0 && !s.open && s.waiting === 0 && open();
      for (const img of missing) {
        img.addEventListener("load", came, { once: true });
        img.addEventListener("error", came, { once: true });
      }
      s.timer = window.setTimeout(open, PICTURES_MS);
    };
    if (s.waiting === 0) {
      open();
      return;
    }
    done = outer?.wait();
    latest = window.setTimeout(open, limit);
    return () => {
      window.clearTimeout(s.timer);
      window.clearTimeout(latest);
      done?.();
    };
    // Once, when the content mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { ready, gate };
}
