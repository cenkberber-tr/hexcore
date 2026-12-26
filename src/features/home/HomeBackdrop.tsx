// The open LoL home page's picture, behind the menu and the page like the
// client's: it cross-fades when the page changes and otherwise stands still.
// A page with a video (a skin's music video) plays it muted and looped over its
// still, as the client does; with Reduce motion only the still shows.
import { AnimatePresence, motion } from "framer-motion";
import { useClientBackgrounds } from "@/components/layout/ClientBackground";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { TOP_H } from "@/shell/metrics";
import { useHomeBackdrop } from "@/stores/homeBackdrop";

const SKIN_MASK = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-navigation/global/default/activity-center/ac-skin-template/skin-template-splash-mask.png";

export function HomeBackdrop() {
  const video = useHomeBackdrop((s) => s.video);
  const kind = useHomeBackdrop((s) => s.kind);
  const picture = useHomeBackdrop((s) => s.url);
  // Hexcore's background stands here too unless the client's own are wanted. A skin's splash opened
  // with the page's eye button was asked for, so it still shows.
  const wanted = useClientBackgrounds();
  const url = wanted || kind === "preview" ? picture : null;
  const reduceMotion = useReduceMotion();
  const fade = useTransition(DURATION.morph);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <AnimatePresence initial={false}>
        {url && kind === "skin" && (
          <motion.div key="skin" className="absolute inset-0 bg-[#0e1421]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
            {/* The client's places: the art under the top bar, then a shroud over the page and one over the bar. */}
            <div className="absolute right-0 h-[472px] w-[840px]" style={{ top: TOP_H }}>
              <AnimatePresence initial={false}>
                <motion.img
                  key={url}
                  src={url}
                  alt=""
                  draggable={false}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={fade}
                  className="absolute inset-0 h-full w-full object-cover [mask-position:center] [mask-repeat:no-repeat]"
                  style={{ maskImage: `url(${SKIN_MASK})`, WebkitMaskImage: `url(${SKIN_MASK})` }}
                />
              </AnimatePresence>
            </div>
            <div className="absolute inset-x-0 h-full opacity-80 [background:radial-gradient(circle,transparent_23%,rgb(var(--hex-black))_100%)]" style={{ top: TOP_H }} />
            <div className="absolute inset-x-0 top-0 opacity-80 [background:radial-gradient(circle,transparent_23%,rgb(var(--hex-black))_100%)]" style={{ height: TOP_H }} />
          </motion.div>
        )}
        {url && kind !== "skin" && (
          <motion.div key={`${kind}:${url}`} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
            <img src={url} alt="" draggable={false} className="h-full w-full object-cover object-[center_25%]" />
            {video && !reduceMotion && (
              <video key={video} src={video} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover object-[center_25%]" />
            )}
            {/* The client's own shading: darker on the left, where the menu and the text sit, along the
                top and bottom, and in the right corners. */}
            <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(0,0,0,0.8),transparent_22.78%),linear-gradient(126deg,transparent_62.34%,rgba(0,0,0,0.6)_79.65%),linear-gradient(180deg,rgba(0,0,0,0.5),transparent_14.58%),linear-gradient(90deg,rgba(0,0,0,0.7),transparent_58.74%),radial-gradient(57.21%_36.54%_at_106.68%_10.07%,rgba(0,0,0,0.7)_0,transparent_100%)]" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
