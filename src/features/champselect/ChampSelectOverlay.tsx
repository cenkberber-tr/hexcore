// Champion select takes the whole window while its page ("champselect", which draws nothing itself) is open and the client
// is in champion select, as the client's own screen does (top bar and social column hidden).
// The dev app can open a sample draft from the Debug window.
import { motion } from "framer-motion";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { create } from "zustand";
import { EASE, ScreenPresence } from "@/components/motion";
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
  const sample = useSampleChampSelect((s) => s.on);
  const live = phase === "ChampSelect";
  const show = page === "champselect" && (live || sample);
  useLayoutEffect(() => {
    useChampSelectShown.setState(show, true);
    return () => useChampSelectShown.setState(false, true);
  }, [show]);
  // Without a draft the page is empty: Create Lobby takes its place once the draft ends. A page
  // opened just before the phase arrives here gets a moment. It takes the history entry's place
  // too, so Back never lands on the empty page.
  const wasShown = useRef(false);
  useEffect(() => {
    const ended = wasShown.current;
    wasShown.current = show;
    if (page !== "champselect" || show) return;
    const timer = window.setTimeout(() => useNav.setState({ page: "lobby", view: {} }), ended ? 0 : 1000);
    return () => window.clearTimeout(timer);
  }, [page, show]);
  return (
    <ScreenPresence shown={show}>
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
          <Suspense fallback={<div className="h-full w-full bg-hex-black" />}>{live ? <Live /> : <Sample />}</Suspense>
        </motion.div>
      )}
    </ScreenPresence>
  );
}
