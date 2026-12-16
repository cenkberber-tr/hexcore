/**
 * @name Hexcore Bridge
 * @author Hexcore
 * @description Experimental: connects the client to Hexcore on this computer (127.0.0.1).
 *
 * Runs inside the client through Pengu Loader. It opens a WebSocket to Hexcore's bridge
 * (src-tauri/src/bridge.rs), asks where Hexcore's UI is and lays it over the whole client in a
 * frame (`?host=client`; the UI's calls go to Hexcore through the same bridge). When Hexcore
 * quits, the client's own screens are reloaded, as they were before it came; when it starts
 * again, it is laid over them again. It also reports the game flow phase, shows Hexcore's
 * short notices, and plays the client's button sounds for what is pressed in Hexcore.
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

/* ---- Sounds ---- */

// Two things, both through the client's own audio (its files, channels and volumes):
// 1. Short sounds are kept once loaded, and the ones Hexcore names are loaded ahead. The client
//    loads and decodes a file each time it plays it (measured: 7 to 17 ms; kept ones 0 to 5 ms).
// 2. Hexcore's UI asks for a button's sound when the button is pressed. Where both would play the
//    same sound for one event, whoever starts first plays it and the other one is skipped.
// Anything unexpected leaves the client's audio as it is.
const SAME_EVENT_MS = 3000;
const SOUND_FILE = /^\/(fe|lol-game-data)\/[\w\-./%() ]+\.ogg$/;
/** Decoded sound kept at most (a few minutes of effects; long music is never kept). */
const KEEP_SECONDS = 240;
let audio = null;
/** For the development log: whether the audio could be reached. */
let audioState = "waiting";
let waitingLoads = [];
const buffers = new Map();
let keptSeconds = 0;
const startedByClient = new Map();
const startedByHexcore = new Map();
/** The client's last sound that was skipped because Hexcore already plays it. */
let skippedClient = { url: "", at: 0 };

const isDevUi = () => (frameEl()?.dataset.url ?? "").startsWith("http://localhost:");
function soundLog(entry) {
  if (isDevUi()) send({ type: "sound-log", ...entry });
}

function hookAudio(api) {
  if (audio) return;
  const channel = api.getChannel("sfx-ui");
  const proto = channel && Object.getPrototypeOf(channel.createSound(""));
  if (!proto || typeof proto.play !== "function" || typeof proto._loadAudioFile !== "function") return;
  const loadFile = proto._loadAudioFile;
  const play = proto.play;
  proto._loadAudioFile = function (url) {
    const kept = buffers.get(url);
    if (kept) return kept;
    const loading = loadFile.call(this, url);
    buffers.set(url, loading);
    loading.then(
      (buffer) => {
        if (buffer.duration > 12 || keptSeconds + buffer.duration > KEEP_SECONDS) buffers.delete(url);
        else keptSeconds += buffer.duration;
      },
      () => buffers.delete(url),
    );
    return loading;
  };
  proto.play = function (options) {
    const url = this.get("url");
    const now = Date.now();
    const mine = this.hexcore === true;
    const other = (mine ? startedByClient : startedByHexcore).get(url) ?? 0;
    const skip = now - other < SAME_EVENT_MS && !this.get("isLoop");
    if (skip) {
      // One event, one skip: the next time counts again.
      (mine ? startedByClient : startedByHexcore).delete(url);
      if (!mine) skippedClient = { url, at: now };
      soundLog({ url, by: mine ? "hexcore" : "client", skipped: true, after: now - other });
      return Promise.resolve(this);
    }
    (mine ? startedByHexcore : startedByClient).set(url, now);
    if (isDevUi()) {
      const asked = this.askedAt ?? now;
      const started = () => {
        this.off("play", started);
        soundLog({ url, by: mine ? "hexcore" : "client", at: now, wait: Date.now() - asked });
      };
      this.on("play", started);
    }
    return play.call(this, options);
  };
  audio = api;
  audioState = "ready";
  for (const urls of waitingLoads) loadAhead(urls);
  waitingLoads = [];
}

function loadAhead(urls) {
  if (!audio) {
    waitingLoads.push(urls);
    return;
  }
  for (const url of urls) {
    if (typeof url !== "string" || !SOUND_FILE.test(url) || buffers.has(url)) continue;
    audio.getChannel("sfx-ui").createSound(url).ready().catch(() => {});
  }
}

function playNow(channelName, url, askedAt) {
  const channel = audio?.getChannel(channelName);
  if (!channel || !SOUND_FILE.test(url)) return;
  const sound = channel.createSound(url);
  sound.hexcore = true;
  sound.askedAt = askedAt;
  // Pressed again while its sound still plays: the client gives a second copy of a playing file no
  // output, so the first one stops and it starts over.
  const again = (channel.playingSounds ?? []).filter((s) => s.hexcore && s.get("url") === url);
  // Before a champion's voice the client stops everything on that channel, ours included, and then
  // plays its own copy, which is skipped: the line was cut off. So a stop waits a moment to see
  // whether it was for that; if so, the line plays on. Any other stop stops it.
  const stop = sound.stop;
  const ended = Promise.all(again.map((s) => s.stopNow?.().catch(() => {})))
    .then(() => sound.play())
    .then((s) => s?.dispose())
    .catch(() => {});
  if (typeof stop !== "function") return;
  sound.stopNow = () => stop.call(sound);
  sound.stop = (...args) =>
    new Promise((resolve) => {
      const asked = Date.now();
      setTimeout(() => {
        if (skippedClient.url === url && skippedClient.at >= asked) ended.then(() => resolve(sound));
        else resolve(stop.apply(sound, args));
      }, 0);
    });
}

function onUiMessage(e) {
  const m = e.data;
  if (!frameEl() || e.source !== frameEl().contentWindow || m?.type !== "hexcore-sound") return;
  try {
    if (Array.isArray(m.load)) {
      soundLog({ state: audioState, load: m.load.length });
      loadAhead(m.load);
    }
    if (Array.isArray(m.play)) playNow(String(m.play[0]), String(m.play[1]), Number(m.at));
  } catch {
    /* the client's audio changed: no sound from Hexcore */
  }
}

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
  try {
    context.rcp?.postInit("rcp-fe-audio", (api) => {
      try {
        hookAudio(api);
        if (!audio) audioState = "the client's audio has changed";
      } catch (e) {
        audioState = String(e); // the client's audio stays as it is
      }
    });
  } catch (e) {
    audioState = String(e); // no hook: the client's sounds play as always
  }
  window.addEventListener("message", onUiMessage);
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
