// The emblem on the Play button. While the button is pointed at or has the keyboard's focus, the
// emblem sways in 3D with the light running over its metal; pressed, it gives way a little. The
// pictures of the turn are our own render (scripts/logo/emblem.html, `sheet`), in logo-turn.webp:
// a figure of eight at rest in its first picture and in the middle one, where it can stop.
import { useEffect, useRef } from "react";
import { AppLogo } from "@/components/layout/AppLogo";
import { useReduceMotion } from "@/components/motion";
import turn from "@/assets/logo-turn.webp";

const FRAMES = 72;
const COLS = 12;
const ROWS = FRAMES / COLS;
/** One whole turn, in ms. */
const TURN_MS = 3600;
/** How much faster it comes back to rest. */
const HOME = 2.4;

export function PlayEmblem({ size, on, pressed }: { size: number; on: boolean; pressed: boolean }) {
  const still = useReduceMotion();
  const still3d = useRef<HTMLSpanElement>(null);
  const moving = useRef<HTMLSpanElement>(null);
  /** Where in the turn it is, 0 to 1; kept, so pointing at it again goes on from there. */
  const at = useRef(0);
  const turning = on && !still;

  // Ready before the first hover.
  useEffect(() => {
    if (still) return;
    const img = new Image();
    img.src = turn;
    void img.decode().catch(() => undefined);
  }, [still]);

  useEffect(() => {
    const el = moving.current;
    const rest = still3d.current;
    if (!el || !rest || (!turning && at.current === 0)) return;
    let frame = 0;
    let last = 0;
    let speed = 0;
    const stop = !turning ? (at.current <= 0.5 ? 0.5 : 1) : null;
    const draw = (now: number) => {
      const passed = last ? Math.min(now - last, 100) : 0;
      last = now;
      // It sets off gently.
      speed = stop === null ? Math.min(1, speed + passed / 400) : HOME;
      at.current += (passed / TURN_MS) * speed;
      const home = still || (stop !== null && at.current >= stop);
      if (home) at.current = 0;
      at.current %= 1;
      const i = Math.floor(at.current * FRAMES) % FRAMES;
      el.style.backgroundPosition = `${((i % COLS) / (COLS - 1)) * 100}% ${(Math.floor(i / COLS) / (ROWS - 1)) * 100}%`;
      el.style.opacity = home ? "0" : "1";
      rest.style.opacity = home ? "1" : "0";
      if (!home) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [turning, still]);

  return (
    <span className={`relative block transition-transform ease-out ${pressed && !still ? "scale-[0.92] duration-75" : "duration-200"}`} style={{ width: size, height: size }}>
      <span ref={still3d} className="block">
        <AppLogo size={size} />
      </span>
      <span
        ref={moving}
        aria-hidden
        className="absolute inset-0 opacity-0 drop-shadow-[0_0_6px_rgba(58,168,255,0.35)]"
        style={{ backgroundImage: still ? undefined : `url("${turn}")`, backgroundSize: `${COLS * 100}% ${ROWS * 100}%` }}
      />
    </span>
  );
}
