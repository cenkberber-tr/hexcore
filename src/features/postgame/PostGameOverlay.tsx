// The client's end-of-game screen: it lies over the page while the client is in its end-of-game
// phase, up to the window's top (the top bar keeps only the player card); the social column stays. Going to another page (a
// profile from a row's menu) puts it away, the Play button brings it back, and × or Play Again
// end the phase in the client, which closes it.
import { lazy, Suspense, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { EASE, ScreenPresence } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isTauri, subscribe } from "@/lib/lcu";
import { lpChange, type LpNotification } from "@/lib/lpChange";
import { useGameData } from "@/lib/gameData";
import { fromEogBlock, type EogBlock } from "@/lib/postGame";
import { mapNameOf, type MapNames } from "@/lib/progression";
import type { GameflowPhase, GameflowSession } from "@/lib/types";
import { SOCIAL_W } from "@/shell/metrics";
import { useNav } from "@/stores/navigation";
import { usePostGame, type PostGamePlace } from "@/stores/postGame";

const BLOCK = "/lol-end-of-game/v1/eog-stats-block";
const LP_CHANGE = "/lol-ranked/v1/current-lp-change-notification";
const Screen = lazy(() => import("./PostGameScreen"));

/** Teamfight Tactics ends on a screen of its own, which Hexcore has no content for. */
const isLeague = (b: EogBlock) => b.gameMode !== "TFT" && b.teams?.some((x) => x.players?.length > 0);

function placeOf(session: GameflowSession | undefined, won: boolean): PostGamePlace {
  const assets = session?.map?.assets ?? {};
  const queue = session?.gameData?.queue;
  return {
    mapId: session?.map?.id,
    mapName: session?.map?.name,
    mapArt: assets["gameflow-background-dark"] || assets["gameflow-background"] || undefined,
    mapIcon: (won ? assets["icon-victory"] : assets["icon-defeat-v2"] || assets["icon-defeat"]) || undefined,
    queueId: queue?.id,
    queueName: queue?.description,
  };
}

/** From the end of the game on: the block can come before the screen's own phase, or well after it began. */
const ENDING = new Set<GameflowPhase>(["WaitingForStats", "PreEndOfGame", "EndOfGame"]);

/**
 * The game's stats, asked for until the client has them (it answers 404 before). Mounted anew for
 * every game, so the last one's are never taken for this one's.
 */
function BlockFeed({ tell }: { tell: (b: EogBlock | undefined) => void }) {
  const { data } = useLcuQuery<EogBlock>(BLOCK, { refetchOn: [BLOCK] });
  useEffect(() => tell(data), [data, tell]);
  return null;
}

export function PostGameOverlay() {
  const { data: phase } = useLcuQuery<GameflowPhase>("/lol-gameflow/v1/gameflow-phase", { refetchOn: ["/lol-gameflow/v1/gameflow-phase"] });
  const over = phase === "EndOfGame";
  const [block, setBlock] = useState<EogBlock | undefined>(undefined);
  const { data: session } = useLcuQuery<GameflowSession>(over ? "/lol-gameflow/v1/session" : null, { refetchOn: ["/lol-gameflow/v1/session"], retry: false, anew: true });
  const { data: lp } = useLcuQuery<LpNotification>(over ? LP_CHANGE : null, { refetchOn: [LP_CHANGE], retry: false, anew: true });
  const sample = usePostGame((s) => s.sample);
  const left = usePostGame((s) => s.leftGameId);

  const live = over && block && isLeague(block) ? fromEogBlock(block) : null;
  const game = sample?.game ?? live;
  const gameId = game?.gameId ?? null;
  const show = !!game && left !== gameId;
  const { data: maps } = useGameData<MapNames[]>(show ? "game-mode-mutators.json" : null);
  const place = sample?.place ?? placeOf(session, game?.result === "victory");
  const mapName = mapNameOf(maps, place.mapId, sample ? undefined : block?.gameMutators) ?? place.mapName;

  // Listened to from the start: news from before the screen opens counts too.
  useEffect(() => {
    if (isTauri()) void subscribe([BLOCK, LP_CHANGE]).catch(() => undefined);
  }, []);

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
    <>
    {!!phase && ENDING.has(phase) && <BlockFeed tell={setBlock} />}
    <ScreenPresence shown={show}>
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
          <Suspense fallback={<div className="h-full w-full bg-hex-black" />}>
            <Screen game={game} place={{ ...place, mapName }} xp={sample ? sample.progress?.xp : block} progress={sample?.progress} lp={lpChange(sample ? sample.lp : lp, { gameId: game.gameId, won: game.result === "victory", lossPrevented: game.lossPrevented })} sample={!!sample} />
          </Suspense>
        </motion.div>
      )}
    </ScreenPresence>
    </>
  );
}
