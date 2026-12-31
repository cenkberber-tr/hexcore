// Experimental client bridge (see src-tauri/src/bridge.rs): the Hexcore plugin that runs inside
// the client through Pengu Loader connects to Hexcore on 127.0.0.1. Hexcore greets it when it
// connects; what it reports (the client's game flow phase for now) is kept in a small store.
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { create } from "zustand";
import { isTauri } from "@/lib/lcu";
import { accountErrorCode, loginLetGo } from "@/lib/accounts";
import { explainAccountError } from "@/lib/accountErrors";
import { useAccountLogin } from "@/stores/accountLogin";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { rehydrateStore } from "@/stores/persist";
import { t } from "@/i18n";

export interface BridgeMessage {
  type: string;
  [key: string]: unknown;
}

export const useClientBridge = create<{ connected: number; phase: string | null; last: BridgeMessage | null }>(() => ({
  connected: 0,
  phase: null,
  last: null,
}));

/** Sends a message to every plugin connected from the client; resolves to how many there are. */
export function sendToClient(message: BridgeMessage): Promise<number> {
  return isTauri() ? invoke<number>("bridge_send", { message }) : Promise.resolve(0);
}

let nextSkinRequest = 1;

/** Ask the client's own carousel to select a skin, so Rose's unlocker can handle unowned tiles. */
export async function selectSkinInClient(skinId: number, skinName: string): Promise<void> {
  if (!isTauri()) throw new Error("The League client is not connected.");
  const requestId = `hexcore-skin-${Date.now()}-${nextSkinRequest++}`;
  let acknowledge!: (result: BridgeMessage) => void;
  let settle!: (result: BridgeMessage) => void;
  const acknowledged = new Promise<BridgeMessage>((resolve) => {
    acknowledge = resolve;
  });
  const response = new Promise<BridgeMessage>((resolve) => {
    settle = resolve;
  });
  const unlisten = await listen<BridgeMessage>("bridge://message", (event) => {
    if (event.payload.requestId !== requestId) return;
    if (event.payload.type === "skin-selection-ack") acknowledge(event.payload);
    if (event.payload.type === "skin-selection-result") settle(event.payload);
  });
  const withTimeout = <T,>(promise: Promise<T>, ms: number, message: string) => new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => { window.clearTimeout(timeout); resolve(value); },
      (error) => { window.clearTimeout(timeout); reject(error); },
    );
  });
  try {
    const connected = await sendToClient({ type: "client-action", action: { type: "select-skin", skinId, skinName, requestId } });
    if (!connected) throw new Error("The League client plugin is not connected.");
    await withTimeout(acknowledged, 1500, "The loaded League bridge did not acknowledge this skin request. Restart the League client to load the updated integration.");
    const result = await withTimeout(response, 5500, "League received the skin request but did not finish confirming it.");
    if (Number(result.selectedSkinId) !== skinId) throw new Error(typeof result.error === "string" ? result.error : "The League client did not confirm the selected skin.");
  } finally {
    unlisten();
  }
}

/** After the engine changed a saved store by itself: the UI inside the client takes it over. */
export function shareStore(key: string) {
  const value = localStorage.getItem(key);
  if (value !== null) void sendToClient({ type: "storage", key, value }).catch(() => undefined);
}

/** Starts listening; returns the clean-up. */
export function startClientBridge(): () => void {
  if (!isTauri()) return () => undefined;
  const offs: Promise<() => void>[] = [
    listen<number>("bridge://status", (e) => {
      const before = useClientBridge.getState().connected;
      useClientBridge.setState({ connected: e.payload });
      if (e.payload > before) notify.success(t("Client plugin connected"));
    }),
    listen<BridgeMessage>("bridge://message", (e) => {
      const m = e.payload;
      if (serveClientUi(m)) return;
      useClientBridge.setState({ last: m });
      if (m.type === "phase" && typeof m.phase === "string") useClientBridge.setState({ phase: m.phase });
    }),
  ];
  // With the client open, the plugin connects within a moment of Hexcore starting, before these
  // listeners are up: its greeting went unheard and Hexcore stayed in its own window. Once
  // they are, a plugin already connected is told where the UI is (one that knows ignores it).
  void Promise.all(offs)
    .then(() => invoke<number>("bridge_status"))
    .then((n) => {
      useClientBridge.setState({ connected: n });
      if (n > 0) return invoke<boolean>("client_view_missing").then((missing) => (missing ? sendUiUrl() : undefined));
    })
    .catch(() => undefined);
  return () => offs.forEach((p) => void p.then((off) => off()));
}

/* ------------------------------------------------------------------ */
/* Hexcore's UI inside the client                                      */
/* ------------------------------------------------------------------ */

