// The opening animation inside the window, once per start: the hextech core lights up in its
// halo, the name draws in under it with a gold line. Then, when the sign-in screen is under it
// (the client is closed), the core glides to its place there while the rest fades, and hands
// over without a seam (the same drawing at the same spot); otherwise the whole layer fades
// away over the app. About two seconds; with Reduce motion the mark only shows and fades.
// Clicking skips it. Above everything (z-[250]): nothing else is open at start.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import logo from "@/assets/logo-glow.svg";

/** How long the splash holds before it leaves, in ms. */
const HOLD_MS = 1700;
const HOLD_REDUCED_MS = 600;
const LOGO = 176;
const GLIDE = 0.65;

/** Where the logo goes: its move and scale onto the sign-in screen's mark, if one is shown. */
type Glide = { x: number; y: number; scale: number };

export function Splash() {
  const reduceMotion = useReduceMotion();
  const [shown, setShown] = useState(true);
  const [glide, setGlide] = useState<Glide | null>(null);
  const mark = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLElement | null>(null);
  const reveal = () => {
    if (hidden.current) hidden.current.style.visibility = "";
    hidden.current = null;
  };
  useEffect(() => reveal, []);

  const leave = () => {
    const target = document.querySelector<HTMLElement>("[data-splash-target]");
    const from = mark.current?.getBoundingClientRect();
    const to = target?.getBoundingClientRect();
    if (reduceMotion || !target || !from || !to || to.width === 0) return setShown(false);
    // The screen's own mark waits hidden while this one travels onto it (no double for a moment).
    hidden.current = target;
    target.style.visibility = "hidden";
    setGlide({
      x: to.left + to.width / 2 - (from.left + from.width / 2),
      y: to.top + to.height / 2 - (from.top + from.height / 2),
      scale: to.width / LOGO,
    });
  };

  useEffect(() => {
    const timer = window.setTimeout(leave, reduceMotion ? HOLD_REDUCED_MS : HOLD_MS);
    return () => window.clearTimeout(timer);
    // Read once: the hold is decided at start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const t = (delay: number, duration: number) => ({ delay: reduceMotion ? 0 : delay, duration: reduceMotion ? 0 : duration, ease: EASE });
  // While gliding, everything but the mark fades out.
  const fadeOut = glide ? { opacity: 0, transition: { duration: GLIDE * 0.7, ease: EASE } } : undefined;
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key="splash"
          data-tauri-drag-region
          onClick={() => {
            if (!glide) return leave();
            reveal();
            setShown(false);
          }}
          initial={{ opacity: 1 }}
          // After a glide the mark already sits on the screen's own: leave at once.
          exit={{ opacity: 0, transition: { duration: glide ? 0 : reduceMotion ? 0.2 : 0.45, ease: EASE } }}
          className="fixed inset-0 z-[250] flex cursor-default select-none flex-col items-center justify-center"
        >
          <motion.div
            aria-hidden
            data-tauri-drag-region
            className="absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_45%,#06264d_0%,#021327_45%,#010a13_100%)]"
            animate={fadeOut}
          />
          <motion.div
            ref={mark}
            data-tauri-drag-region
            className="relative"
            initial={{ opacity: 0, scale: 0.8, rotate: -10 }}
            animate={glide ? { opacity: 1, rotate: 0, ...glide } : { opacity: 1, scale: 1, rotate: 0 }}
            exit={glide ? undefined : { scale: 1.08, transition: { duration: 0.45, ease: EASE } }}
            transition={glide ? { duration: GLIDE, ease: EASE } : t(0.05, 0.9)}
            onAnimationComplete={() => {
              if (!glide) return;
              reveal();
              setShown(false);
            }}
          >
            {/* The core flares once as it settles. */}
            {!reduceMotion && (
              <motion.span
                aria-hidden
                className="absolute inset-[22%] rounded-full bg-[radial-gradient(circle,rgba(220,250,255,0.95),rgba(80,200,255,0.4)_40%,transparent_70%)]"
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: [0, 1, 0], scale: [0.4, 1.4, 1.8] }}
                transition={{ delay: 0.55, duration: 0.7, ease: "easeOut" }}
              />
            )}
            <img src={logo} alt="" draggable={false} width={LOGO} height={LOGO} className="relative block" />
          </motion.div>
          <motion.div
            data-tauri-drag-region
            className="relative mt-[10px] font-display text-[26px] font-bold uppercase text-gold-1"
            initial={{ opacity: 0, letterSpacing: "0.55em" }}
            animate={glide ? fadeOut : { opacity: 1, letterSpacing: "0.3em" }}
            transition={t(0.4, 0.8)}
            // Letter spacing leaves room after the last letter: shift it back to centre.
            style={{ marginRight: "-0.3em" }}
          >
            Hexcore
          </motion.div>
          <motion.span
            aria-hidden
            className="relative mt-[12px] block h-px w-[180px] bg-gradient-to-r from-transparent via-gold-3 to-transparent"
            initial={{ opacity: 0, scaleX: 0 }}
            animate={glide ? fadeOut : { opacity: 1, scaleX: 1 }}
            transition={t(0.6, 0.7)}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
