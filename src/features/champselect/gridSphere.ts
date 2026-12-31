// The champion grid as the inside of a ball: flat in the middle, and past it the rows turn away and
// shrink towards the edges. Only the look changes: a tile's place in the page stays its own, so
// scrolling, the keyboard and the glide of a new order work as before.
//
// A list long enough to fill the ball has no end: after the last champion comes the first again, in the
// same row. No tile is there twice: each stands in the one of its places (once a lap) that is near, moved
// there by `left` and `top`. The scroll box is as tall as three rounds of whole rows, and is put back by
// one round, unseen, before it reaches an end.
import { useLayoutEffect, useRef, type RefObject } from "react";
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
/** How firmly the list is drawn to where the wheel sent it, per ms: there in about a third of a second. */
const PULL = 0.015;
/** While it turns, every row leans with the speed (radians per px a frame), at most this much. */
const SWING = 0.006;
const MAX_SWING = 0.1;

/** Tiles in a row. */
export const COLUMNS = 6;
/** Rows further from the middle than this are gone, px. */
const REACH = FLAT + RADIUS * GONE;
/** As many as the ball can show at once (seven rows); fewer would leave holes, so a shorter list keeps its ends. */
export const LOOP_FROM = COLUMNS * 7;
/** The first row starts this far below the box's top, where it is nearly straight. */
const FIRST_AT = 83;

/** The place of tile `i` of `count`, among places counted on without an end: the one of the `count` places from `from` on. */
export const placeOf = (i: number, from: number, count: number) => from + ((((i - from) % count) + count) % count);

/** The first of the `count` places round the middle row of the box; `mid` is the box's middle from the first row's, `pitch` a row's height. */
export function firstPlace(mid: number, pitch: number, count: number): number {
  const row = Math.ceil((mid - REACH) / pitch);
  // What the ball doesn't need is shared out above and below.
  return (row - Math.floor((Math.floor(count / COLUMNS) - LOOP_FROM / COLUMNS) / 2)) * COLUMNS;
}

/**
 * One step of the glide, `dt` ms long: `off` is how far the list is from its goal, `speed` in px a ms. It
 * sets off and comes to rest softly and never passes the goal; a new goal bends the speed, never breaks it.
 */
export function glide(off: number, speed: number, dt: number): { off: number; speed: number } {
  const fade = Math.exp(-PULL * dt);
  const drive = (speed + PULL * off) * dt;
  return { off: (off + drive) * fade, speed: (speed - PULL * drive) * fade };
}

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

