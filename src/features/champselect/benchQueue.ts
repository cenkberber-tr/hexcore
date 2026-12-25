// Taking a champion from the bench. The client's own screen locks bench cards for a while (your
// own card isn't chosen yet, or the few seconds after a swap). Here a click asks for the card at
// once; if the client refuses, the card waits its turn and is asked for again until it can be had
// (Hexcore Settings › Champion select › Take bench cards early). A second click, or the card leaving the
// bench, ends the wait. What the client answers goes to the log, so it can be told when it allows
// a swap.
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/format";
import { logInfo } from "@/lib/log";
import type { ChampSelectSession } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";

/** How long until the next try: often once the cards are dealt, seldom before. Null: too late. */
export function retryDelay(phase: string | undefined): number | null {
  if (phase === "GAME_STARTING") return null;
  return phase === "FINALIZATION" ? 400 : 1500;
}

export function useBenchQueue(session: ChampSelectSession, swap: (championId: number) => Promise<unknown>) {
  const early = useSettings((s) => s.benchQueue);
  const [queued, setQueued] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const phase = session.timer?.phase;
  const now = useRef({ phase, queued, trying: false, said: "" });
  now.current.phase = phase;
  now.current.queued = queued;
  const there = queued !== null && !!session.benchChampions?.some((b) => b.championId === queued);
  const mine = session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.championId ?? 0;

  /** Asks once; true when the card is yours. */
  async function ask(id: number): Promise<string | null> {
    now.current.trying = true;
    const at = now.current.phase ?? "";
    let refused: string | null = null;
    try {
      await swap(id);
    } catch (e) {
      refused = errorMessage(e) || "?";
    } finally {
      now.current.trying = false;
    }
    // The same answer again isn't worth a line.
    const line = `Bench swap in ${at}: ${refused ?? "done"}`;
    if (line !== now.current.said || !refused) logInfo(line);
    now.current.said = line;
    return refused;
  }

  async function click(id: number) {
    if (now.current.queued === id) return setQueued(null);
    if (busy !== null) return;
    setBusy(id);
    const refused = await ask(id);
    setBusy(null);
    if (refused && early && retryDelay(now.current.phase) !== null) setQueued(id);
    else {
      setQueued(null);
      if (refused) notify.error(t("Could not swap bench champion"), refused);
    }
  }

  const waiting = early && there ? queued : null;
  // Someone else took it, or the setting was turned off.
  useEffect(() => {
    if (queued !== null && waiting === null) setQueued(null);
  }, [queued, waiting]);
  const asker = useRef(ask);
  asker.current = ask;
  // A new phase, or your own card chosen, starts with a try.
  useEffect(() => {
    if (waiting === null) return;
    let timer = 0;
    let over = false;
    const next = async () => {
      if (!now.current.trying && !(await asker.current(waiting))) {
        if (!over) setQueued(null);
        return;
      }
      const delay = retryDelay(now.current.phase);
      if (over) return;
      if (delay === null) setQueued(null);
      else timer = window.setTimeout(() => void next(), delay);
    };
    timer = window.setTimeout(() => void next(), 200);
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [waiting, phase, mine]);

  return { queued: waiting, busy, click };
}
