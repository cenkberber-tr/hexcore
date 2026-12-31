// Hexcore's motion system. Everything that changes on screen moves a little:
// nothing appears, disappears or swaps without a short animation. All of it
// runs on one rhythm (the ease and durations below) and all of it honours
// Settings › Reduce motion:
//
// - with Reduce motion on, `applyReduceMotion` (called by the app root) makes
//   framer-motion skip every animation and the `reduce-motion` class on <html>
//   zeroes CSS transitions and keyframes (src/index.css), so nothing moves;
// - the helpers here also pass zero durations themselves, so they stay correct
//   wherever they are rendered.
//
// Which helper for what:
//   Pop          dropdowns, popovers, hover cards
//   Collapse     sections that open and close in place
//   AutoHeight   a box following its content's height
//   FadeSwitch   content replaced in place (tabs, filters)
//   Reveal       content that has just loaded
//   Modal        a dialog with nothing to grow from (src/components/Modal.tsx)
//   MorphDialog  a dialog that grows out of the panel or card it belongs to
//
// Menus, dialogs and new content fade in where they stand: a box that slides or grows into place is
// drawn off the pixel grid on the way and visibly jumps onto it at the end (CLAUDE.md, 15).
//
//   layoutId     a marker sliding between options (active tab rails)
//                Always a motion.span with layoutDependency={0}: it then moves only when another option
//                takes it. Without it, a page kept hidden was measured at 0,0 and its marker flew in from
//                the top left when the page came back (seen 2026-12-31).
//
// No exit animations on content that swaps in place: when the window is
// hidden (the client opening) a paused exit kept the old content on screen, so
// new content simply fades in over nothing. Dialogs and popovers do exit.
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion, MotionGlobalConfig, type HTMLMotionProps, type Transition } from "framer-motion";
import { useSettings } from "@/stores/settings";
import { GateContext, useGate } from "./ready";

export const EASE = [0.22, 1, 0.36, 1] as const;

/** Every duration in the app, in seconds. */
export const DURATION = {
  /** Hover and press feedback, colours. */
  micro: 0.15,
  /** Fading new content in. */
  fade: 0.22,
  /** Height changes and opening/closing. */
  size: 0.3,
  /** A modal rising into place. */
  modal: 0.26,
  /** A morph dialog's frame growing out of its source. */
  morph: 0.4,
} as const;

/** Height changes and opening/closing. */
export const SIZE_DURATION = DURATION.size;
/** Fading new content in. */
export const FADE_DURATION = DURATION.fade;

/** Turn every animation off (or back on) app-wide; the app root calls it when the setting changes. */
export function applyReduceMotion(on: boolean) {
  MotionGlobalConfig.skipAnimations = on;
  document.documentElement.classList.toggle("reduce-motion", on);
}

/** A transition on the shared rhythm, or none at all with Reduce motion on. */
export function useTransition(duration: number = DURATION.fade, extra: Transition = {}): Transition {
  const reduce = useReduceMotion();
  return reduce ? { duration: 0 } : { duration, ease: EASE, ...extra };
}

export const useReduceMotion = () => useSettings((s) => s.reduceMotion);

/**
 * Animates its height to whatever its content needs (tab changes, lists
 * switching layout, images arriving). The content is measured with a
 * ResizeObserver; the first measurement is applied without animating.
 */
export function AutoHeight({ children, className = "" }: { children: ReactNode; className?: string }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  const reduceMotion = useReduceMotion();
  const first = useRef(true);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const instant = reduceMotion || first.current;
  if (height !== "auto") first.current = false;
  return (
    <motion.div initial={false} animate={{ height }} transition={instant ? { duration: 0 } : { duration: SIZE_DURATION, ease: EASE }} className={`overflow-hidden ${className}`}>
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}

/** The longest a new view stays unseen for its first answers, in ms (see ready.tsx). */
const VIEW_LIMIT = 400;

/** New content (another tab, view or filter) fades in when `id` changes, once it is whole. */
export function FadeSwitch({ id, children, className = "" }: { id: string; children: ReactNode; className?: string }) {
  return (
    <FadeIn key={id} className={className}>
      {children}
    </FadeIn>
  );
}

function FadeIn({ children, className }: { children: ReactNode; className: string }) {
  const reduceMotion = useReduceMotion();
  const { ready, gate } = useGate(VIEW_LIMIT);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={ready ? { opacity: 1 } : undefined}
      transition={{ duration: reduceMotion ? 0 : FADE_DURATION, ease: EASE }}
      className={className}
    >
      <GateContext.Provider value={gate}>{children}</GateContext.Provider>
    </motion.div>
  );
}

/** A section that slides open and closed (its height from 0 to its own). */
/** Longer than any screen's own fade. */
const GONE_MS = 900;

