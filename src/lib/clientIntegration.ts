// Hexcore inside the client (src-tauri/src/pengu.rs): its state, attaching and detaching, shared
// by Settings › Window and connection and the first-start question.
import { invoke } from "@tauri-apps/api/core";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

export interface ClientIntegration {
  /** A Pengu is hooked into the client's start. */
  loader: boolean;
  /** Hexcore's plugin is in that Pengu. */
  plugin: boolean;
  /** The hooked Pengu is Hexcore's own (not another app's). */
  own: boolean;
  /** Hexcore's UI is shown inside the client. */
  view: boolean;
  connected: number;
  /** The first-start question was answered. */
  asked: boolean;
}

export const isAttached = (s: ClientIntegration) => s.loader && s.plugin;

export function readClientIntegration(): Promise<ClientIntegration> {
  return invoke<ClientIntegration>("client_integration_status");
}

function failed(e: unknown) {
  const msg = errorMessage(e);
  notify.error(msg.includes("DETACH_NOT_APPROVED") ? t("Windows did not approve the change; nothing was changed.") : msg);
}

/** The client's window must not reload in these: a queue pop, the draft or the game would suffer. */
const BUSY_PHASES = new Set(["ReadyCheck", "ChampSelect", "GameStart", "InProgress", "Reconnect", "WaitingForStats", "PreEndOfGame", "EndOfGame"]);
const PHASE = "/lol-gameflow/v1/gameflow-phase";
let stopWaiting: (() => void) | null = null;

/** Attached while in a game: goes in by itself once the game is over. */
function enterAfterGame() {
  stopWaiting?.();
  stopWaiting = useConnection.getState().addListener((e) => {
    if (e.uri !== PHASE || typeof e.data !== "string" || BUSY_PHASES.has(e.data)) return;
    stopWaiting?.();
    stopWaiting = null;
    void readClientIntegration()
      .then((s) => (isAttached(s) && s.view && s.connected === 0 ? enterClient() : undefined))
      .catch(() => undefined);
  });
}

/**
 * Hexcore goes into the client that is open now. Pengu loads when the client's window process
 * starts, so only that is restarted: the sign-in, the party and the queue stay. Hexcore's own
 * window steps back by itself when its UI is up in there (bridge.rs, "ui-hello").
 */
async function enterClient() {
  if (useConnection.getState().status.state !== "connected") {
    notify.success(t("Hexcore is attached; it opens inside the client the next time the client starts."));
    return;
  }
  const phase = await lcu.get<string>(PHASE).catch(() => "None");
  if (BUSY_PHASES.has(phase)) {
    enterAfterGame();
    notify.success(t("Hexcore is attached; it moves into the client when your game is over."));
    return;
  }
  await lcu.post("/riotclient/kill-and-restart-ux");
  notify.success(t("Hexcore is moving into the client…"));
}

/**
 * Attaches Hexcore (Windows may ask for approval) and takes it straight into the open client;
 * true when it is attached.
 */
export async function attachToClient(): Promise<boolean> {
  try {
    await invoke("client_integration_attach");
    // Wanted inside the client from here on. A plugin already running there opens it at once.
    await invoke("client_view_set", { on: true });
    const { connected } = await readClientIntegration();
    if (connected > 0) notify.success(t("Hexcore is moving into the client…"));
    else await enterClient().catch(() => notify.success(t("Hexcore is attached; it opens inside the client the next time the client starts.")));
    return true;
  } catch (e) {
    failed(e);
    return false;
  }
}

/** Detaches Hexcore (Windows asks for approval); true when it did. */
export async function detachFromClient(): Promise<boolean> {
  stopWaiting?.();
  stopWaiting = null;
  try {
    await invoke("client_integration_detach");
    notify.success(t("Hexcore is detached from the client"));
    return true;
  } catch (e) {
    failed(e);
    return false;
  }
}
