import { useEffect, useRef } from "react";
import { getStatus, isTauri, lcu, onEvent, onStatus, setAutoDetect, type ConnectionStatus } from "@/lib/lcu";
import { formatPhase } from "@/lib/format";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { backendMessage } from "@/components/league";

/** The Rust side's own message while the client starts (translated by backendMessage). */
const STARTING = "Client is starting…";

/** Wires Rust-side LCU status and events into the frontend stores. Mount once. */
export function useLcuBridge() {
  const setStatus = useConnection((s) => s.setStatus);
  const dispatch = useConnection((s) => s.dispatch);
  const prev = useRef<ConnectionStatus["state"] | null>(null);
  const autoDetect = useSettings((s) => s.autoDetect);

  // Keep the Rust connection manager in sync with the setting (also on startup).
  useEffect(() => {
    if (isTauri()) void setAutoDetect(autoDetect).catch(() => undefined);
  }, [autoDetect]);

  useEffect(() => {
    if (!isTauri()) {
      setStatus({ state: "disconnected", port: null, pid: null, websocket: false, message: "Running outside Tauri (browser preview)" });
      return;
    }

    // The client's API answers before the client has signed in and loaded: for a while its
    // plugins return 401/404/503 (summoner, chat, collections). Every page asking at that moment
    // gets errors and, past its few retries, stays empty. So "connected" is held back (shown as
    // the client starting) until the signed-in summoner answers, and chat too or a few seconds.
    let ready = false;
    let probe = 0;
    let latest: ConnectionStatus | null = null;
    const waitingFor = new Set<number>();
    const publish = (s: ConnectionStatus) => {
      const before = prev.current;
      prev.current = s.state;
      setStatus(s);
      if (!useSettings.getState().notifyOnConnection || before === null || before === s.state) return;
      if (s.state === "connected") notify.success(t("Client connected"));
      else if (before === "connected") notify.info(t("Client disconnected"), backendMessage(s.message) ?? undefined);
    };
    const waitUntilReady = async (run: number) => {
      const answers = (path: string) => lcu.get(path).then(() => true, () => false);
      const live = () => run === probe && !disposed;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      // At most two minutes in all: a client that never gets there is shown as connected anyway.
      for (let i = 0; i < 120 && live() && !(await answers("/lol-summoner/v1/current-summoner")); i++) await wait(1000);
      for (let i = 0; i < 8 && live() && !(await answers("/lol-chat/v1/me")); i++) await wait(1000);
      if (!live()) return;
      ready = true;
      if (latest?.state === "connected") publish(latest);
    };
    const handleStatus = (s: ConnectionStatus) => {
      latest = s;
      if (s.state !== "connected") {
        ready = false;
        probe++;
        return publish(s);
      }
      if (ready) return publish(s);
      if (prev.current !== "connecting") publish({ ...s, state: "connecting", message: STARTING });
      // One wait per connection, however many times the manager repeats "connected".
      if (!waitingFor.has(probe)) {
        waitingFor.add(probe);
        void waitUntilReady(probe);
      }
    };

    let disposed = false;
    const unlisteners: Array<() => void> = [];
    void onStatus(handleStatus).then((u) => (disposed ? u() : unlisteners.push(u)));
    void onEvent((e) => {
      dispatch(e);
      if (e.uri === "/lol-gameflow/v1/gameflow-phase" && useSettings.getState().notifyOnPhase && typeof e.data === "string") {
        notify.info(formatPhase(e.data));
      }
    }).then((u) => (disposed ? u() : unlisteners.push(u)));
    void getStatus().then(handleStatus).catch(() => undefined);

    return () => {
      disposed = true;
      unlisteners.forEach((u) => u());
    };
  }, [setStatus, dispatch]);
}
