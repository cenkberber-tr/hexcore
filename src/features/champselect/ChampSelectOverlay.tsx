// Champion select takes the whole window while the Champion Select page is open and the client
// is in champion select, as the client's own screen does (top bar and social column hidden).
// The dev app can open a sample draft from the Champion Select page.
import { AnimatePresence, motion } from "framer-motion";
import { lazy, Suspense, useLayoutEffect } from "react";
import { create } from "zustand";
import { EASE } from "@/components/motion";
import { useGameflow } from "@/hooks/useGameflow";
import { useNav } from "@/stores/navigation";
import { useSampleChampSelect } from "./model";

/** Also called from the lobby, so the screen's code is there when champion select starts. */
export const loadChampSelectScreen = () => import("./ChampSelectScreen");
const Live = lazy(() => loadChampSelectScreen().then((m) => ({ default: m.LiveChampSelectScreen })));
const Sample = lazy(() => import("./ChampSelectScreen").then((m) => ({ default: m.SampleChampSelectScreen })));

/** Whether champion select covers the window: the shell's chat window steps back for its own. */
export const useChampSelectShown = create<boolean>(() => false);

export function ChampSelectOverlay() {
  const page = useNav((s) => s.page);
  const { phase } = useGameflow();
  const sample = useSampleChampSelect((s) => s.on) && import.meta.env.DEV;
  const live = phase === "ChampSelect";
  const show = page === "champselect" && (live || sample);
  useLayoutEffect(() => {
    useChampSelectShown.setState(show, true);
    return () => useChampSelectShown.setState(false, true);
  }, [show]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key={live ? "live" : "sample"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          // Leaving lets clicks through at once: when champion select ends as the game opens,
          // the window is in the background and the fade can stall, which left this invisible
          // layer over the app taking every click.
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={{ duration: 0.35, ease: EASE }}
          className="absolute inset-0 z-[60]"
        >
          <Suspense fallback={<div className="h-full w-full bg-[#010a13]" />}>{live ? <Live /> : <Sample />}</Suspense>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
