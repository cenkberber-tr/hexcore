/**
 * @name Hexcore Bridge
 * @author Hexcore
 * @description Experimental: connects the client to Hexcore on this computer (127.0.0.1).
 *
 * Runs inside the client through Pengu Loader. It opens a WebSocket to Hexcore's bridge
 * (src-tauri/src/bridge.rs), asks where Hexcore's UI is and lays it over the whole client in a
 * frame (`?host=client`; the UI's calls go to Hexcore through the same bridge). While the client
 * starts, a cover of Hexcore's own lies over its loading screens, and the opening plays on it.
 * The client's hidden screens never take the typing away from Hexcore's. When Hexcore
 * quits it says so first ("leave"): its UI plays its way out, the frame goes, and the client's
 * own screens are there as they were. If it goes without a word (it crashed), the client's
 * screens are reloaded. When it starts again, it is laid over them again. It also reports the game flow phase, shows Hexcore's
 * short notices, and plays the client's button sounds for what is pressed in Hexcore.
 */
const PORT = 47310;
/** This Pengu is Hexcore's own, not another app's: pengu.rs writes `true` here for it. */
const OWN_PENGU = false;

let ws = null;
let shown = true;
/** Hexcore detached itself from the client (Settings): nothing more until the client restarts. */
let detached = false;
/** Hexcore said it is quitting: its going away is no crash. */
let leaving = false;

// Hexcore comes and goes with an effect over the client's screen, but never at these moments.
const BUSY = ["ReadyCheck", "ChampSelect", "GameStart", "InProgress", "Reconnect"];
/** Longest wait for the UI to play its way out, in ms. */
const LEAVE_MS = 3200;
/** Longest the effect may take once it was started, in ms. */
const INTRO_MS = 12000;
/** Longest wait for Hexcore's UI once the client has started, in ms. */
const UP_MS = 10000;

/* ---- The client's own start ---- */

// The client's loading screens: the first one in its page, then the one with the bar. The cover
// hides them; the effect waits for their end, as the client stutters until then.
const LOADING = '[id^="index_loading_div"], .lol-loading-screen-container';
/** Only ones on screen: the client leaves some of their elements behind, hidden. */
const loadingShows = () => [...document.querySelectorAll(LOADING)].some((e) => e.offsetWidth > 0 && getComputedStyle(e).visibility !== "hidden");
/** A page this old (ms) that shows no loading screen has started long ago. */
const STARTED_MS = 8000;
/** Longest wait for a loading screen that stays, in ms. */
const LOADING_MS = 60000;

/**
 * Resolves when the client has started and its screen is up: its loading screens came and went,
 * and it draws smoothly again (it stutters while it builds its first page).
 */
async function clientStarted() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const asked = performance.now();
  let clear = 0;
  // Between its two loading screens the page is empty for a moment (measured: 0.4 s): the first
  // one gone isn't the end.
  let loaded = false;
  while (performance.now() - asked < LOADING_MS) {
    if (document.querySelector(".lol-loading-screen-container")) loaded = true;
    if (loadingShows()) clear = 0;
    else if (loaded || performance.now() > STARTED_MS) clear += 1;
    if (clear >= 2) break;
    await wait(50);
  }
  // Smooth: ten frames in a row without a stutter, and no endless wait for them.
  const until = performance.now() + 2500;
  await new Promise((done) => {
    let last = 0;
    let smooth = 0;
    const frame = (now) => {
      smooth = last && now - last < 45 ? smooth + 1 : 0;
      last = now;
      if (smooth >= 10 || now > until) done();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    setTimeout(done, 2600);
  });
}

/* ---- The cover ---- */

// The first thing in the client's window and the topmost: dark, with Hexcore's core breathing where
// the opening lights it. It comes before the client draws anything (init runs before its plugins)
// and goes once Hexcore's UI is whole. Without Hexcore it must not stay: the client is then its
// own. It hangs on the page's root: the client re-creates its body.
/** Longest the cover may stay, in ms, whatever happens. */
const COVER_MS = 80000;
/** Longest wait for Hexcore to say where its UI is, once it has answered, in ms. */
const URL_MS = 5000;
const coverEl = () => document.querySelector(".hexcore-cover");

function showCover() {
  const cover = document.createElement("div");
  cover.className = "hexcore-cover";
  cover.append(...["ring", "ring late", "core"].map((name) => Object.assign(document.createElement("i"), { className: name })));
  document.documentElement.appendChild(cover);
  setTimeout(dropCover, COVER_MS);
}