/**
 * AnimatePresence for the screens that cover the window. A fade can stall (the window in the
 * background as a phase ends) and then never says it is over: the screen stayed behind the pages
 * unseen, asking the client and ticking its clock. Closed, it is taken down after a moment anyway.
 */
export function ScreenPresence({ shown, initial, children }: { shown: boolean; /** False: one already there at the start simply is. */ initial?: boolean; children: ReactNode }) {
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (shown) return;
    const id = window.setTimeout(() => setRound((n) => n + 1), GONE_MS);
    return () => window.clearTimeout(id);
  }, [shown]);
  return <AnimatePresence key={round} initial={initial}>{children}</AnimatePresence>;
}

export function Collapse({ open, children, className = "" }: { open: boolean; children: ReactNode; className?: string }) {
  const reduceMotion = useReduceMotion();
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="collapse"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={reduceMotion ? { duration: 0 } : { duration: SIZE_DURATION, ease: EASE }}
          className={`overflow-hidden ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Keeps a floating box (a popover, a dialog) on whole screen pixels, whatever the window's zoom.
 *
 * Centred boxes come to rest on half pixels, and so do most boxes at 80% and 125%: their lines and
 * text would then round one way while they fade and another at rest (CLAUDE.md, invariant 15).
 *
 * The box is moved by its layout, never by a transform: the client's browser draws a transformed
 * box as a picture and then shifts that picture by the fraction, which blurs every letter in it.
 * For the same reason such a box has `will-change: opacity`, not `transform`.
 */
export function useWholePixels(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const off = (v: number) => {
      const d = (Math.round(v * devicePixelRatio) - v * devicePixelRatio) / devicePixelRatio;
      return Math.abs(d) > 0.005 ? d : 0;
    };
    const place = () => {
      const st = el.style;
      // What was added last time comes off first, so it is measured where it stands by itself.
      if (el.dataset.placed) {
        for (const side of el.dataset.placed.split(" ")) st.removeProperty(side);
        delete el.dataset.placed;
      }
      const { position } = getComputedStyle(el);
      const floats = position === "absolute" || position === "fixed";
      const at = el.getBoundingClientRect();
      const placed: string[] = [];
      const put = (side: string, px: number) => {
        st.setProperty(side, `${px.toFixed(4)}px`);
        placed.push(side);
      };
      for (const [axis, start, end] of [["x", "left", "right"], ["y", "top", "bottom"]] as const) {
        const d = off(at[axis]);
        if (!d) continue;
        if (!floats) {
          put(start, (parseFloat(getComputedStyle(el)[start]) || 0) + d);
          continue;
        }
        const margin = (side: string) => parseFloat(getComputedStyle(el).getPropertyValue(`margin-${side}`)) || 0;
        put(`margin-${start}`, margin(start) + d);
        // Held by its other edge: that margin moves it.
        if (Math.abs(el.getBoundingClientRect()[axis] - at[axis]) < Math.abs(d) / 2) put(`margin-${end}`, margin(end) - d);
      }
      if (!floats && placed.length && position === "static") {
        st.position = "relative";
        placed.push("position");
      }
      if (placed.length) el.dataset.placed = placed.join(" ");
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [ref]);
}

/**
 * A dropdown or popover: fades in where it stands. `instant`: hidden at once (a hover card handed
 * straight to its neighbour).
 */
export function Pop({
  show,
  children,
  className = "",
  instant = false,
}: {
  show: boolean;
  children: ReactNode;
  className?: string;
  instant?: boolean;
}) {
  const reduceMotion = useReduceMotion();
  return (
    <AnimatePresence>
      {show && (
        <PopBox
          initial={reduceMotion ? false : { opacity: 0 }}
          // It moves nothing and keeps its layer for its whole life, so text and thin lines don't
          // shift when the fade ends. Never "transform": see useWholePixels.
          animate={{ opacity: 1 }}
          style={{ willChange: "opacity" }}
          exit={
            reduceMotion || instant
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: { duration: 0.15 } }
          }
          transition={{ duration: FADE_DURATION, ease: EASE }}
          className={className}
        >
          {children}
        </PopBox>
      )}
    </AnimatePresence>
  );
}

const PopBox = forwardRef<HTMLDivElement, HTMLMotionProps<"div">>(function PopBox(props, outer) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(outer, () => box.current!);
  useWholePixels(box);
  return <motion.div ref={box} data-pop="" {...props} />;
});

/** Smoothly fades newly loaded panel/list content into place unless Reduce motion is enabled. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const reduceMotion = useReduceMotion();
  if (reduceMotion) return <div className={className}>{children}</div>;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: FADE_DURATION, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
