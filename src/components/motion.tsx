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
//   layoutId     a marker sliding between options (active tab rails)
//
// No exit animations on content that swaps in place: when the window is
// hidden (the client opening) a paused exit kept the old content on screen, so
// new content simply fades in over nothing. Dialogs and popovers do exit.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, MotionGlobalConfig, type Transition } from "framer-motion";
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

/** New content (another tab, view or filter) fades and rises in when `id` changes, once it is whole. */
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
      initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }}
      animate={ready ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: reduceMotion ? 0 : FADE_DURATION, ease: EASE }}
      className={className}
    >
      <GateContext.Provider value={gate}>{children}</GateContext.Provider>
    </motion.div>
  );
}

/** A section that slides open and closed (its height from 0 to its own). */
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

/** A dropdown or popover: fades in and drops a few pixels into place. */
/**
 * `fade`: only fades in, with no nudge (the client's hover cards).
 * `instant`: hidden at once (a hover card handed straight to its neighbour).
 */
export function Pop({
  show,
  children,
  className = "",
  fade = false,
  instant = false,
}: {
  show: boolean;
  children: ReactNode;
  className?: string;
  fade?: boolean;
  instant?: boolean;
}) {
  const reduceMotion = useReduceMotion();
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={reduceMotion ? false : fade ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
          // A fade moves nothing: no transform at all, and the layer kept for its whole life, so
          // text and thin lines (a card's pointer) don't shift when the fade ends.
          animate={fade ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          style={fade ? { willChange: "opacity" } : undefined}
          exit={
            reduceMotion || instant
              ? { opacity: 0, transition: { duration: 0 } }
              : fade
                ? { opacity: 0, transition: { duration: 0.15 } }
                : { opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.15 } }
          }
          transition={{ duration: FADE_DURATION, ease: EASE }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Smoothly fades and nudges newly loaded panel/list content into place unless Reduce motion is enabled. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const reduceMotion = useReduceMotion();
  if (reduceMotion) return <div className={className}>{children}</div>;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: FADE_DURATION, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