/** Bends the places (`[data-place]`) of a grid in its scroll box, and joins a long list's ends; `order` changes when the tiles do. */
export function useSphere(grid: RefObject<HTMLDivElement | null>, order: string, on: boolean) {
  /** Where the endless list stood, for when its tiles change. */
  const stood = useRef<{ top: number; count: number } | null>(null);
  useLayoutEffect(() => {
    const box = grid.current?.parentElement;
    if (!box || !on) {
      stood.current = null;
      return;
    }
    // Their places don't change while scrolling: read once.
    const places = [...box.querySelectorAll<HTMLElement>("[data-place]")].map((el) => ({ el, x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, was: "", place: -1, dx: 0, dy: 0 }));
    const count = places.length;
    const loop = count >= LOOP_FROM;
    const [one, next, below] = [places[0], places[1], places[COLUMNS]];
    const pitchX = loop ? next!.x - one!.x : 0;
    const pitch = loop ? below!.y - one!.y : 0;
    const middle = loop ? one!.x + (pitchX * (COLUMNS - 1)) / 2 : box.clientWidth / 2;
    // As many rows as there are tiles: whole laps in whole rows, whatever is left over in the last one.
    const round = count * pitch;
    if (loop) {
      const el = grid.current!;
      el.style.paddingBottom = `${round * 3 - el.offsetHeight + parseFloat(getComputedStyle(el).paddingBottom)}px`;
      box.dataset.loop = "";
      const start = round + one!.el.offsetTop - FIRST_AT;
      const was = stood.current;
      // The same row stays on top when some tiles went or came; a list now shorter than that starts anew.
      const row = was && was.count !== count ? Math.floor((((Math.round((was.top - start + round) / pitch) * COLUMNS) % was.count) + was.count) % was.count / COLUMNS) : 0;
      box.scrollTop = was?.count === count ? was.top : start + (row * COLUMNS < count ? row * pitch : 0);
    }
    const height = box.clientHeight;
    const end = box.scrollHeight - height;
    let frame = 0;
    // The wheel moves a goal, and the list glides to it. Null: nothing glides.
    let goal: number | null = null;
    let at = box.scrollTop;
    let speed = 0;
    let last = 0;
    let from = NaN;
    /** Every tile to its place near `top`. */
    const settle = (top: number) => {
      stood.current = { top, count };
      const first = firstPlace(top + height / 2 - one!.y, pitch, count);
      if (first === from) return;
      from = first;
      places.forEach((p, i) => {
        const place = placeOf(i, from, count);
        if (place === p.place) return;
        p.place = place;
        p.dx = ((place % COLUMNS) - (i % COLUMNS)) * pitchX;
        p.dy = (Math.floor(place / COLUMNS) - Math.floor(i / COLUMNS)) * pitch;
        p.el.style.left = `${p.dx}px`;
        p.el.style.top = `${p.dy}px`;
      });
    };
    const draw = (top: number) => {
      if (loop) settle(top);
      const swing = Math.max(-MAX_SWING, Math.min(MAX_SWING, speed * 16 * SWING));
      for (const p of places) {
        const y = p.y + p.dy - top - height / 2;
        // Out of the ball, and it was before.
        if (Math.abs(y) >= REACH && !p.was) continue;
        const to = onSphere(p.x + p.dx - middle, y, loop ? Infinity : top, loop ? Infinity : end - top, swing);
        const now = to?.transform ?? "";
        if (now === p.was) continue;
        p.was = now;
        p.el.style.transform = now;
        p.el.style.opacity = to && to.opacity < 1 ? String(to.opacity) : "";
      }
    };
    // The box is read and scrolled before any tile is touched: the browser lays the page out once a frame, not twice.
    const step = (now: number) => {
      frame = 0;
      let top = box.scrollTop;
      const was = top;
      if (goal !== null) {
        const next = glide(at - goal, speed, Math.min(50, last ? now - last : 8));
        last = now;
        speed = next.speed;
        at = goal + next.off;
        if (Math.abs(next.off) < 0.5 && Math.abs(speed) < 0.01) {
          at = goal;
          goal = null;
          speed = 0;
        }
        // On whole pixels of the screen, as the browser puts it there anyway: the tiles are bent for where it really stands.
        top = Math.round(at * devicePixelRatio) / devicePixelRatio;
      }
      // Back by a round before an end comes near: everything looks the same there.
      const by = !loop ? 0 : top < round ? round : top >= round * 2 ? -round : 0;
      if (by) {
        top += by;
        at += by;
        if (goal !== null) goal += by;
      }
      if (top !== was) box.scrollTop = top;
      draw(top);
      if (goal !== null) frame = requestAnimationFrame(step);
    };
    const onScroll = () => {
      // Moved by something else (the scrollbar, the keyboard): that wins.
      if (goal !== null && Math.abs(box.scrollTop - at) > 2) {
        goal = null;
        speed = 0;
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
      const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * height : e.deltaY;
      goal = (goal ?? at) + px;
      if (!loop) goal = Math.max(0, Math.min(end, goal));
      frame ||= requestAnimationFrame(step);
    };
    step(0);
    if (!loop) stood.current = null;
    box.addEventListener("scroll", onScroll, { passive: true });
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      box.removeEventListener("scroll", onScroll);
      box.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame);
      for (const p of places) {
        p.el.style.transform = "";
        p.el.style.opacity = "";
        p.el.style.left = "";
        p.el.style.top = "";
      }
      if (!loop) return;
      delete box.dataset.loop;
      if (grid.current) grid.current.style.paddingBottom = "";
      box.scrollTop = 0;
    };
  }, [grid, order, on]);
}
