// The champion grid as the inside of a ball: flat in the middle, and past it the rows turn away and
// shrink towards the edges. Only the look changes: a tile's place in the page stays its own, so
// scrolling, the keyboard and the glide of a new order work as before.
import { useLayoutEffect, type RefObject } from "react";
import { usePrefs } from "@/hooks/useClientSettings";

/** Half of the middle band that stays flat, in px. */
const FLAT = 48;
const RADIUS = 185;
/** How far the eye is; nearer makes the edges smaller. */
const EYE = 600;
/** Turned this far, a row has gone round the edge. */
const GONE = 1.4;
/** Scrolled this far from an end, that end is fully bent. The first and last rows rest flat, or they could never be seen straight. */
const EASE_IN = 150;
/** The wheel's travel eases out with this time constant, ms. */
const GLIDE = 85;
/** While it turns, every row leans with the speed (radians per px a frame), at most this much. */
const SWING = 0.007;
const MAX_SWING = 0.2;

/**
 * A tile's transform. `x`, `y`: its middle from the box's middle; `top`, `bottom`: how far the list
 * can still scroll that way; `swing`: the lean of the turning ball. Null: it stands as it is.
 */
export function onSphere(x: number, y: number, top: number, bottom: number, swing = 0): { transform: string; opacity: number } | null {
  const past = Math.abs(y) - FLAT;
  const bend = Math.min(1, Math.max(0, (y < 0 ? top : bottom) / EASE_IN));
  const angle = Math.max(0, past / RADIUS);
  if ((angle === 0 || bend === 0) && (Math.abs(swing) < 0.002 || angle >= GONE)) return null;
  // Out of the box by now.
  if (angle >= GONE) return null;
  const side = Math.sign(y);
  const small = EYE / (EYE + RADIUS * (1 - Math.cos(angle)));
  const scale = 1 + (small - 1) * bend;
  // Not drawn in towards the middle by the distance too: the last row would lie over the names above it.
  const dy = angle ? (side * (FLAT + RADIUS * Math.sin(angle)) - y) * bend : 0;
  const dx = x * (scale - 1);
  const turn = -side * angle * bend + swing;
  const lean = (x / 300) * Math.min(1, angle) * 0.6 * bend;
  const opacity = angle < 0.75 ? 1 : 1 - bend * ((angle - 0.75) / (GONE - 0.75));
  const n = (v: number, d = 2) => Number(v.toFixed(d));
  return { transform: `translate(${n(dx)}px, ${n(dy)}px) perspective(${EYE}px) rotateX(${n(turn, 4)}rad) rotateY(${n(lean, 4)}rad) scale(${n(scale, 4)})`, opacity: n(opacity) };
}

/** False with the client's Low Spec Mode on. */
export function useFullEffects(): boolean {
  const { values } = usePrefs<{ potatoModeEnabled: boolean }>("local", "lol-user-experience", 3);
  return !values.potatoModeEnabled;
}

/** Bends the places (`[data-place]`) of a grid in its scroll box; `order` changes when the tiles do. */
export function useSphere(grid: RefObject<HTMLDivElement | null>, order: string, on: boolean) {
  useLayoutEffect(() => {
    const box = grid.current?.parentElement;
    if (!box || !on) return;
    // Their places don't change while scrolling: read once.
    const places = [...box.querySelectorAll<HTMLElement>("[data-place]")].map((el) => ({ el, x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, was: "" }));
    let frame = 0;
    let swing = 0;
    // The wheel moves a goal, and the list glides to it. Null: nothing glides.
    let goal: number | null = null;
    let at = box.scrollTop;
    let last = 0;
    const draw = () => {
      const { scrollTop, clientHeight, clientWidth, scrollHeight } = box;
      const bottom = scrollHeight - clientHeight - scrollTop;
      for (const p of places) {
        const to = onSphere(p.x - clientWidth / 2, p.y - scrollTop - clientHeight / 2, scrollTop, bottom, swing);
        const now = to ? `${to.transform}|${to.opacity}` : "";
        if (now === p.was) continue;
        p.was = now;
        p.el.style.transform = to?.transform ?? "";
        p.el.style.opacity = to ? String(to.opacity) : "";
      }
    };
    const step = (now: number) => {
      frame = 0;
      if (goal !== null) {
        const dt = Math.min(50, last ? now - last : 16);
        last = now;
        const move = (goal - at) * (1 - Math.exp(-dt / GLIDE));
        const done = Math.abs(goal - at) < 0.5;
        at = done ? goal : at + move;
        swing = done ? 0 : Math.max(-MAX_SWING, Math.min(MAX_SWING, ((move * 16) / dt) * SWING));
        if (done) goal = null;
        box.scrollTop = at;
      }
      draw();
      if (goal !== null) frame = requestAnimationFrame(step);
    };
    const onScroll = () => {
      // Moved by something else (the scrollbar, the keyboard): that wins.
      if (goal !== null && Math.abs(box.scrollTop - at) > 2) {
        goal = null;
        swing = 0;
      }
      frame ||= requestAnimationFrame(step);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      if (goal === null) {
        at = box.scrollTop;
        last = 0;
      }
      const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * box.clientHeight : e.deltaY;
      goal = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, (goal ?? at) + px));
      frame ||= requestAnimationFrame(step);
    };
    draw();
    box.addEventListener("scroll", onScroll, { passive: true });
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      box.removeEventListener("scroll", onScroll);
      box.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame);
      for (const p of places) {
        p.el.style.transform = "";
        p.el.style.opacity = "";
      }
    };
  }, [grid, order, on]);
}
