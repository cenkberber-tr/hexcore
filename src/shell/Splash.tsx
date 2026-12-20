// The opening inside Hexcore's own window, once per start (inside the client: ClientTransition.tsx): the hextech core lights up, the gold parts of
// the emblem fly in through its lightning and lock together, and the name draws in under it.
// It is real 3D, drawn by a worker (src/shell/splash/) that is loaded for it and ended after.
// Then, when the sign-in screen is under it (the client is closed), the emblem turns flat and
// glides to its place there while the rest fades, and hands over without a seam (the same
// drawing at the same spot); otherwise the whole layer fades away over the app.
// With Reduce motion, or where the graphics card can't do it, the flat mark shows instead.
// Clicks do nothing until it is over. Above everything (z-[250]): nothing else is open at start.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import logo from "@/assets/logo-glow.webp";
import { CENTRE_Y, CORNER, CORNER_PX, END, LOCK } from "./splash/timing";
import { playCore, type CorePlayer } from "./splash/player";
import { useOpening } from "./splash/opening";

/** How long the flat opening holds before it leaves, in ms. */
const HOLD_MS = 1700;
const HOLD_REDUCED_MS = 600;
const LOGO = 176;
/** The flat mark at the 3D emblem's size (the drawing is 512 units wide). */
const LOGO_3D = (CORNER_PX / CORNER) * 512;
const GLIDE = 0.65;
/** How long the 3D emblem takes to turn flat before the drawn mark replaces it, in ms. */
const SETTLE_MS = 320;

/** Where the logo goes: its move and scale onto the sign-in screen's mark, if one is shown. */
type Glide = { x: number; y: number; scale: number };

export function Splash() {
  const reduceMotion = useReduceMotion();
  const [shown, setShown] = useState(true);
  const [glide, setGlide] = useState<Glide | null>(null);
  /** What plays: nothing yet (the 3D scene is loading), the 3D scene, or the flat mark. */
  const [stage, setStage] = useState<"wait" | "3d" | "flat">(reduceMotion ? "flat" : "wait");
  const [settled, setSettled] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<CorePlayer | null>(null);
  const size = stage === "3d" ? LOGO_3D : LOGO;
  const mark = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLElement | null>(null);
  const reveal = () => {
    if (hidden.current) hidden.current.style.visibility = "";
    hidden.current = null;
  };
  useEffect(() => reveal, []);
  // On its way out: what is under it may make itself heard.
  useEffect(() => {
    if (!shown || glide) useOpening.setState({ over: true });
  }, [shown, glide]);

  useEffect(() => {
    if (reduceMotion || !box.current) return;
    const mine = playCore(
      box.current,
      "window",
      () => setStage("3d"),
      () => setStage("flat"),
    );
    player.current = mine;
    return mine.stop;
    // Read once: what plays is decided at start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const leave = () => {
    const target = document.querySelector<HTMLElement>("[data-splash-target]");
    const from = mark.current?.getBoundingClientRect();
    const to = target?.getBoundingClientRect();
    if (reduceMotion || !target || !from || !to || to.width === 0) return setShown(false);
    if (stage === "3d" && !settled) {
      player.current?.send({ type: "settle", ms: SETTLE_MS });
      return setSettled(true);
    }
    // The screen's own mark waits hidden while this one travels onto it (no double for a moment).
    hidden.current = target;
    target.style.visibility = "hidden";
    setGlide({
      x: to.left + to.width / 2 - (from.left + from.width / 2),
      y: to.top + to.height / 2 - (from.top + from.height / 2),
      scale: to.width / size,
    });
  };

  useEffect(() => {
    if (stage === "wait") return;
    const hold = stage === "3d" ? END * 1000 : reduceMotion ? HOLD_REDUCED_MS : HOLD_MS;
    // Once flat, the emblem goes on its way as soon as the drawn mark has replaced it.
    const timer = window.setTimeout(leave, settled ? SETTLE_MS + 200 : hold);
    return () => window.clearTimeout(timer);
    // `leave` reads the stage these belong to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, settled]);

  const t = (delay: number, duration: number) => ({ delay: reduceMotion ? 0 : delay, duration: reduceMotion ? 0 : duration, ease: EASE });
  // While gliding, everything but the mark fades out.
  const fadeOut = glide ? { opacity: 0, transition: { duration: GLIDE * 0.7, ease: EASE } } : undefined;
  return (
    <AnimatePresence onExitComplete={() => player.current?.stop()}>
      {shown && (
        <motion.div
          key="splash"
          data-tauri-drag-region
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
            aria-hidden
            className="pointer-events-none absolute inset-0"
            exit={settled ? undefined : { scale: 1.08, transition: { duration: 0.45, ease: EASE } }}
          >
            {/* The scene's canvas goes in here. It fades once the drawn mark covers it. */}
            <div ref={box} className="absolute inset-0" style={{ opacity: settled ? 0 : 1, transition: `opacity 140ms linear ${SETTLE_MS + 40}ms` }} />
          </motion.div>
          {stage !== "wait" && (
            <motion.div
              key={stage}
              ref={mark}
              data-tauri-drag-region
              className={stage === "3d" ? "pointer-events-none absolute left-1/2" : "relative"}
              style={stage === "3d" ? { top: `${CENTRE_Y * 100}%`, marginLeft: -size / 2, marginTop: -size / 2 } : undefined}
              initial={stage === "3d" ? false : { opacity: 0, scale: 0.8, rotate: -10 }}
              animate={glide ? { opacity: 1, rotate: 0, ...glide } : { opacity: 1, scale: 1, rotate: 0 }}
              exit={glide || stage === "3d" ? undefined : { scale: 1.08, transition: { duration: 0.45, ease: EASE } }}
              transition={glide ? { duration: GLIDE, ease: EASE } : t(0.05, 0.9)}
              onAnimationComplete={() => {
                if (!glide) return;
                reveal();
                setShown(false);
              }}
            >
              {/* The core flares once as it settles. */}
              {!reduceMotion && stage === "flat" && (
                <motion.span
                  aria-hidden
                  className="absolute inset-[22%] rounded-full bg-[radial-gradient(circle,rgba(220,250,255,0.95),rgba(80,200,255,0.4)_40%,transparent_70%)]"
                  initial={{ opacity: 0, scale: 0.4 }}
                  animate={{ opacity: [0, 1, 0], scale: [0.4, 1.4, 1.8] }}
                  transition={{ delay: 0.55, duration: 0.7, ease: "easeOut" }}
                />
              )}
              <img
                src={logo}
                alt=""
                draggable={false}
                width={size}
                height={size}
                className="relative block max-w-none"
                style={stage === "3d" ? { opacity: settled ? 1 : 0, transition: `opacity 120ms linear ${SETTLE_MS - 60}ms` } : undefined}
              />
            </motion.div>
          )}
          {stage !== "wait" && (
            <div
              data-tauri-drag-region
              className={stage === "3d" ? "absolute inset-x-0 flex flex-col items-center" : "relative flex flex-col items-center"}
              style={stage === "3d" ? { top: `calc(${CENTRE_Y * 100}% + 252px)` } : undefined}
            >
              <motion.div
                data-tauri-drag-region
                className="relative mt-[10px] font-display text-[26px] font-bold uppercase text-gold-1"
                initial={{ opacity: 0, letterSpacing: "0.55em" }}
                animate={glide ? fadeOut : { opacity: 1, letterSpacing: "0.3em" }}
                transition={t(stage === "3d" ? LOCK + 0.08 : 0.4, 0.8)}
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
                transition={t(stage === "3d" ? LOCK + 0.25 : 0.6, 0.7)}
              />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
