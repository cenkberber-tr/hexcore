// Hexcore inside the client (src-tauri/src/pengu.rs): its state, attaching and detaching, shared
// by Settings › Client and data and the first-start question.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { RoseStatus } from "@/lib/rose";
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
function enterAfterGame(requireDisconnected = true) {
  stopWaiting?.();
  stopWaiting = useConnection.getState().addListener((e) => {
    if (e.uri !== PHASE || typeof e.data !== "string" || BUSY_PHASES.has(e.data)) return;
    stopWaiting?.();
    stopWaiting = null;
    void readClientIntegration()
      .then((s) => (isAttached(s) && s.view && (!requireDisconnected || s.connected === 0) ? enterClient(requireDisconnected) : undefined))
      .catch(() => undefined);
  });
}

/**
 * Hexcore goes into the client that is open now. Pengu loads when the client's window process
 * starts, so only that is restarted: the sign-in, the party and the queue stay. Hexcore's own
 * window steps back by itself when its UI is up in there (bridge.rs, "ui-hello").
 */
async function enterClient(requireDisconnectedAfterGame = true) {
  if (useConnection.getState().status.state !== "connected") {
    notify.success(t("Hexcore is attached; it opens inside the client the next time the client starts."));
    return;
  }
  const phase = await lcu.get<string>(PHASE).catch(() => "None");
  if (BUSY_PHASES.has(phase)) {
    enterAfterGame(requireDisconnectedAfterGame);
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

/** How long after Rose was last seen a lost Pengu still counts as Rose's doing. */
const ROSE_JUST_CLOSED_MS = 30_000;

/** Whether Pengu left the client because Rose closed: it was here a moment ago and isn't any more. */
export const roseTookPengu = (seenAt: number, running: boolean, now: number) => !running && seenAt > 0 && now - seenAt < ROSE_JUST_CLOSED_MS;

/**
 * Rose hooks its own Pengu in while it runs and takes the hook away as it closes, Hexcore's with it.
 * Hexcore hooks its own back in and returns to the client; Windows asks for approval. Not in a
 * game, where that question would take the screen: then once it is over. Asked once per time.
 */
async function comeBackAfterRose(): Promise<void> {
  const wanted = async () => {
    const s = await readClientIntegration().catch(() => null);
    return !!s && s.view && !isAttached(s);
  };
  if (!(await wanted())) return;
  const phase = useConnection.getState().status.state === "connected" ? await lcu.get<string>(PHASE).catch(() => "None") : "None";
  if (!BUSY_PHASES.has(phase)) {
    notify.info(t("Rose closed and took Pengu Loader along"), t("Hexcore goes back into the client. Approve Windows' question."));
    await attachToClient();
    return;
  }
  stopWaiting?.();
  stopWaiting = useConnection.getState().addListener((e) => {
    if (e.uri !== PHASE || typeof e.data !== "string" || BUSY_PHASES.has(e.data)) return;
    stopWaiting?.();
    stopWaiting = null;
    void comeBackAfterRose();
  });
}

/**
 * Another app hooked its own Pengu in over the one Hexcore was in (Rose does when it starts) and
 * the app put Hexcore's plugin into it (pengu.rs, `watch`). That app usually restarts the client's
 * window itself; if Hexcore isn't back inside a moment later, it restarts it (not during a game).
 * Returns the clean-up.
 */
export function followClientPengu(): () => void {
  let timer = 0;
  let compatibilityTimer = 0;
  let compatibilityChecks = 0;
  const checkSkinBridge = async () => {
    const status = await readClientIntegration().catch(() => null);
    if (!status || !isAttached(status) || !status.view) {
      window.clearInterval(compatibilityTimer);
      compatibilityTimer = 0;
      return;
    }
    if (status.connected === 0) {
      return;
    }
    const [skins, old] = await Promise.all([invoke<boolean>("bridge_skin_ready").catch(() => true), invoke<boolean>("bridge_plugin_old").catch(() => false)]);
    const ready = skins && !old;
    if (ready) {
      window.clearInterval(compatibilityTimer);
      compatibilityTimer = 0;
      return;
    }
    window.clearInterval(compatibilityTimer);
    compatibilityTimer = 0;
    // The file can be current while League still has an older copy loaded in memory.
    // enterClient waits until champion select or a game is over before restarting the UX.
    await enterClient(false).catch(() => undefined);
  };
  compatibilityTimer = window.setInterval(() => {
    compatibilityChecks += 1;
    void checkSkinBridge();
    if (compatibilityChecks >= 20 && compatibilityTimer) {
      window.clearInterval(compatibilityTimer);
      compatibilityTimer = 0;
    }
  }, 3000);
  // Rose, for telling why Pengu left.
  let rose = { running: false, seenAt: 0 };
  const seeRose = (s: RoseStatus) => {
    rose = { running: s.running, seenAt: s.running || rose.running ? Date.now() : rose.seenAt };
  };
  void invoke<RoseStatus>("rose_status").then(seeRose, () => undefined);
  const lost = async () => {
    // Whether Rose runs is looked up now: its own news can come after this.
    for (let i = 0; i < 4; i++) {
      await invoke<RoseStatus>("rose_status").then(seeRose, () => undefined);
      if (!rose.running) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    if (roseTookPengu(rose.seenAt, rose.running, Date.now())) return comeBackAfterRose();
    notify.info(t("Hexcore left the client"), t("Another app took Pengu Loader out of the client. Attach again in Settings › Client and data."));
  };
  const offs = [
    listen<RoseStatus>("rose://status", (e) => seeRose(e.payload)),
    listen("pengu://moved", () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void readClientIntegration()
          .then((s) => (isAttached(s) && s.view && s.connected === 0 ? enterClient() : undefined))
          .catch(() => undefined);
      }, 6000);
    }),
    listen("pengu://lost", () => void lost()),
  ];
  return () => {
    window.clearTimeout(timer);
    window.clearInterval(compatibilityTimer);
    offs.forEach((p) => void p.then((off) => off()));
  };
}
