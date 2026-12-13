// The open LoL home page's picture, behind the menu and the page like the
// client's: it cross-fades when the page changes and otherwise stands still.
// A page with a video (a skin's music video) plays it muted and looped over its
// still, as the client does; with Reduce motion only the still shows.
import { AnimatePresence, motion } from "framer-motion";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { useHomeBackdrop } from "@/stores/homeBackdrop";

export function HomeBackdrop() {
  const url = useHomeBackdrop((s) => s.url);
  const video = useHomeBackdrop((s) => s.video);
  const reduceMotion = useReduceMotion();
  const fade = useTransition(DURATION.morph);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <AnimatePresence initial={false}>
        {url && (
          <motion.div key={url} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
            <img src={url} alt="" draggable={false} className="h-full w-full object-cover object-[center_25%]" />
            {video && !reduceMotion && (
              <video key={video} src={video} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover object-[center_25%]" />
            )}
            {/* Darker on the left, where the menu and the text sit, and at the bottom. */}
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(1,10,19,0.85)_0%,rgba(1,10,19,0.35)_40%,rgba(1,10,19,0)_70%),linear-gradient(0deg,rgba(1,10,19,0.75)_0%,rgba(1,10,19,0)_35%)]" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
