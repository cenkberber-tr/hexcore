// Taking a champion from the bench. The client's own screen locks bench cards for a while (your
// own card isn't chosen yet, or the few seconds after a swap). Here a click asks for the card at
// once; if the client refuses, the card waits its turn and is asked for again until it can be had
// (Hexcore Settings › Champion select › Take bench cards early). A second click, or the card leaving the
// bench, ends the wait. What the client answers goes to the log, so it can be told when it allows
// a swap.
//
// While the team still picks, only your own dealt cards can be had from the bench; what others leave
// opens for everyone once all have picked. The client answers such a request without an error and
// gives nothing: a card counts as taken only when it is yours. So a card clicked while they pick
// isn't asked for then, but the moment the bench opens.
import { useEffect, useRef, useState } from "react";
import { isChoice } from "@/lib/champSelectLogic";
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

/** The client's own pause after a swap (CHAMPION_BENCH_SWAP_COOLDOWN_MS). */
const REST_MS = 3000;
export const benchLocked = (phase: string | undefined, mine: number, resting: boolean) => !isChoice(mine) || resting || phase === "GAME_STARTING";
/** Someone else's card while the team still picks (the client's waitingOnFinalizationPhase). */
export const waitsForTeam = (phase: string | undefined, championId: number, dealt: number[] | null) => phase === "BAN_PICK" && !dealt?.includes(championId);

/** How long a card may take to be yours after the client said yes, and how often it is looked at. */
const COMES_MS = 900;
const LOOK_MS = 60;
/** Whether `have` becomes true in time. */
export async function comes(have: () => boolean, within = COMES_MS): Promise<boolean> {
  for (let left = within; !have(); left -= LOOK_MS) {
    if (left <= 0) return false;
    await new Promise((r) => setTimeout(r, LOOK_MS));
  }
  return true;
}

export function useBenchQueue(session: ChampSelectSession, dealt: number[] | null, swap: (championId: number) => Promise<unknown>) {
  const early = useSettings((s) => s.benchQueue);
  const [queued, setQueued] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const phase = session.timer?.phase;
  const now = useRef({ phase, queued, trying: false, said: "", mine: 0 });
  now.current.phase = phase;
  now.current.queued = queued;
  const there = queued !== null && !!session.benchChampions?.some((b) => b.championId === queued);
  const mine = session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.championId ?? 0;
  now.current.mine = mine;

  // As the client's own cards: closed until you have a champion, for 3 s after a swap, and as the game starts.
  const [resting, setResting] = useState(false);
  const rest = useRef(0);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const locked = benchLocked(phase, mine, resting);
  /** Closed until everyone has picked. */
  const teamPicks = (id: number) => waitsForTeam(phase, id, dealt);

  /** Asks once; true when the card is yours. */
  async function ask(id: number): Promise<string | null> {
    now.current.trying = true;
    const at = now.current.phase ?? "";
    let refused: string | null = null;
    try {
      await swap(id);
      if (await comes(() => now.current.mine === id)) {
        setResting(true);
        window.clearTimeout(rest.current);
        rest.current = window.setTimeout(() => setResting(false), REST_MS);
      } else refused = at === "BAN_PICK" ? t("Not yet: your team is still picking.") : t("Someone else may have taken it.");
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
    if (teamPicks(id)) {
      if (early) setQueued(id);
      return;
    }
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
  const held = waiting !== null && teamPicks(waiting);
  // The bench opening, a new phase, or your own card chosen, starts with a try at once.
  useEffect(() => {
    if (waiting === null || held) return;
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
    timer = window.setTimeout(() => void next(), 0);
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [waiting, held, phase, mine]);

  return { queued: waiting, busy, click, locked, teamPicks, early };
}
