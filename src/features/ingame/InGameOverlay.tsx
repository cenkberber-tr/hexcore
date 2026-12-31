// In-game / Reconnect / Waiting-for-Stats overlay: lies over the page column left of
// SocialPanel (TopNav keeps only the player card). Yields to HonorOverlay during PreEndOfGame.
import { lazy, Suspense, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { EASE, ScreenPresence } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import type { PreEndOfGameSequenceEvent } from "@/lib/honor";
import { inGameModeOf, type InGameMode } from "@/lib/inGame";
import { isTauri, subscribe } from "@/lib/lcu";
import type { GameflowPhase, GameflowSession } from "@/lib/types";
import { followMine, forgetMine } from "@/stores/liveGames";
import { useSettings } from "@/stores/settings";
import { SOCIAL_W } from "@/shell/metrics";
import { useHonor } from "@/stores/honor";
import { useInGame } from "@/stores/inGame";

const Screen = lazy(() => import("./InGameScreen"));

const IN_GAME_SUBS = [
  "/lol-gameflow/v1/spectate",
  "/lol-gameflow/v1/early-exit-enabled",
  "/lol-gameflow/v1/early-exit-quit-enabled",
  "/lol-pre-end-of-game/v1/currentSequenceEvent",
];

const URGENT_MODES = new Set<InGameMode>(["reconnect", "failed-to-launch", "waiting-stats"]);

export function InGameOverlay() {
  useEffect(() => {
    if (isTauri()) void subscribe(IN_GAME_SUBS).catch(() => undefined);
  }, []);

  const { data: phase } = useLcuQuery<GameflowPhase>("/lol-gameflow/v1/gameflow-phase", {
    refetchOn: ["/lol-gameflow/v1/gameflow-phase"],
  });
  const honorShowing = useHonor((s) => s.showing);
  const preEog = phase === "PreEndOfGame";

  const { data: seq } = useLcuQuery<PreEndOfGameSequenceEvent>(
    preEog ? "/lol-pre-end-of-game/v1/currentSequenceEvent" : null,
    { refetchOn: ["/lol-pre-end-of-game/v1/currentSequenceEvent"], retry: false, anew: true },
  );

  const liveMode = inGameModeOf(phase, { honorShowing, sequenceName: seq?.name });
  // Asked again when it fails: there is a game, only the client is busy starting it, and no event may follow.
  const { data: session } = useLcuQuery<GameflowSession>(liveMode ? "/lol-gameflow/v1/session" : null, {
    refetchOn: ["/lol-gameflow/v1/session"],
    anew: true,
  });

  // Who plays, for the live game panel: asked once, as soon as the client says who is in the game.
  const withPanel = useSettings((s) => s.liveGame);
  const playing = liveMode === "loading" || liveMode === "in-progress" || liveMode === "reconnect";
  useEffect(() => {
    if (playing && withPanel) void followMine(session);
    else if (!playing) forgetMine(session);
  }, [playing, withPanel, session]);

  // Restore the overlay automatically when leaving in-game or entering an urgent phase.
  const prevMode = useRef<InGameMode | null>(null);
  useEffect(() => {
    const before = prevMode.current;
    prevMode.current = liveMode;
    if (liveMode === null && before !== null) {
      useInGame.getState().setDismissed(false);
    } else if (liveMode && liveMode !== before && URGENT_MODES.has(liveMode)) {
      useInGame.getState().setDismissed(false);
    }
  }, [liveMode]);

  const sample = useInGame((s) => s.sample);
  const dismissed = useInGame((s) => s.dismissed);

  const activeMode = sample?.mode ?? liveMode;
  const show = !!activeMode && (sample ? true : !dismissed);

  useEffect(() => {
    useInGame.getState().setOpen(show);
    return () => useInGame.getState().setOpen(false);
  }, [show]);

  return (
    <ScreenPresence shown={show && !!activeMode}>
      {show && activeMode && (
        <motion.div
          key={sample ? "sample" : "live"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={{ duration: 0.3, ease: EASE }}
          className="absolute inset-y-0 left-0 z-[29]"
          style={{ right: SOCIAL_W }}
        >
          <Suspense fallback={<div className="h-full w-full bg-hex-black" />}>
            <Screen
              mode={activeMode}
              session={session}
              sequenceName={seq?.name}
              sample={!!sample}
              sampleMeta={sample ?? undefined}
              onSampleMode={(m) =>
                useInGame.getState().setSample({ ...(sample ?? {}), mode: m })
              }
            />
          </Suspense>
        </motion.div>
      )}
    </ScreenPresence>
  );
}
