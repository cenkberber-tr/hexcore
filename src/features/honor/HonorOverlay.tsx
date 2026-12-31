// Honor voting ceremony overlay: shown over the full window during PreEndOfGame when the
// sequence is "honor-vote" (or unset) and the client's ballot has candidates.
import { lazy, Suspense, useEffect } from "react";
import { motion } from "framer-motion";
import { EASE, ScreenPresence } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import {
  normalizeBallot,
  type HonorConfig,
  type PreEndOfGameSequenceEvent,
  type RawHonorBallot,
} from "@/lib/honor";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import type { GameflowPhase, GameflowSession } from "@/lib/types";
import { useHonor } from "@/stores/honor";

const Screen = lazy(() => import("./HonorScreen"));

const HONOR_SUBS = ["/lol-honor-v2/v1/ballot", "/lol-pre-end-of-game/v1/currentSequenceEvent"];

export function HonorOverlay() {
  useEffect(() => {
    if (isTauri()) void subscribe(HONOR_SUBS).catch(() => undefined);
  }, []);

  const { data: phase } = useLcuQuery<GameflowPhase>("/lol-gameflow/v1/gameflow-phase", {
    refetchOn: ["/lol-gameflow/v1/gameflow-phase"],
  });
  const preEog = phase === "PreEndOfGame";

  const { data: session } = useLcuQuery<GameflowSession>(preEog ? "/lol-gameflow/v1/session" : null, {
    refetchOn: ["/lol-gameflow/v1/session"],
    retry: false,
    anew: true,
  });
  const isTft = session?.gameData?.queue?.gameMode === "TFT" || session?.map?.gameMode === "TFT";

  const { data: seq } = useLcuQuery<PreEndOfGameSequenceEvent>(
    preEog && !isTft ? "/lol-pre-end-of-game/v1/currentSequenceEvent" : null,
    { refetchOn: ["/lol-pre-end-of-game/v1/currentSequenceEvent"], retry: false, anew: true },
  );
  const { data: rawBallot, refetch: refetchBallot } = useLcuQuery<RawHonorBallot>(
    preEog && !isTft ? "/lol-honor-v2/v1/ballot" : null,
    { refetchOn: HONOR_SUBS, retry: false, anew: true },
  );
  const { data: config } = useLcuQuery<HonorConfig>(preEog && !isTft ? "/lol-honor-v2/v1/config" : null, {
    retry: false,
  });

  const sample = useHonor((s) => s.sample);
  const ballotReady = normalizeBallot(rawBallot);
  const isHonorStep = !seq?.name || seq.name === "honor-vote";
  const liveBallot = preEog && !isTft && isHonorStep && config?.Enabled !== false ? ballotReady : null;

  // The client's honor ballot can take a moment to populate after PreEndOfGame begins:
  // nudge /ballot/refresh a few times while waiting, matching rcp-fe-lol-postgame.
  useEffect(() => {
    if (!preEog || isTft || !isHonorStep || ballotReady) return;
    const delays = [1500, 3500, 5500];
    const timers = delays.map((ms) =>
      window.setTimeout(() => {
        void lcu.post("/lol-honor-v2/v1/ballot/refresh").then(() => refetchBallot(), () => undefined);
      }, ms),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [preEog, isTft, isHonorStep, ballotReady, refetchBallot]);

  const active = sample ?? liveBallot;

  useEffect(() => {
    useHonor.getState().setShowing(!!active);
    return () => useHonor.getState().setShowing(false);
  }, [active]);

  return (
    <ScreenPresence shown={!!active}>
      {active && (
        <motion.div
          key={sample ? `sample-${active.gameId}` : `live-${active.gameId}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          // Never block clicks after PreEndOfGame ends if the fade stalls in the background.
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={{ duration: 0.3, ease: EASE }}
          className="absolute inset-0 z-[60]"
        >
          <Suspense fallback={<div className="h-full w-full bg-hex-black" />}>
            <Screen ballot={active} secondsToVote={config?.SecondsToVote} sample={!!sample} />
          </Suspense>
        </motion.div>
      )}
    </ScreenPresence>
  );
}