// The UI in the client's frame has no Tauri; its calls arrive here (src/host/clientHost.ts) and
// this webview runs them as its own, then answers. Event listeners are opened here and their
// events sent on. One map per frame, so a frame that goes away can be cleaned up.
const remoteListeners = new Map<string, Map<number, Promise<UnlistenFn>>>();
let nextListener = 1;

function reply(to: string, m: BridgeMessage) {
  void sendToClient({ ...m, to });
}

/** Tells the plugin where Hexcore's UI is; it opens it over the client. */
async function sendUiUrl() {
  const base = await invoke<string | null>("client_ui_url").catch(() => null);
  const url = `${base ?? `${window.location.origin}/`}?host=client&sys=${encodeURIComponent(navigator.language)}`;
  await sendToClient({ type: "ui-url", url });
}

/** Handles a message from a client-side frame; false when it isn't one. */
function serveClientUi(m: BridgeMessage): boolean {
  const from = typeof m.from === "string" ? m.from : "";
  if (m.type === "hello") {
    // The plugin asks where the UI is: the app serves it on loopback (the dev server in
    // development), in client mode.
    void sendUiUrl();
    return false;
  }
  if (!from) return false;
  if (m.type === "ui-hello") {
    // A new frame: drop what an earlier one with the same id left (it reloaded).
    for (const off of remoteListeners.get(from)?.values() ?? []) void off.then((f) => f());
    remoteListeners.set(from, new Map());
    return true;
  }
  if (m.type === "client-action") {
    // The UI's window buttons: passed on to the plugin, which acts on the client.
    void sendToClient({ type: "client-action", action: m.action });
    return true;
  }
  if (m.type !== "invoke" || typeof m.cmd !== "string" || typeof m.id !== "string") return false;
  const { id, cmd } = m;
  const args = (m.args ?? {}) as Record<string, unknown>;
  const listeners = remoteListeners.get(from) ?? new Map<number, Promise<UnlistenFn>>();
  remoteListeners.set(from, listeners);
  // Saved state: the UI inside the client starts from this app's and writes its changes back,
  // so the automation running here follows what is changed there.
  if (cmd === "hexcore|storage_snapshot") {
    const all: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      all[key] = localStorage.getItem(key) ?? "";
    }
    reply(from, { type: "result", id, ok: true, value: all });
    return true;
  }
  if (cmd === "hexcore|storage_set") {
    const key = String(args.key);
    if (typeof args.value === "string") localStorage.setItem(key, args.value);
    else localStorage.removeItem(key);
    rehydrateStore(key);
    reply(from, { type: "result", id, ok: true, value: null });
    return true;
  }
  if (cmd === "plugin:event|listen") {
    const eventId = nextListener++;
    const cb = args.handler as number;
    listeners.set(
      eventId,
      listen(String(args.event), (ev) => reply(from, { type: "event", cb, payload: ev })),
    );
    reply(from, { type: "result", id, ok: true, value: eventId });
    return true;
  }
  if (cmd === "plugin:event|unlisten") {
    const off = listeners.get(Number(args.eventId));
    listeners.delete(Number(args.eventId));
    void off?.then((f) => f());
    reply(from, { type: "result", id, ok: true, value: null });
    return true;
  }
  // A channel's messages (the update's download) go back to the view that opened it.
  for (const [name, value] of Object.entries(args)) {
    const cb = typeof value === "string" ? /^__CHANNEL__:(\d+)$/.exec(value)?.[1] : undefined;
    if (!cb) continue;
    let index = 0;
    args[name] = new Channel((message) => reply(from, { type: "event", cb: Number(cb), payload: { index: index++, message } }));
  }
  const call = invoke(cmd, args);
  if (cmd === "accounts_login" && typeof args.id === "string" && args.launchLeague !== false) followSignIn(args.id, call);
  // Signed out from inside the client: once the client is closed only this window can tell of a failure.
  if (cmd === "accounts_sign_out")
    call.catch((e: unknown) => useConnection.getState().status.state !== "connected" && notify.error(t("Could not sign out"), explainAccountError(e)));
  call.then(
    (value) => reply(from, { type: "result", id, ok: true, value }),
    (error: unknown) => reply(from, { type: "result", id, ok: false, error }),
  );
  return true;
}

/**
 * An account switch started inside the client: the client closes for it, and the frame that asked
 * goes with it. This window takes over: its sign-in screen says that the account is being signed in
 * to (not the empty form), its Riot ID is attached once the client is up, and a failure is told here.
 */
function followSignIn(id: string, call: Promise<unknown>) {
  const { set } = useAccountLogin.getState();
  set({ busyId: id, pending: { id, epoch: useConnection.getState().epoch } });
  call
    .catch((e: unknown) => {
      if (accountErrorCode(e)) set({ pending: null });
      if (!loginLetGo(e)) notify.error(t("Could not sign in"), explainAccountError(e));
    })
    .finally(() => set({ busyId: null }));
}
