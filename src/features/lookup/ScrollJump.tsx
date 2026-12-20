// Two floating buttons at the page's bottom right, left of the social column: back to the top and down to the end. A long
// match history makes the profile page tall, so each shows only when there is a way to go.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronsDown, ChevronsUp } from "lucide-react";
import { EASE, useReduceMotion } from "@/components/motion";
import { SOCIAL_W } from "@/shell/metrics";
import { t } from "@/i18n";

/** How far from either end (px) the page must be before that end's button shows. */
const THRESHOLD = 600;

export function ScrollJumpButtons() {
  const reduceMotion = useReduceMotion();
  const [main, setMain] = useState<HTMLElement | null>(null);
  const [state, setState] = useState({ up: false, down: false });

  useEffect(() => setMain(document.querySelector("main")), []);

  useEffect(() => {
    if (!main) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const up = main.scrollTop > THRESHOLD;
        const down = main.scrollHeight - main.scrollTop - main.clientHeight > THRESHOLD;
        setState((s) => (s.up === up && s.down === down ? s : { up, down }));
      });
    };
    measure();
    main.addEventListener("scroll", measure, { passive: true });
    // The page grows while matches load, so its height is watched too.
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    if (main.firstElementChild) ro.observe(main.firstElementChild);
    return () => {
      cancelAnimationFrame(frame);
      main.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [main]);

  if (!main) return null;
  const go = (top: number) => main.scrollTo({ top, behavior: reduceMotion ? "auto" : "smooth" });
  const btn =
    "flex h-9 w-9 items-center justify-center border border-gold-4/70 bg-hex-panel/95 text-gold-2 shadow-lg shadow-black/50 backdrop-blur-sm transition-colors hover:border-gold-2 hover:bg-hex-raised hover:text-gold-1";
  const anim = {
    initial: reduceMotion ? false : { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 6 },
    transition: { duration: 0.18, ease: EASE },
  } as const;

  return createPortal(
    <div className="pointer-events-none fixed bottom-5 z-[90] flex flex-col gap-1.5" style={{ right: SOCIAL_W + 20 }}>
      <AnimatePresence initial={false}>
        {state.up && (
          <motion.button
            key="up"
            type="button"
            layout={!reduceMotion}
            {...anim}
            onClick={() => go(0)}
            title={t("Back to top")}
            aria-label={t("Back to top")}
            className={`pointer-events-auto ${btn}`}
          >
            <ChevronsUp size={17} />
          </motion.button>
        )}
        {state.down && (
          <motion.button
            key="down"
            type="button"
            layout={!reduceMotion}
            {...anim}
            onClick={() => go(main.scrollHeight)}
            title={t("Go to the bottom")}
            aria-label={t("Go to the bottom")}
            className={`pointer-events-auto ${btn}`}
          >
            <ChevronsDown size={17} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
