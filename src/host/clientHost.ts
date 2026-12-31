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
// In Hexcore's own window the same opening plays over the dark.
if (CLIENT_INTRO) document.documentElement.dataset.intro = "";
else if (typeof window !== "undefined" && !CLIENT_HOST) document.documentElement.dataset.intro = "window";

/** Tells the plugin around the frame how far Hexcore's coming or leaving is. */
export function toPlugin(state: "up" | "begun" | "in" | "left") {
  if (CLIENT_HOST && window.parent !== window) window.parent.postMessage({ type: "hexcore-view", state }, "*");
}

/** What the plugin tells of the client's own page: it is there, or the client left it (for `screen`, where that is known). */
export interface PassNews {
  state: "open" | "left";
  screen?: string;
}

/** Everything as shares of the window: left, top, right, bottom. */
export interface PassAsk {
  eventId: string;
  /** Another event's pass will do, if the client has one open already. */
  any: boolean;
  hole: number[];
  /** Places in it that Hexcore keeps: its chat, menus, dialogs. */
  keep: number[][];
  /** The words on the way back, should Hexcore have to step aside for good. */
  back: string;
}

/** Asks the plugin for a pass, seen through an opening in Hexcore's view; null closes it. */
export function passToPlugin(ask: PassAsk | null) {
  if (CLIENT_HOST && window.parent !== window) window.parent.postMessage({ type: "hexcore-pass", ask }, "*");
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
  /** "storage": a saved store the app changed by itself. */
  key?: string;
}

/**
 * What still waits to be sent once the connection is lost. The calls in it were just reported as failed:
 * sent later they would still buy or join something. Listening for events may come late.
 */
export const keptAfterLoss = (queue: string[]): string[] =>
  queue.filter((text) => {
    const m = JSON.parse(text) as { type: string; cmd?: string };
    return m.type === "invoke" && m.cmd === "plugin:event|listen";
  });

type ClientAction = "minimize" | "hide";
let sendAction: (action: ClientAction) => void = () => undefined;

/** Asks the plugin around the frame to do something in the client (over the bridge). */
export function toClient(action: ClientAction) {
  sendAction(action);
}

/** Writes here only: what the app sent must not go back to it. */
const rawSet = Storage.prototype.setItem;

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
      // In an ordinary browser tab (testing) it is served the same, but isn't the view in the client.
      ws!.send(JSON.stringify({ type: "ui-hello", from: me, framed: window.parent !== window }));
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
      if (m.type === "storage" && m.key && typeof m.value === "string") {
        rawSet.call(localStorage, m.key, m.value);
        window.dispatchEvent(new CustomEvent("hexcore-storage", { detail: m.key }));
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
      queue = keptAfterLoss(queue);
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

/**
 * Asks again every `everyMs` until one of the questions is answered: the app may still be starting,
 * and one asked before it listens is lost. Fails after `limitMs`.
 */
export function untilAnswered<T>(ask: () => Promise<T>, everyMs: number, limitMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearInterval(again);
      clearTimeout(limit);
    };
    const once = () =>
      void ask().then(
        (answer) => {
          stop();
          resolve(answer);
        },
        () => undefined,
      );
    const again = setInterval(once, everyMs);
    const limit = setTimeout(() => {
      stop();
      reject(new Error("no answer"));
    }, limitMs);
    once();
  });
}

async function syncStorage() {
  const call = (cmd: string, args: object = {}) =>
    (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: object) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke(cmd, args);
  const proto = Storage.prototype;
  const setItem = proto.setItem;
  const removeItem = proto.removeItem;
  const clear = proto.clear;
  try {
    const all = await untilAnswered(() => call("hexcore|storage_snapshot") as Promise<Record<string, string>>, 400, 8000);
    clear.call(localStorage);
    for (const [k, v] of Object.entries(all)) setItem.call(localStorage, k, v);
  } catch {
    /* Hexcore didn't answer: start from what this frame kept */
  }
  proto.setItem = function (this: Storage, key: string, value: string) {
    // Only what changed goes back: a value written again as it was could undo a change made in the app.
    const same = this === localStorage && this.getItem(key) === String(value);
    setItem.call(this, key, value);
    if (this === localStorage && !same) void call("hexcore|storage_set", { key, value: String(value) }).catch(() => undefined);
  };
  proto.removeItem = function (this: Storage, key: string) {
    removeItem.call(this, key);
    if (this === localStorage) void call("hexcore|storage_set", { key, value: null }).catch(() => undefined);
  };
}
