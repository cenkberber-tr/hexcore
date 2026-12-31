// The client's celebration screen (its uikit "vignette"): over the whole window, two dark banners
// part from the middle, the level-up plays between them, its title is in the upper banner and OK in
// the lower one. One at a time; only in the phases the client shows each (lib/celebrations).
//
// Sizes, art and timing are the client's own. No sound from here: the client celebrates underneath
// at the same moment and plays its own.
//
// Motion: the banners part in 0.4 s and close again; with Reduce motion on, still pictures at once.
import { ClientBackground } from "@/components/layout/ClientBackground";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { useDialogEscape, useDialogFocus } from "@/components/Modal";
import { EASE, useReduceMotion } from "@/components/motion";
import { useChampions } from "@/hooks/useGameData";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { bannerHeight, canShow, type Celebration } from "@/lib/celebrations";
import { tierName } from "@/lib/format";
import type { PreEndOfGameSequenceEvent } from "@/lib/honor";
import { notify } from "@/stores/notifications";
import { localeTag, t, useLang } from "@/i18n";
import { ChallengeScene, HonorScene, MasteryScene, RankScene, STATIC } from "./scenes";
import { finish, useCelebrationQueue, useCelebrationSample, useCelebrationSources } from "./useCelebrations";

const INTRO = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-uikit/global/default/videos/vignette-celebration-intro-magic.webm";
const SMOKE = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-uikit/global/default/images/parallax-smoke";
/** The banners are open by now, and what is between them starts. */
const OPEN_MS = 650;

type Shown = Exclude<Celebration, { kind: "note" }>;

export function CelebrationOverlay() {
  useLang();
  useCelebrationSources();
  const { phase } = useGameflow();
  const queue = useCelebrationQueue((s) => s.queue);
  const sample = useCelebrationSample((s) => s.queue[0]);
  const { data: step } = useLcuQuery<PreEndOfGameSequenceEvent>(phase === "PreEndOfGame" ? "/lol-pre-end-of-game/v1/currentSequenceEvent" : null, {
    refetchOn: ["/lol-pre-end-of-game/v1/currentSequenceEvent"],
    retry: false,
    anew: true,
  });
  const current = sample ?? queue.find((c) => canShow(c.kind, phase, step?.name));
  const isSample = !!sample;

  // Notes are a toast (they stay in the bell's list), not a screen.
  useEffect(() => {
    if (current?.kind !== "note") return;
    if (isSample) useCelebrationSample.getState().next();
    else finish(current);
    notify.info(current.title, current.body);
  }, [current, isSample]);

  const screen: Shown | null = current && current.kind !== "note" ? current : null;
  const close = (c: Shown) => {
    // Twice on one screen (Escape while it closes) must not take the next one away.
    if (isSample) {
      if (useCelebrationSample.getState().queue[0]?.key === c.key) useCelebrationSample.getState().next();
    } else finish(c);
  };
  return createPortal(
    <AnimatePresence mode="wait">{screen && <Vignette key={screen.key} c={screen} onClose={() => close(screen)} />}</AnimatePresence>,
    document.body,
  );
}