function dropCover() {
  const cover = coverEl();
  if (!cover || cover.classList.contains("out")) return;
  cover.classList.add("out");
  setTimeout(() => cover.remove(), 400);
}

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
    coverEl()?.classList.add("on");
    // Hexcore may be set not to show inside the client: then it never says where its UI is.
    setTimeout(() => !frameEl() && !opening && dropCover(), URL_MS);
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
    // Settings › Window and connection: the view inside the client turned off or on.
    if (m.type === "view-off") {
      dropCover();
      frameEl()?.remove();
      layout();
    }
    if (m.type === "view-on") {
      shown = true;
      send({ type: "hello" });
    }
    if (m.type === "leave") leave();
    if (m.type === "detach") {
      detached = true;
      dropCover();
      frameEl()?.remove();
      buttonEl()?.remove();
      ws.close();
    }
  };
  ws.onclose = () => {
    if (detached) return;
    // After a goodbye the frame may be playing its last moment still: it goes now.
    if (leaving) frameEl()?.remove();
    leaving = false;
    const hadFrame = !!frameEl();
    setConnected(false);
    dropCover();
    // Hexcore went without a word: the client's own screens come back with a fresh load, and
    // the plugin waits there for Hexcore to start again.
    if (hadFrame) {
      window.location.reload();
      return;
    }
    setTimeout(connect, 3000);
  };
}

/** The client is in a match found, champion select or a game. */
async function busy() {
  if (lastPhase === null) {
    lastPhase = await fetch("/lol-gameflow/v1/gameflow-phase")
      .then((r) => r.json())
      .catch(() => null);
  }
  return typeof lastPhase !== "string" || BUSY.includes(lastPhase);
}

let opening = "";

async function openFrame(url) {
  // Asked twice in a row while the phase is read: once is enough.
  if (opening === url || frameEl()?.dataset.url === url) return;
  opening = url;
  await pageLoaded;
  const intro = !(await busy());
  opening = "";
  if (!connected) return;
  let frame = frameEl();
  frame?.remove();
  frame = document.createElement("iframe");
  frame.className = "hexcore-frame";
  frame.dataset.url = url;
  frame.allow = "autoplay; clipboard-write";
  if (intro) {
    // See-through, and not in the way, until Hexcore's UI has come over the client's screen. It
    // loads meanwhile; the effect starts when both it and the client are ready.
    frame.classList.add("over");
    void clientStarted().then(async () => {
      // Never waits for good: a frame left see-through would hide Hexcore and pass its clicks on.
      const until = performance.now() + UP_MS;
      while (frameEl()?.dataset.up !== "1" && performance.now() < until) await new Promise((r) => setTimeout(r, 50));
      start(url);
    });
  } else {
    // A match is on its way: no effect, the UI shows as soon as it is there.
    frame.addEventListener("load", () => setTimeout(dropCover, 300), { once: true });
  }
  frame.src = intro ? `${url}&intro=1` : url;
  document.body.appendChild(frame);
  layout();
}

let settling = 0;

/** The UI comes over the client now: with the effect, or at once if a match is on its way. */
function start(url) {
  // Looked up now: the client copies the page's elements while it starts, the frame with them.
  const frame = frameEl();
  if (frame?.dataset.url !== url || leaving || !frame.classList.contains("over")) return;
  frame.classList.add("up");
  // The scene lights its own core in the same place.
  coverEl()?.classList.add("go");
  const plain = typeof lastPhase !== "string" || BUSY.includes(lastPhase);
  frame.contentWindow.postMessage({ type: "hexcore-enter", plain }, "*");
  clearTimeout(settling);
  settling = setTimeout(() => !leaving && frameEl() && settle(frameEl()), INTRO_MS);
}

/** The frame is an ordinary, solid one again. */
function settle(frame) {
  frame.classList.remove("over", "up");
  dropCover();
}

// The client's own chat follows the conversation Hexcore opens and puts the cursor in its box,
// under Hexcore. While Hexcore covers the client, the cursor goes straight back.
let returned = [];
function keepFocus(e) {
  const frame = frameEl();
  if (!frame || !shown || e.target === frame || frame.classList.contains("over")) return;
  const now = performance.now();
  returned = returned.filter((at) => now - at < 1000);
  // Something that insists on the cursor gets it, rather than both fighting over it for good.
  if (returned.length >= 10) return;
  returned.push(now);
  // Once the client is done: given back within its own focusing, the cursor stays there.
  setTimeout(() => {
    const now = document.activeElement;
    if (now && now !== document.body && now !== frame) now.blur();
    if (frame.isConnected && shown) frame.focus({ preventScroll: true });
  });
}

/** Hexcore is quitting: its UI plays its way out, then the frame goes and Hexcore is told. */
function leave() {
  if (leaving) return;
  leaving = true;
  dropCover();
  const frame = frameEl();
  const seen = frame && shown && document.visibilityState === "visible";
  if (!seen || typeof lastPhase !== "string" || BUSY.includes(lastPhase)) {
    frame?.classList.add("hidden");
    setTimeout(gone, seen ? 250 : 0);
    return;
  }
  frame.classList.add("over", "up");
  frame.contentWindow.postMessage({ type: "hexcore-leave" }, "*");
  setTimeout(gone, LEAVE_MS);
}

