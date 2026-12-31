// Champion trades where the mode deals cards (ARAM: Mayhem). The client allows none until everyone
// has picked: the swap buttons are grey until then, and one clicked meanwhile is asked for the
// moment trading opens, like the bench cards (benchQueue.ts, the same setting). A second click, or
// a click on another teammate, takes it back.
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/format";
import { logInfo } from "@/lib/log";
import type { ChampSelectSession } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { OPEN_STATES, type SwapState } from "./swaps";

/** The team still picks from its cards, so nobody can trade yet. */
export const tradesClosed = (session: Pick<ChampSelectSession, "allowSubsetChampionPicks" | "timer">) => !!session.allowSubsetChampionPicks && session.timer?.phase === "BAN_PICK";

/** How long after opening the client may take to offer the trade, and the pause after a refusal. */
export const OFFER_MS = 4000;
const AGAIN_MS = 400;

export type TradeStep = "wait" | "send" | "drop";
/** What to do now with the trade waited for. */
export function tradeStep(s: { closed: boolean; phase: string | undefined; swapOpen: boolean; offered: boolean; openFor: number }): TradeStep {
  if (s.phase === "GAME_STARTING") return "drop";
  // One request at a time: somebody else's is answered first.
  if (s.closed || s.swapOpen) return "wait";
  if (s.offered) return "send";
  return s.openFor > OFFER_MS ? "drop" : "wait";
}

export function useTradeQueue(session: ChampSelectSession, swaps: SwapState) {
  const early = useSettings((s) => s.benchQueue);
  const closed = tradesClosed(session);
  const phase = session.timer?.phase;
  const [queued, setQueued] = useState<number | null>(null);
  const game = session.gameId;
  useEffect(() => setQueued(null), [game]);
  const now = useRef({ swaps, closed, phase });
  now.current = { swaps, closed, phase };
  const waiting = early ? queued : null;
  useEffect(() => {
    if (!early) setQueued(null);
  }, [early]);

  useEffect(() => {
    if (waiting === null || closed) return;
    let over = false;
    let timer = 0;
    let refused = "";
    const opened = performance.now();
    const end = (error?: string) => {
      if (over) return;
      logInfo(`swaps: waited trade ${error ? `not sent: ${error}` : "sent"}, ${Math.round(performance.now() - opened)} ms after opening`);
      if (error) notify.error(t("Could not request the swap"), error);
      setQueued(null);
    };
    const look = async () => {
      const { swaps, closed, phase } = now.current;
      const offer = swaps.available.get(waiting)?.find((o) => o.type === "CHAMPION");
      const step = tradeStep({ closed, phase, swapOpen: !!swaps.ongoing && OPEN_STATES.has(swaps.ongoing.swap.state), offered: !!offer, openFor: performance.now() - opened });
      if (step === "drop") return end(refused || t("The client doesn't offer this swap. One of you may not own the other's champion."));
      let pause = 50;
      if (step === "send") {
        try {
          await swaps.calls.request("CHAMPION", offer!.id);
          return end();
        } catch (e) {
          refused = errorMessage(e);
          if (performance.now() - opened > OFFER_MS) return end(refused);
          pause = AGAIN_MS;
        }
      }
      if (!over) timer = window.setTimeout(() => void look(), pause);
    };
    void look();
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [waiting, closed]);

  return { closed, early, queued: waiting, toggle: (cellId: number) => setQueued((q) => (q === cellId ? null : cellId)) };
}
