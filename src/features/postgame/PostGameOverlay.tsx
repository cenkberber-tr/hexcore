// The client's end-of-game screen: it lies over the page while the client is in its end-of-game
// phase, up to the window's top (the top bar keeps only the player card); the social column stays. Going to another page (a
// profile from a row's menu) puts it away, the Play button brings it back, and × or Play Again
// end the phase in the client, which closes it.
import { lazy, Suspense, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { fromEogBlock, type EogBlock } from "@/lib/postGame";
import type { GameflowPhase, GameflowSession } from "@/lib/types";
import { SOCIAL_W } from "@/shell/metrics";
import { useNav } from "@/stores/navigation";
import { usePostGame, type PostGamePlace } from "@/stores/postGame";

const Screen = lazy(() => import("./PostGameScreen"));

/** Teamfight Tactics ends on a screen of its own, which Hexcore has no content for. */
const isLeague = (b: EogBlock) => b.gameMode !== "TFT" && b.teams?.some((x) => x.players?.length > 0);

function placeOf(session: GameflowSession | undefined, won: boolean): PostGamePlace {
  const assets = session?.map?.assets ?? {};
  const queue = session?.gameData?.queue;
  return {
    mapName: session?.map?.name,
    mapIcon: (won ? assets["icon-victory"] : assets["icon-defeat-v2"] || assets["icon-defeat"]) || undefined,
    queueId: queue?.id,
    queueName: queue?.description,
  };
}

export function PostGameOverlay() {
  const { data: phase } = useLcuQuery<GameflowPhase>("/lol-gameflow/v1/gameflow-phase", { refetchOn: ["/lol-gameflow/v1/gameflow-phase"] });
  const over = phase === "EndOfGame";
  const { data: block } = useLcuQuery<EogBlock>(over ? "/lol-end-of-game/v1/eog-stats-block" : null, { refetchOn: ["/lol-end-of-game/v1/eog-stats-block"], retry: false });
  const { data: session } = useLcuQuery<GameflowSession>(over ? "/lol-gameflow/v1/session" : null, { refetchOn: ["/lol-gameflow/v1/session"], retry: false });
  const sample = usePostGame((s) => (import.meta.env.DEV ? s.sample : null));
  const left = usePostGame((s) => s.leftGameId);

  const live = over && block && isLeague(block) ? fromEogBlock(block) : null;
  const game = sample?.game ?? live;
  const gameId = game?.gameId ?? null;
  const show = !!game && left !== gameId;

  useEffect(() => {
    usePostGame.getState().setOpen(show);
    return () => usePostGame.getState().setOpen(false);
  }, [show]);

  useEffect(() => {
    if (gameId === null) return;
    let page = useNav.getState().page;
    return useNav.subscribe((s) => {
      if (s.page === page) return;
      page = s.page;
      usePostGame.getState().setLeft(s.page === "lobby" ? null : gameId);
    });
  }, [gameId]);

  return (
    <AnimatePresence>
      {show && game && (
        <motion.div
          key={gameId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={{ duration: 0.33, ease: EASE }}
          className="absolute inset-y-0 left-0 z-[29]"
          style={{ right: SOCIAL_W }}
        >
          <Suspense fallback={<div className="h-full w-full bg-[#010a13]" />}>
            <Screen game={game} place={sample?.place ?? placeOf(session, game.result === "victory")} sample={!!sample} />
          </Suspense>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
