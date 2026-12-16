/**
 * @name Hexcore Bridge
 * @author Hexcore
 * @description Experimental: connects the client to Hexcore on this computer (127.0.0.1).
 *
 * Runs inside the client through Pengu Loader. It opens a WebSocket to Hexcore's bridge
 * (src-tauri/src/bridge.rs), asks where Hexcore's UI is and lays it over the whole client in a
 * frame (`?host=client`; the UI's calls go to Hexcore through the same bridge). When Hexcore
 * quits, the client's own screens are reloaded, as they were before it came; when it starts
 * again, it is laid over them again. It also reports the game flow phase and shows Hexcore's
 * short notices.
 */
const PORT = 47310;
let ws = null;
let shown = true;
/** Hexcore detached itself from the client (Settings): nothing more until the client restarts. */
let detached = false;

// The elements are looked up each time: the client can re-create its page, and a plugin loaded
// twice must not keep a frame of its own that is no longer the one on screen.
const frameEl = () => document.querySelector(".hexcore-frame");
const buttonEl = () => document.querySelector(".hexcore-btn");

function send(message) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

let connected = false;

function setConnected(on) {
  connected = on;
  const button = buttonEl();
  if (button) {
    button.dataset.on = on ? "1" : "0";
    button.title = "Hexcore";
  }
  layout();
}

function connect() {
  try {
    ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  } catch {
    setTimeout(connect, 3000);
    return;
  }
  ws.onopen = () => {
    setConnected(true);
    send({ type: "hello" });
    if (lastPhase) send({ type: "phase", phase: lastPhase });
  };
  ws.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    // Notices only while the client's own screens show (Hexcore's UI has its own).
    if (m.type === "toast" && typeof m.text === "string" && !(frameEl() && shown)) toast(m.text);
    if (m.type === "ui-url" && typeof m.url === "string") openFrame(m.url);
    if (m.type === "client-action") clientAction(m.action);
    // Hexcore asked to be shown (tray, a second launch): the layer comes back over the client.
    if (m.type === "show-frame" && frameEl()) {
      shown = true;
      layout();
    }
    // Settings › Client: the view inside the client turned off or on.
    if (m.type === "view-off") {
      frameEl()?.remove();
      layout();
    }
    if (m.type === "view-on") {
      shown = true;
      send({ type: "hello" });
    }
    if (m.type === "detach") {
      detached = true;
      frameEl()?.remove();
      buttonEl()?.remove();
      ws.close();
    }
  };
  ws.onclose = () => {
    if (detached) return;
    const hadFrame = !!frameEl();
    setConnected(false);
    // Hexcore quit: the client's own screens come back as they were before it came (a fresh
    // load, as Rose does), and the plugin waits there for Hexcore to start again.
    if (hadFrame) {
      window.location.reload();
      return;
    }
    setTimeout(connect, 3000);
  };
}

function openFrame(url) {
  let frame = frameEl();
  if (frame && frame.dataset.url === url) return;
  frame?.remove();
  frame = document.createElement("iframe");
  frame.className = "hexcore-frame";
  frame.dataset.url = url;
  frame.allow = "autoplay; clipboard-write";
  frame.src = url;
  document.body.appendChild(frame);
  layout();
}

/** Shows the layer or the client, and the button only when the client shows. */
function layout() {
  const frame = frameEl();
  const button = buttonEl();
  const visible = !!frame && shown;
  if (frame) frame.classList.toggle("hidden", !shown);
  // The button only while Hexcore runs and its layer is put away: without Hexcore the client
  // looks as it always does.
  if (button) button.style.display = visible || !connected ? "none" : "";
}

// What Hexcore's UI asks of the client (its window buttons), sent through Hexcore.
function clientAction(action) {
  if (action === "hide") {
    shown = false;
    layout();
  } else if (action === "minimize") {
    fetch("/riotclient/ux-minimize", { method: "POST" }).catch(() => {});
  }
}

function toast(text) {
  const el = document.createElement("div");
  el.className = "hexcore-toast";
  el.textContent = text;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("in"));
  setTimeout(() => {
    el.classList.remove("in");
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

const CSS = `
.hexcore-btn{position:fixed;left:14px;bottom:14px;z-index:9999;height:30px;padding:0 14px 0 26px;
  border:1px solid #785a28;background:#010a13e6;color:#f0e6d2;font:700 12px/28px sans-serif;
  letter-spacing:.1em;text-transform:uppercase;cursor:pointer;transition:border-color .15s,color .15s}
.hexcore-btn:hover{border-color:#c8aa6e;color:#fff}
.hexcore-btn::before{content:"";position:absolute;left:11px;top:11px;width:6px;height:6px;transform:rotate(45deg);
  background:#5b5a56;transition:background .3s}
.hexcore-btn[data-on="1"]::before{background:#0acbe6}
.hexcore-frame{position:fixed;inset:0;width:100%;height:100%;border:0;z-index:9990;background:#010a13;
  transition:opacity .25s}
.hexcore-frame.hidden{opacity:0;pointer-events:none}
.hexcore-toast{position:fixed;left:50%;top:84px;z-index:10000;transform:translate(-50%,-6px);opacity:0;
  padding:8px 16px;border:1px solid #785a28;background:#010a13f2;color:#f0e6d2;font:13px sans-serif;
  transition:opacity .25s,transform .25s;pointer-events:none}
.hexcore-toast.in{opacity:1;transform:translate(-50%,0)}
`;

let lastPhase = null;

// Pengu may load plugins into frames too (Hexcore's UI frame included): only the client's own
// top page runs this one.
const TOP = window.top === window;

// One copy per page, however many times the plugin is loaded.
let active = false;

export function init(context) {
  if (!TOP || window.__hexcoreBridge) return;
  window.__hexcoreBridge = true;
  active = true;
  context.socket.observe("/lol-gameflow/v1/gameflow-phase", (e) => {
    lastPhase = e.data;
    send({ type: "phase", phase: e.data });
  });
}

export function load() {
  if (!active) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  const button = document.createElement("button");
  button.className = "hexcore-btn";
  button.textContent = "Hexcore";
  document.body.appendChild(button);
  // The client copies elements it re-renders without their handlers, so the click is heard on
  // the document instead of on the button.
  document.addEventListener(
    "click",
    (e) => {
      if (!(e.target instanceof Element) || !e.target.closest(".hexcore-btn")) return;
      e.stopPropagation();
      if (frameEl()) {
        shown = true;
        layout();
      } else send({ type: "open" });
    },
    true,
  );
  setConnected(false);
  connect();
}
