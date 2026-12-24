// Automation's timers. The engine runs in the Hexcore app only (App's Engine) and counts wherever
// the timer was started; how it ended goes out as an event, which reaches the UI inside the client too.
import { useEffect, useRef } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { useGameflow } from "@/hooks/useGameflow";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu } from "@/lib/lcu";
import { runTimer, TimerCancelled, timerOver, type TimerEnd } from "@/lib/queueTimer";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { useQueueTimer } from "@/stores/queueTimer";
import { desktopNotify } from "./useFriendAlertWatcher";
import { t } from "@/i18n";

const ENDED = "hexcore://queue-timer";
/** Set for as long as this run of the app lasts (a reload keeps it). */
const ALIVE = "hexcore.queue-timer-alive";

function end(e: TimerEnd) {
  useQueueTimer.getState().stop(e.id);
  void emit(ENDED, e).catch(() => undefined);
  // The player is likely away from the screen, or in another window.
  if (!document.hasFocus()) desktopNotify(e.title, e.detail);
}

export function useQueueTimerEngine() {
  const { phase } = useGameflow();
  const run = useQueueTimer((s) => s.run);

  // A timer doesn't outlive the app: one left by an earlier run must not start a queue unasked.
  useEffect(() => {
    if (!sessionStorage.getItem(ALIVE)) useQueueTimer.getState().stop();
    sessionStorage.setItem(ALIVE, "1");
  }, []);

  // The client closed (or another account signs in): the timer was for that session.
  const state = useConnection((s) => s.status.state);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (state === "connected") wasOpen.current = true;
    if (state !== "disconnected" || !wasOpen.current) return;
    wasOpen.current = false;
    const left = useQueueTimer.getState().run;
    if (left) end({ id: left.id, ok: false, title: t("Timer cancelled"), detail: t("The client was closed.") });
  }, [state]);

  /** The timer being carried out: what it does itself (joining the queue) must not cancel it. */
  const running = useRef<string | null>(null);

  // A game or a queue started meanwhile.
  const id = run?.id;
  useEffect(() => {
    const now = useQueueTimer.getState().run;
    const why = now && running.current !== now.id && timerOver(now, phase, Date.now());
    if (now && why) end({ id: now.id, ok: false, title: t("Timer cancelled"), detail: why });
  }, [id, phase]);

  // By id: the saved state is read again whenever the client's UI changes anything in it.
  useEffect(() => {
    const now = useQueueTimer.getState().run;
    if (!now) return;
    let waiting: { beats: number; go: () => void }[] = [];
    const beat = () => {
      waiting = waiting.filter((w) => --w.beats > 0 || (w.go(), false));
      if (running.current === now.id || Date.now() < now.endsAt) return;
      running.current = now.id;
      const late = timerOver(now, null, Date.now());
      if (late) return end({ id: now.id, ok: false, title: t("Timer cancelled"), detail: late });
      void runTimer(now.plan, {
        get: lcu.get,
        post: lcu.post,
        put: lcu.put,
        wait: (ms) => new Promise((go) => waiting.push({ beats: Math.ceil(ms / 1000), go })),
        on: () => useQueueTimer.getState().run?.id === now.id,
      }).then(
        (done) => end({ id: now.id, ok: true, ...done }),
        (e) => {
          if (!(e instanceof TimerCancelled)) end({ id: now.id, ok: false, title: now.plan.kind === "queue" ? t("Could not start queue") : t("The timer couldn't finish"), detail: errorMessage(e) });
        },
      );
    };
    const worker = new Worker(new URL("./tick.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = beat;
    return () => {
      worker.terminate();
      // Cancelled halfway: the steps left see that and stop.
      waiting.forEach((w) => w.go());
    };
  }, [id]);
}

/** In every UI: takes an ended timer off the screen and says how it ended. */
export function useQueueTimerResults() {
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen<TimerEnd>(ENDED, ({ payload: e }) => {
      useQueueTimer.getState().stop(e.id);
      if (e.ok) notify.success(e.title, e.detail);
      else notify.error(e.title, e.detail);
    });
    return () => void off.then((f) => f());
  }, []);
}
