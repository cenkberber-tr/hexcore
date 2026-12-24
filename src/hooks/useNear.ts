// Whether an element has come near the visible part of its scroll box. Long lists draw a row's
// content only then: `content-visibility` alone spares the browser's work, not React's, which
// built hundreds of rows nobody had scrolled to. Once near it stays so: a row is built once.
import { useEffect, useRef, useState, type RefObject } from "react";

/** How far outside the box a row is already drawn, in px: about two screens, so a fast scroll meets no gaps. */
const AHEAD = 1400;

/** The box an element scrolls in (whether or not it has anything to scroll yet). */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

/** One observer for each scroll box; a margin only counts from the box itself, never from the window. */
const observers = new WeakMap<Element, { io: IntersectionObserver; on: Map<Element, () => void> }>();
function watch(el: HTMLElement, near: () => void): () => void {
  const root = scroller(el) ?? document.documentElement;
  let entry = observers.get(root);
  if (!entry) {
    const on = new Map<Element, () => void>();
    const io = new IntersectionObserver((list) => list.forEach((e) => e.isIntersecting && on.get(e.target)?.()), { root: root === document.documentElement ? null : root, rootMargin: `${AHEAD}px 0px` });
    entry = { io, on };
    observers.set(root, entry);
  }
  const { io, on } = entry;
  on.set(el, near);
  io.observe(el);
  return () => {
    on.delete(el);
    io.unobserve(el);
  };
}

/** `now`: draw it at once (the first rows, an opened one). */
export function useNear<T extends HTMLElement>(now: boolean): [RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(now);
  if (now && !near) setNear(true);
  useEffect(() => {
    if (near || !ref.current) return;
    return watch(ref.current, () => setNear(true));
  }, [near]);
  return [ref, near];
}
