import type { GameflowPhase, GameflowSession } from "@/lib/types";
import { useLcuQuery } from "./useLcuQuery";

/**
 * Current game phase and queue. The phase comes from /gameflow-phase, which
 * always answers ("None" when idle); /session is 404 while idle, so it only
 * supplies the queue when there is one.
 */
export function useGameflow() {
  const { data: phase } = useLcuQuery<GameflowPhase>("/lol-gameflow/v1/gameflow-phase", {
    refetchOn: ["/lol-gameflow/v1/gameflow-phase"],
  });
  const { data: session } = useLcuQuery<GameflowSession>("/lol-gameflow/v1/session", {
    retry: false,
    refetchOn: ["/lol-gameflow/v1/session", "/lol-gameflow/v1/gameflow-phase"],
  });
  const queue = phase && phase !== "None" ? session?.gameData?.queue : undefined;
  return { phase, queue };
}
