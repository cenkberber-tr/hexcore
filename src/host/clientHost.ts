// Client mode (experimental): Hexcore's UI running inside the League client, in a frame the
// Pengu plugin (pengu/hexcore-bridge) opens with `?host=client`. There is no Tauri here, so
// this stands in for `window.__TAURI_INTERNALS__`: every invoke and event listener goes over
// the bridge WebSocket to the Hexcore app (running in the tray), whose own webview runs it
// and answers (see serveClientUi in src/lib/clientBridge.ts). The UI code itself is unchanged.
// Window commands act on the client instead: minimize minimizes it, close hides Hexcore's layer.

export const BRIDGE_URL = "ws://127.0.0.1:47310";

export const CLIENT_HOST = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("host") === "client";

/**
 * The plugin asked for the opening over the client's own screen (ClientTransition.tsx): the page
 * starts see-through. It stays in the address, so a reload (F5) plays it again.
 */
export const CLIENT_INTRO = CLIENT_HOST && new URLSearchParams(window.location.search).get("intro") === "1";
if (CLIENT_INTRO) document.documentElement.dataset.intro = "";

/** Tells the plugin around the frame how far Hexcore's coming or leaving is. */
export function toPlugin(state: "up" | "in" | "left") {
  if (CLIENT_HOST && window.parent !== window) window.parent.postMessage({ type: "hexcore-view", state }, "*");
}

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

interface HostMessage {
  type: string;
  to?: string;
  id?: string;
  ok?: boolean;
  value?: unknown;
  error?: unknown;
  cb?: number;
  payload?: unknown;
}

type ClientAction = "minimize" | "hide";
let sendAction: (action: ClientAction) => void = () => undefined;

/** Asks the plugin around the frame to do something in the client (over the bridge). */
export function toClient(action: ClientAction) {
  sendAction(action);
}

function install() {
  const me = Math.random().toString(36).slice(2);
  const pending = new Map<string, Pending>();
  const callbacks = new Map<number, (x: unknown) => void>();
  let nextCb = 1;
  let seq = 0;
  let ws: WebSocket | null = null;
  let queue: string[] = [];

  const connect = () => {
    ws = new WebSocket(BRIDGE_URL);
    ws.onopen = () => {
      ws!.send(JSON.stringify({ type: "ui-hello", from: me }));
      for (const m of queue) ws!.send(m);
      queue = [];
    };
    ws.onmessage = (e) => {
      let m: HostMessage;
      try {
        m = JSON.parse(e.data as string) as HostMessage;
      } catch {
        return;
      }
      if (m.to !== me) return;
      if (m.type === "result" && m.id) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (p) (m.ok ? p.resolve(m.value) : p.reject(m.error));
      } else if (m.type === "event" && typeof m.cb === "number") {
        callbacks.get(m.cb)?.(m.payload);
      }
    };
    ws.onclose = () => {
      ws = null;
      // Calls in flight are lost with the connection; the UI's queries retry.
      for (const p of pending.values()) p.reject("Hexcore is not reachable");
      pending.clear();
      setTimeout(connect, 2000);
    };
  };
  connect();

  const send = (m: object) => {
    const text = JSON.stringify(m);
    if (ws?.readyState === WebSocket.OPEN) ws.send(text);
    else queue.push(text);
  };

  sendAction = (action) => send({ type: "client-action", from: me, action });

  const remote = (cmd: string, args: unknown) =>
    new Promise((resolve, reject) => {
      const id = `${me}-${++seq}`;
      pending.set(id, { resolve, reject });
      send({ type: "invoke", from: me, id, cmd, args });
    });

  const local = (cmd: string): unknown => {
    switch (cmd) {
      case "plugin:window|minimize":
        toClient("minimize");
        return null;
      case "plugin:window|close":
      case "plugin:window|hide":
        toClient("hide");
        return null;
      case "plugin:window|start_dragging":
        // The bar moves the client's window (the app does it, see client_window_drag).
        return remote("client_window_drag", {});
      case "plugin:window|toggle_maximize":
      case "plugin:process|exit":
      case "plugin:process|restart":
        return null;
      case "plugin:window|is_maximized":
      case "plugin:window|is_minimized":
        return false;
      case "plugin:window|is_visible":
      case "plugin:window|is_focused":
        return true;
      default:
        return undefined;
    }
  };

  const internals = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback(cb: (x: unknown) => void, once = false) {
      const id = nextCb++;
      callbacks.set(id, once ? (x) => (callbacks.delete(id), cb(x)) : cb);
      return id;
    },
    unregisterCallback(id: number) {
      callbacks.delete(id);
    },
    convertFileSrc(path: string) {
      return path;
    },
    invoke(cmd: string, args: unknown = {}) {
      const answer = local(cmd);
      return answer !== undefined ? Promise.resolve(answer) : remote(cmd, args);
    },
  };
  // Tauri moves its window from elements marked as drag regions; here they move the client's.
  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.detail > 1 || !(e.target instanceof Element) || !e.target.hasAttribute("data-tauri-drag-region")) return;
    e.preventDefault();
    void internals.invoke("plugin:window|start_dragging");
  });
  Object.assign(window, {
    __TAURI_INTERNALS__: internals,
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
    isTauri: true,
  });
  document.documentElement.dataset.host = "client";
}

if (CLIENT_HOST && !("__TAURI_INTERNALS__" in window)) install();

/**
 * Saved state (settings, automation, favourites…) is the Hexcore app's: the frame starts from a
 * copy of it and sends every change back. Resolves when the copy is in place (or after a few
 * seconds without an answer, with what the frame had); the app starts after that.
 */
export const clientReady: Promise<void> = CLIENT_HOST ? syncStorage() : Promise.resolve();

async function syncStorage() {
  const call = (cmd: string, args: object = {}) =>
    (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: object) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke(cmd, args);
  const proto = Storage.prototype;
  const setItem = proto.setItem;
  const removeItem = proto.removeItem;
  const clear = proto.clear;
  try {
    const all = (await Promise.race([call("hexcore|storage_snapshot"), new Promise((_, no) => setTimeout(no, 5000))])) as Record<string, string>;
    clear.call(localStorage);
    for (const [k, v] of Object.entries(all)) setItem.call(localStorage, k, v);
  } catch {
    /* Hexcore didn't answer: start from what this frame kept */
  }
  proto.setItem = function (this: Storage, key: string, value: string) {
    setItem.call(this, key, value);
    if (this === localStorage) void call("hexcore|storage_set", { key, value: String(value) }).catch(() => undefined);
  };
  proto.removeItem = function (this: Storage, key: string) {
    removeItem.call(this, key);
    if (this === localStorage) void call("hexcore|storage_set", { key, value: null }).catch(() => undefined);
  };
}
