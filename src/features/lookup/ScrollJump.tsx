// Floating buttons in the page's right margin, beside the scrollbar, where they cover nothing: back to the player looked at before, up to the
// top and down to the end. Each shows only when there is a way to go.
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChevronsDown, ChevronsUp } from "lucide-react";
import { EASE, useReduceMotion } from "@/components/motion";
import { usePageActive } from "@/components/PageActive";
import { SOCIAL_W } from "@/shell/metrics";
import { t } from "@/i18n";

/** How far from either end (px) the page must be before that end's button shows. */
const THRESHOLD = 600;

export function ScrollJumpButtons({ back }: { back?: { name: string; go: () => void } }) {
  const reduceMotion = useReduceMotion();
  const [main, setMain] = useState<HTMLElement | null>(null);
  const [state, setState] = useState({ up: false, down: false });

  // The scroll box this page is in: other pages stay mounted behind it with boxes of their own.
  const mark = useCallback((el: HTMLElement | null) => el && setMain(el.closest("main")), []);
  const active = usePageActive();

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

  const place = <span ref={mark} hidden />;
  if (!main || !active) return place;
  const go = (top: number) => main.scrollTo({ top, behavior: reduceMotion ? "auto" : "smooth" });
  const btn =
    "flex h-[34px] w-[24px] items-center justify-center border border-gold-4/70 bg-hex-panel/95 text-gold-2 shadow-lg shadow-black/50 transition-colors hover:border-gold-2 hover:bg-hex-raised hover:text-gold-1";
  const anim = {
    initial: reduceMotion ? false : { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 6 },
    transition: { duration: 0.18, ease: EASE },
  } as const;

  const buttons = createPortal(
    // Under the chat window (z-30), which opens in the same corner.
    <div className="pointer-events-none fixed bottom-5 z-[25] flex flex-col gap-1.5" style={{ right: SOCIAL_W + 8 }}>
      <AnimatePresence initial={false}>
        {back && (
          <motion.button
            key="back"
            type="button"
            layout={!reduceMotion}
            {...anim}
            onClick={back.go}
            title={t("Back to {name}", { name: back.name })}
            aria-label={t("Back to {name}", { name: back.name })}
            className={`pointer-events-auto ${btn}`}
          >
            <ArrowLeft size={15} />
          </motion.button>
        )}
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
            <ChevronsUp size={15} />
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
            <ChevronsDown size={15} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
  return (
    <>
      {place}
      {buttons}
    </>
  );
}