function Vignette({ c, onClose }: { c: Shown; onClose: () => void }) {
  const reduce = useReduceMotion();
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const champions = useChampions();
  useDialogEscape(id, true, onClose);
  useDialogFocus(true, ref);
  const [open, setOpen] = useState(reduce);
  // Closed before it opened: nothing may join it while it leaves, or its exit never ends and no
  // celebration after it comes up.
  const isPresent = useIsPresent();
  useEffect(() => {
    if (open || !isPresent) return;
    const timer = window.setTimeout(() => setOpen(true), OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [open, isPresent]);

  const title = c.kind === "mastery" ? t("Champion Mastery") : c.kind === "challenge" ? t("Promoted to {rank}", { rank: tierName(c.level) }) : c.title;
  const subtitle = c.kind === "mastery" ? (champions?.get(c.championId)?.name ?? "") : c.kind === "challenge" ? t("Challenges") : c.body;
  const height = bannerHeight(c);
  // The client doesn't put its Turkish titles in capitals here.
  const ownCase = localeTag() === "tr-TR";
  const time = (duration: number, delay = 0) => (reduce ? { duration: 0 } : { duration, delay, ease: EASE });
  const banner = {
    initial: { height: reduce ? height : 360 },
    animate: { height, transition: time(0.4, 0.2) },
    exit: { height: reduce ? height : 360, transition: time(0.35, 0.15) },
  };
  const contents = {
    initial: { opacity: reduce ? 1 : 0 },
    animate: { opacity: 1, transition: time(0.4) },
    exit: { opacity: 0, transition: time(0.15) },
  };

  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: time(0.3) }}
      exit={{ opacity: 0, pointerEvents: "none", transition: time(0.3, 0.45) }}
      className="fixed inset-0 z-[120] select-none overflow-hidden bg-hex-black outline-none"
    >
      {/* Drawn for 1280 x 720, the size the window is scaled to. */}
      {open && (
        <motion.div {...contents} className="absolute inset-0">
          {c.kind === "ranked" ? (
            <Smoke still={reduce} />
          ) : (
            <ClientBackground covering>
              <div className={STAGE}>
                <Backdrop c={c} still={reduce} />
              </div>
            </ClientBackground>
          )}
        </motion.div>
      )}
      <motion.div {...banner} className="absolute inset-x-0 top-0 bg-black/50">
        <Line className="bottom-0" />
      </motion.div>
      <motion.div {...banner} className="absolute inset-x-0 bottom-0 bg-black/50">
        <Line className="top-0" />
      </motion.div>
      {open && (
        <motion.div {...contents} className={STAGE}>
          <div className="pointer-events-none absolute inset-0">
            {c.kind === "mastery" && <MasteryScene c={c} still={reduce} />}
            {c.kind === "challenge" && <ChallengeScene c={c} still={reduce} />}
            {c.kind === "honor" && <HonorScene c={c} still={reduce} />}
            {c.kind === "ranked" && <RankScene c={c} still={reduce} />}
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center justify-end px-[40px] pb-[24px] text-center" style={{ height }}>
            <h2 className={`font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-gold-1 ${ownCase ? "" : "uppercase"}`}>{title}</h2>
            {subtitle && <p className="mt-[10px] text-[14px] leading-[20px] tracking-[0.025em] text-grey-1">{subtitle}</p>}
          </div>
          <div className="absolute inset-x-0 bottom-[25px] flex justify-center">
            <button type="button" className="lol-btn min-w-[125px]" onClick={onClose}>
              {t("OK")}
            </button>
          </div>
        </motion.div>
      )}
      {!reduce && <IntroMagic />}
    </motion.div>
  );
}

const STAGE = "absolute left-[calc(50%-640px)] top-[calc(50%-360px)] h-[720px] w-[1280px]";

const Line = ({ className }: { className: string }) => <span aria-hidden className={`absolute inset-x-0 h-[2px] bg-gradient-to-r from-gold-6 via-gold-4 to-gold-6 ${className}`} />;

/** The sparks while the banners part; they fade after 1.5 s. */
function IntroMagic() {
  return (
    <motion.video
      src={INTRO}
      autoPlay
      muted
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ delay: 1.5, duration: 1.5 }}
      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
    />
  );
}

/** The client's smoke behind a new rank: four clouds drifting to the left, each at its own pace. Always there, as the invite's is. */
function Smoke({ still }: { still: boolean }) {
  return (
    <div className="absolute inset-x-0 top-1/2 h-[512px] -translate-y-1/2 overflow-hidden bg-cover bg-bottom" style={{ backgroundImage: `url(${SMOKE}-background.png)` }}>
      {[44, 58, 37, 50].map((seconds, i) => (
        <span
          key={seconds}
          aria-hidden
          className="absolute inset-0 bg-contain bg-left-bottom bg-no-repeat"
          // Where each starts: a quarter of the way apart. Still, only the two in the middle show.
          style={{ backgroundImage: `url(${SMOKE}${i + 1}.png)`, ...(still ? { opacity: i === 1 || i === 2 ? 1 : 0 } : { animation: `rank-smoke ${seconds}s linear ${-seconds * (0.12 + i * 0.25)}s infinite` }) }}
        />
      ))}
      <span aria-hidden className="absolute inset-0 bg-contain bg-bottom bg-repeat-x" style={{ backgroundImage: `url(${SMOKE}-foreground.png)` }} />
    </div>
  );
}

function Backdrop({ c, still }: { c: Shown; still: boolean }) {
  if (c.kind === "mastery") return still ? null : <video src={`${STATIC}/videos/champion-mastery/cm-celebration-background.webm`} autoPlay muted loop className="h-full w-full object-cover" />;
  return <img src={`${STATIC}/images/${c.kind === "challenge" ? "challenges-shared/vgn_crs_bg" : "honor/celebration/background"}.png`} alt="" draggable={false} className="h-full w-full" />;
}