function gone() {
  if (!leaving || !frameEl()) return;
  frameEl().remove();
  send({ type: "left" });
}

function onViewMessage(e) {
  const frame = frameEl();
  if (!frame || e.source !== frame.contentWindow || e.data?.type !== "hexcore-view") return;
  if (e.data.state === "up") {
    frame.dataset.up = "1";
    // The page was reloaded (F5) after it had come, or on its way: it comes again.
    if (!leaving && (!frame.classList.contains("over") || frame.classList.contains("up"))) {
      frame.classList.add("over");
      start(frame.dataset.url);
    }
  }
  if (e.data.state === "in" && !leaving) settle(frame);
  if (e.data.state === "left") gone();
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

/** The Hexcore mark for small sizes; written by scripts/make-logo.py. */
const MARK = "data:image/png;base64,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";

const CSS = `
.hexcore-btn{position:fixed;left:14px;bottom:14px;z-index:9999;height:32px;padding:0 14px 0 38px;
  border:1px solid #785a28;background:#010a13e6;color:#f0e6d2;font:700 12px/30px sans-serif;
  letter-spacing:.1em;text-transform:uppercase;cursor:pointer;transition:border-color .15s,color .15s}
.hexcore-btn:hover{border-color:#c8aa6e;color:#fff}
.hexcore-btn::before{content:"";position:absolute;left:8px;top:3px;width:24px;height:24px;
  background:url("${MARK}") center/contain no-repeat;filter:grayscale(1) brightness(.7);transition:filter .3s}
.hexcore-btn[data-on="1"]::before{filter:none}
.hexcore-btn[data-on="1"]:hover::before{filter:drop-shadow(0 0 5px #3aa8ff)}
.hexcore-frame{position:fixed;inset:0;width:100%;height:100%;border:0;z-index:9990;background:#010a13;
  transition:opacity .25s}
/* See-through needs the same color scheme on both sides of the frame. */
.hexcore-frame.over{z-index:2147483001;background:transparent;color-scheme:normal;pointer-events:none}
.hexcore-frame.over.up{pointer-events:auto}
.hexcore-frame.hidden{opacity:0;pointer-events:none}
.hexcore-cover{position:fixed;inset:0;z-index:2147483000;transition:opacity .35s;
  background:radial-gradient(60% 60% at 50% 45%,#06264d 0%,#021327 45%,#010a13 100%) #010a13}
.hexcore-cover.out{opacity:0;pointer-events:none}
.hexcore-cover i{position:absolute;left:50%;top:43%;border-radius:50%;opacity:0}
.hexcore-cover .core{width:120px;height:120px;margin:-60px;
  background:radial-gradient(circle,#f2feff 0%,#9feaff 12%,rgba(47,168,255,.55) 30%,rgba(22,99,199,.18) 52%,transparent 70%)}
.hexcore-cover .ring{width:260px;height:260px;margin:-130px;border:1px solid #5fd8ff}
.hexcore-cover.on .core{animation:hexcore-core 2.4s ease-in-out infinite}
.hexcore-cover.on .ring{animation:hexcore-ring 2.4s ease-out infinite}
.hexcore-cover.on .late{animation-delay:1.2s}
.hexcore-cover.go i{animation-play-state:paused!important;transition:scale .45s,filter .45s;scale:.2;filter:opacity(0)}
@keyframes hexcore-core{0%,100%{opacity:.55;transform:scale(.8)}50%{opacity:1;transform:scale(1)}}
@keyframes hexcore-ring{0%{opacity:0;transform:scale(.25)}25%{opacity:.4}100%{opacity:0;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.hexcore-cover.on i{animation:none}.hexcore-cover.on .core{opacity:.9}}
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
let pageIsLoaded;
const pageLoaded = new Promise((done) => (pageIsLoaded = done));

export function init(context) {
  if (!TOP || window.__hexcoreBridge) return;
  window.__hexcoreBridge = true;
  active = true;
  const style = document.createElement("style");
  // Pengu's own notices ("Pengu Loader is active!", its welcome) have no setting to turn them off.
  style.textContent = OWN_PENGU ? `${CSS}\n#pengu-root{display:none!important}` : CSS;
  document.documentElement.appendChild(style);
  showCover();
  document.addEventListener("focusin", keepFocus, true);
  connect();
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
  window.addEventListener("message", onViewMessage);
  context.socket.observe("/lol-gameflow/v1/gameflow-phase", (e) => {
    lastPhase = e.data;
    send({ type: "phase", phase: e.data });
  });
}

export function load() {
  if (!active) return;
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
  setConnected(connected);
  pageIsLoaded();
}
