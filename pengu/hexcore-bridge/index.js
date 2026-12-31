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
/** Which plugin this is, written in by Hexcore (pengu.rs): a client open during an update runs the old one on. */
const BUILD = "";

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
let roseSkinPinInterval = 0;
let roseSkinPinTimeout = 0;

/* ---- The client's own start ---- */

// The client's loading screens: the first one in its page, then the one with the bar. The cover
// hides them; the effect waits for their end, as the client stutters until then.
const LOADING = '[id^="index_loading_div"], .lol-loading-screen-container';
/** Only ones on screen: the client leaves some of their elements behind, hidden. */
const loadingShows = () => [...document.querySelectorAll(LOADING)].some((e) => e.offsetWidth > 0 && (getComputedStyle(e).visibility !== "hidden" || !!e.closest("[data-hexcore-under]")));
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

// The first thing in the client's window and the topmost: dark, with Hexcore's core alive where the
// opening lights it: a crystal whose faces light up one after another, a gold frame with light running along
// it, two leaning rings of light round both and a little dust, and a line says what is being waited for, as the client can take a while. The opening's own parts come
// after it, so the emblem isn't shown yet. The cover comes before the client draws anything (init
// runs before its plugins) and goes once Hexcore's UI is whole. Without Hexcore it must not stay:
// the client is then its own. It hangs on the page's root: the client re-creates its body.
// Only transforms and opacity move: those run on while the client's page is stuck loading.
/** Longest the cover may stay, in ms, whatever happens. */
const COVER_MS = 80000;
/** Longest wait for Hexcore to say where its UI is, once it has answered, in ms. */
const URL_MS = 5000;
const coverEl = () => document.querySelector(".hexcore-cover");

/** Once this long has passed (ms), a second line says that it is still going. */
const SLOW_MS = 12000;
const COVER_WORDS = {
  en: { client: "The client is loading", hexcore: "Hexcore is getting ready", slow: "Still loading, this can take a while" },
  tr: { client: "İstemci yükleniyor", hexcore: "Hexcore hazırlanıyor", slow: "Yükleme sürüyor, biraz zaman alabilir" },
};
let coverWords = COVER_WORDS.en;
let coverStage = "client";

/** A hexagon, points up, `r` from its middle to a corner, as an SVG path round 0,0. */
const hexagon = (r) => `M${[0, 1, 2, 3, 4, 5].map((k) => `${(r * Math.sin((k * Math.PI) / 3)).toFixed(1)} ${(-r * Math.cos((k * Math.PI) / 3)).toFixed(1)}`).join("L")}Z`;
const drawing = (r, inside) => `<svg viewBox="${-r} ${-r} ${2 * r} ${2 * r}" width="${2 * r}" height="${2 * r}" fill="none">${inside}</svg>`;

/** A ring with a light going round it that draws a tail: one still picture, so only its turning costs anything. */
function comet(r, light, line) {
  const at = (deg) => `${(r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
  const PARTS = 44;
  const STEP = 5;
  const tail = Array.from({ length: PARTS }, (_, n) => `<path d="M${at(-(n + 1) * STEP)}A${r} ${r} 0 0 1 ${at(-n * STEP + 0.4)}" stroke="${light}" stroke-opacity="${((1 - n / PARTS) ** 1.8).toFixed(3)}" stroke-width="${(3.2 - (2.2 * n) / PARTS).toFixed(2)}"/>`).join("");
  return `<i class="ring">${drawing(r + 12, `<circle r="${r}" stroke="${line}" stroke-opacity=".45"/>${tail}<circle cx="${r}" r="9" fill="${light}" fill-opacity=".22"/><circle cx="${r}" r="4" fill="#fff"/>`)}</i>`;
}

function showCover() {
  const cover = document.createElement("div");
  cover.className = "hexcore-cover";
  // One face of the crystal, drawn once and turned to its six places.
  const [w, h] = [(78 * Math.sin(Math.PI / 3)) / 2, 78 * Math.cos(Math.PI / 6)];
  const face = drawing(84, `<defs><linearGradient id="hexcore-face" x1="0" y1="0" x2="0" y2="${-h}" gradientUnits="userSpaceOnUse"><stop stop-color="#d8f7ff" stop-opacity=".95"/><stop offset=".45" stop-color="#2fa8ff" stop-opacity=".78"/><stop offset="1" stop-color="#0c66b4" stop-opacity=".55"/></linearGradient></defs>
    <path d="M0 -5L${39 - 2} ${-h}L${-(39 - 2)} ${-h}Z" fill="url(#hexcore-face)" stroke="#9feaff" stroke-opacity=".8" stroke-width="1" stroke-linejoin="round"/>`);
  const faces = Array.from({ length: 6 }, (_, n) => `<b style="rotate:${n * 60 + 30}deg"><i class="face" style="animation-delay:${(n * 0.55 - 3.3).toFixed(2)}s">${face}</i></b>`).join("");
  // Dust that rises slowly round it, always in the same places.
  const dust = Array.from({ length: 14 }, (_, n) => {
    const [a, r] = [n * 2.4, 90 + ((n * 53) % 150)];
    return `<b style="left:${(r * 1.25 * Math.cos(a)).toFixed(0)}px;top:${Math.min(140, r * Math.sin(a)).toFixed(0)}px"><i class="dust" style="animation-delay:${(-n * 0.83).toFixed(2)}s;animation-duration:${(6 + (n % 4) * 1.1).toFixed(1)}s"></i></b>`;
  }).join("");
  cover.innerHTML = `<i class="aura"></i><i class="aura warm"></i>
    <div class="mid">
      <i class="halo"></i>
      ${dust}
      <b class="lean">${comet(172, "#e8c87a", "#785a28")}</b>
      <b class="lean other">${comet(172, "#7fe4ff", "#0a5a78")}</b>
      <i>${drawing(134, `<path d="${hexagon(128)}" stroke="#c8aa6e" stroke-opacity=".75" stroke-width="1.5"/><path d="${hexagon(118)}" stroke="#5fd8ff" stroke-opacity=".16"/>`)}</i>
      <div class="track"><i></i></div>
      ${faces}
      <i class="core"></i>
    </div>
    <p><span class="what"></span><u><i></i></u><small></small></p>`;
  document.documentElement.appendChild(cover);
  sayOnCover();
  // In the client's language. Asked of the client itself: its page doesn't know it yet.
  fetch("/riotclient/region-locale")
    .then((r) => r.json())
    .then((r) => {
      if (String(r.locale).startsWith("tr")) coverWords = COVER_WORDS.tr;
    })
    .catch(() => {})
    .finally(() => {
      sayOnCover();
      coverEl()?.classList.add("said");
    });
  setTimeout(() => coverEl()?.classList.add("long"), SLOW_MS);
  setTimeout(dropCover, COVER_MS);
}

/** What the cover waits for. */
function sayOnCover(stage = coverStage) {
  coverStage = stage;
  const cover = coverEl();
  if (!cover) return;
  cover.querySelector(".what").textContent = coverWords[stage];
  cover.querySelector("small").textContent = coverWords.slow;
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
    send({ type: "bridge-ready", skinSelectionProtocol: 2, build: BUILD });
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
    // Settings › Client and data: the view inside the client turned off or on.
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
      restClient();
      ws.close();
    }
  };
  ws.onclose = () => {
    if (detached) return;
    // After a goodbye the frame may be playing its last moment still: it goes now.
    if (leaving) letGo();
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
      sayOnCover("hexcore");
      const until = performance.now() + UP_MS;
      while (frameEl()?.dataset.up !== "1" && performance.now() < until) await new Promise((r) => setTimeout(r, 50));
      start(url);
    });
  } else {
    // A match is on its way: no effect, the UI shows as soon as it is there.
    frame.addEventListener("load", () => (stayAhead(frame), setTimeout(dropCover, 300)), { once: true });
  }
  frame.src = intro ? `${url}&intro=1` : url;
  document.body.appendChild(frame);
  layout();
}

let settling = 0;
/** Longest wait for the scene to begin, in ms; it gives up by itself a little before (player.ts). */
const BEGIN_MS = 5500;
/** The cover draws itself into its core. */
const gather = () => coverEl()?.classList.add("go");

/** The UI comes over the client now: with the effect, or at once if a match is on its way. */
function start(url) {
  // Looked up now: the client copies the page's elements while it starts, the frame with them.
  const frame = frameEl();
  if (frame?.dataset.url !== url || leaving || !frame.classList.contains("over")) return;
  frame.classList.add("up");
  // The cover goes on until the scene has begun ("begun"), which lights its own core in the same place.
  setTimeout(gather, BEGIN_MS);
  const plain = typeof lastPhase !== "string" || BUSY.includes(lastPhase);
  frame.contentWindow.postMessage({ type: "hexcore-enter", plain }, "*");
  clearTimeout(settling);
  settling = setTimeout(() => !leaving && frameEl() && settle(frameEl()), INTRO_MS);
}

/**
 * The frame is an ordinary, solid one again. Its page is whole by now, so nothing may be seen of
 * this: the cover goes in the same moment (fading, it would lie over Hexcore, which steps down
 * under it), and only once the page has drawn itself whole.
 */
function settle(frame) {
  clearTimeout(settling);
  let done = false;
  const solid = () => {
    if (done || leaving || !frame.isConnected) return;
    done = true;
    coverEl()?.remove();
    stayAhead(frame);
    frame.classList.remove("over", "up");
  };
  requestAnimationFrame(() => requestAnimationFrame(solid));
  // No frames are drawn out of sight.
  setTimeout(solid, 200);
}

/**
 * The client's loading screen lies above the frame's own place. Normally it is gone by now, but the
 * client can get stuck on it for good (a busy computer at its start): Hexcore stays above it then.
 */
function stayAhead(frame) {
  const stuck = loadingShows();
  frame.classList.toggle("ahead", stuck);
  if (stuck) setTimeout(() => frame.isConnected && stayAhead(frame), 1000);
}

// The client's own chat follows the conversation Hexcore opens and puts the cursor in its box,
// under Hexcore. While Hexcore covers the client, the cursor goes straight back.
let returned = [];
function keepFocus(e) {
  const frame = frameEl();
  // Typing in the client's own page, seen through Hexcore, is meant.
  if (!frame || !shown || pass || e.target === frame || frame.classList.contains("over")) return;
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
  restClient();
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

/** Longest the last sound rings on after the frame has gone from sight, in ms. */
const RING_MS = 1300;

/** The frame is no longer Hexcore's: unseen and out of the way at once, then taken off. */
function letGo() {
  const frame = frameEl();
  if (!frame) return;
  frame.className = "hexcore-gone";
  setTimeout(() => frame.remove(), RING_MS);
}

function gone() {
  if (!leaving || !frameEl()) return;
  letGo();
  send({ type: "left" });
}

function onViewMessage(e) {
  const frame = frameEl();
  if (!frame || e.source !== frame.contentWindow || e.data?.type !== "hexcore-view") return;
  if (e.data.state === "up") {
    frame.dataset.up = "1";
    // A page that has just come asked for no pass: one still open is an earlier page's, reloaded while it showed.
    closePass();
    // The page was reloaded (F5) after it had come, or on its way: it comes again.
    if (!leaving && (!frame.classList.contains("over") || frame.classList.contains("up"))) {
      frame.classList.add("over");
      start(frame.dataset.url);
    }
  }
  if (e.data.state === "begun") gather();
  if (e.data.state === "in" && !leaving) settle(frame);
  if (e.data.state === "left") gone();
}

/* ---- The way out ---- */

// One key puts Hexcore's view aside at once and brings it back (src/host/peek.ts tells which). Pressed in
// Hexcore, its page passes it on. A page that no longer answers hears no key: the keyboard is taken from it
// then, so the same key is heard here.
let peekKeys = "Ctrl+J";
let askedAt = 0;
let heardAt = 0;
/** This long without an answer, and the page is stuck, in ms. */
const STUCK_MS = 3000;

/** A press as src/lib/shortcut.ts writes it. */
function pressed(e) {
  if (e.altKey || e.metaKey) return "";
  const held = `${e.ctrlKey ? "Ctrl+" : ""}${e.shiftKey ? "Shift+" : ""}`;
  if (/^F([1-9]|1\d|2[0-4])$/.test(e.key)) return held + e.key;
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
  const letter = /^\p{L}$/u.test(e.key) ? e.key.toUpperCase().replace("İ", "I") : "";
  return e.ctrlKey && (digit || letter) ? held + (digit || letter) : "";
}

function togglePeek() {
  const frame = frameEl();
  if (!frame || leaving) return;
  if (pass) leavePass();
  shown = !shown;
  const button = buttonEl();
  if (button) button.textContent = "Hexcore";
  layout();
  if (shown) frame.focus({ preventScroll: true });
  else {
    frame.blur();
    window.focus();
  }
}

function onPeekKey(e) {
  if (!frameEl() || pressed(e) !== peekKeys) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!e.repeat) togglePeek();
}

function onPeekMessage(e) {
  if (!frameEl() || e.source !== frameEl().contentWindow || e.data?.type !== "hexcore-peek") return;
  heardAt = performance.now();
  if (typeof e.data.keys === "string") peekKeys = e.data.keys;
  if (e.data.toggle) togglePeek();
}

/** Asks the page once a second whether it is there; a stuck one gives up the keyboard. */
function heartbeat() {
  const frame = frameEl();
  const now = performance.now();
  // The computer slept, or the page is unseen: the clocks say nothing.
  if (!frame || !shown || document.visibilityState !== "visible" || now - askedAt > STUCK_MS) heardAt = now;
  askedAt = now;
  if (!frame) return;
  frame.contentWindow?.postMessage?.({ type: "hexcore-ping" }, "*");
  if (now - heardAt > STUCK_MS && document.activeElement === frame) {
    frame.blur();
    window.focus();
  }
}

/* ---- The client under Hexcore ---- */

// While Hexcore covers the client whole, the client's screens aren't drawn: they go on working under it, unseen.
// Their films went on being composed there, and parts of Hexcore over one place (all with their lower left
// corner near 398, 350 at 1280x720) came and went on every frame: honor cards, the friend list, and never
// outside the client. It spares the graphics card, too. What lies over Hexcore (Rose's windows) stays.
// Seen through as well as hidden (the style below): a part that says "visible" itself shows inside a hidden one.
/** The frame fades in for this long: the client shows through until then, in ms. */
const COVERED_MS = 400;
let coveredAt = 0;

/** Hexcore is a whole, solid layer: shown, not on its way in or out. */
const covers = (frame) => !!frame && shown && !leaving && !pass && !veiled && !["over", "hidden", "hexcore-gone"].some((c) => frame.classList.contains(c));

// At once when Hexcore steps aside, as the client must be there under it, and when the client adds a screen.
// The client copies or re-creates its page's elements: whatever stands there now is watched.
let watcher = null;
let watched = [];
function watchPage(frame) {
  const now = [frame, document.body];
  // The plugin runs before the page has a body.
  if (!document.body || now.every((el, i) => el === watched[i])) return;
  watcher ??= new MutationObserver(restClient);
  watcher.disconnect();
  watched = now;
  if (frame) watcher.observe(frame, { attributes: true, attributeFilter: ["class"] });
  watcher.observe(document.body, { childList: true });
}

/** What the client still draws while Hexcore covers it, for the log: names, places and films, no texts. An id stands in
 *  brackets: "div#id" looks like a Riot ID to a problem report, which would take it out (redact.rs). */
let screensTold = "";
let screensAt = -5000;
function tellScreens() {
  const now = performance.now();
  if (now - screensAt < 5000 || document.visibilityState !== "visible") return;
  const drawn = [];
  for (const el of [...document.documentElement.children, ...document.body.children]) {
    if (el === document.body || el === document.head || el.className?.includes?.("hexcore-") || el.hasAttribute("data-hexcore-under")) continue;
    const box = el.getBoundingClientRect();
    const films = el.querySelectorAll("video, canvas").length;
    const style = getComputedStyle(el);
    if (style.display === "none" || (!films && !(box.width && box.height))) continue;
    drawn.push({
      name: `${el.localName}${el.id ? `[${el.id}]` : ""}${typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/).join(".")}` : ""}`.slice(0, 80),
      z: style.zIndex,
      box: [box.left, box.top, box.right, box.bottom].map(Math.round),
      films,
    });
  }
  const told = JSON.stringify({ hidden: document.querySelectorAll("[data-hexcore-under]").length, drawn: drawn.slice(0, 12) });
  if (told === screensTold || ws?.readyState !== WebSocket.OPEN) return;
  screensTold = told;
  screensAt = now;
  send({ type: "screens-log", screens: told });
}

// Unseen, the client's looping films (the lights behind its menu, thirteen of them) and endless animations still cost
// about half a processor core and kept the graphics card drawing. They stand while Hexcore covers them and go on after.
// What ends by itself is left alone: the client waits for the end of some to go on. So is a film with sound.
const stilled = new Set();
const isLoop = (el) => el.loop && !el.paused && (el.muted || !el.webkitAudioDecodedByteCount);
function stillClient() {
  for (const film of document.querySelectorAll("[data-hexcore-under] video")) {
    if (!isLoop(film)) continue;
    film.pause();
    stilled.add(film);
  }
  for (const a of document.getAnimations()) {
    if (a.playState !== "running" || a.effect?.getTiming().iterations !== Infinity || !a.effect.target?.closest?.("[data-hexcore-under]")) continue;
    a.pause();
    stilled.add(a);
  }
}
function wakeClient() {
  for (const it of stilled) {
    try {
      if (it instanceof Animation) it.play();
      else if (it.isConnected) it.play().catch(() => undefined);
    } catch {
      // Its element is gone.
    }
  }
  stilled.clear();
}

function restClient() {
  const frame = frameEl();
  watchPage(frame);
  if (!covers(frame)) {
    coveredAt = 0;
    wakeClient();
    for (const el of document.querySelectorAll("[data-hexcore-under]")) el.removeAttribute("data-hexcore-under");
    return;
  }
  coveredAt ||= performance.now();
  if (performance.now() - coveredAt < COVERED_MS) return void setTimeout(restClient, COVERED_MS);
  const top = Number(getComputedStyle(frame).zIndex) || 0;
  for (const el of document.body.children) {
    if (el.className?.includes?.("hexcore-") || el.hasAttribute("data-hexcore-under")) continue;
    if ((Number(getComputedStyle(el).zIndex) || 0) < top) el.setAttribute("data-hexcore-under", "");
  }
  stillClient();
  tellScreens();
}

/** Shows the layer or the client, and the button only when the client shows. */
function layout() {
  const frame = frameEl();
  const button = buttonEl();
  const visible = !!frame && shown;
  if (frame) frame.classList.toggle("hidden", !shown);
  // The button only while Hexcore runs and its layer is put away: without Hexcore the client
  // looks as it always does.
  if (button) button.style.display = (visible && !pass?.wayBack) || !connected ? "none" : "";
  restClient();
}

// What Hexcore's UI asks of the client (its window buttons), sent through Hexcore.
function clientAction(action) {
  if (action === "hide") {
    shown = false;
    layout();
  } else if (action === "minimize") {
    fetch("/riotclient/ux-minimize", { method: "POST" }).catch(() => {});
  } else if (action && typeof action === "object" && action.type === "select-skin") {
    void selectSkinInClient(action);
  }
}

/** Rose makes locked skin tiles clickable in the client's own carousel. Use that same click so
 * the client updates its selection state and Rose sees the skin as the native UI does. */
async function selectSkinInClient(action) {
  const skinId = Number(action.skinId);
  const requestId = typeof action.requestId === "string" ? action.requestId : "";
  const result = (selectedSkinId, error, diagnostic) => send({ type: "skin-selection-result", requestId, skinId, selectedSkinId, error, diagnostic });
  if (!Number.isSafeInteger(skinId) || skinId <= 0 || !requestId) {
    result(null, "Invalid skin selection.");
    return;
  }
  // Confirm receipt before touching the DOM or waiting on LCU. This separates a stale/missing
  // Pengu plugin from a slow or rejected League selection.
  send({ type: "skin-selection-ack", requestId, skinId });
  const skinIdOf = (item) => {
    const nested = item.querySelector?.("[data-skin-id], [data-id]");
    for (const value of [
      item.dataset?.skinId,
      item.dataset?.id,
      item.getAttribute("data-skin-id"),
      item.getAttribute("data-id"),
      nested?.getAttribute("data-skin-id"),
      nested?.getAttribute("data-id"),
    ]) {
      const id = Number(value);
      if (Number.isSafeInteger(id) && id > 0) return id;
    }
    return null;
  };
  const findItem = () => {
    const card = [...document.querySelectorAll(".skin-selection-item, .thumbnail-wrapper")]
      .find((node) => skinIdOf(node) === skinId);
    if (card) return card;
    // Some League builds put the id on an inner node and use a different wrapper class.
    const idNode = [...document.querySelectorAll("[data-skin-id], [data-id]")]
      .find((node) => Number(node.getAttribute("data-skin-id") ?? node.getAttribute("data-id")) === skinId);
    return idNode?.closest(".skin-selection-item, .thumbnail-wrapper, button, [role='button']") ?? idNode;
  };
  // League mounts the skin carousel asynchronously after the champion locks. Rose's monitor
  // sees it shortly after the lock event, so allow that same render to finish before giving up.
  let item = findItem();
  for (let attempt = 0; !item && attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    item = findItem();
  }
  if (!item) {
    const candidates = [...document.querySelectorAll(".skin-selection-item, .thumbnail-wrapper, [data-skin-id], [data-id]")];
    console.warn("[Hexcore Bridge] skin tile not found", {
      requestedSkinId: skinId,
      path: location.pathname,
      candidateCount: candidates.length,
      candidates: candidates.slice(0, 30).map((node) => ({
        tag: node.tagName,
        className: typeof node.className === "string" ? node.className : "",
        skinId: node.getAttribute("data-skin-id"),
        id: node.getAttribute("data-id"),
      })),
    });
    const skinName = typeof action.skinName === "string" ? action.skinName.trim() : "";
    if (skinName && pinRoseSkinName(skinName)) {
      result(skinId, null, { mode: "rose-skin-monitor", path: location.pathname });
      return;
    }
    result(null, "The client skin tile was not found.", { path: location.pathname, candidateCount: candidates.length });
    return;
  }
  item.click();
  let selectedSkinId = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 400);
    const session = await fetch("/lol-champ-select/v1/session", { signal: controller.signal })
      .then((r) => r.ok ? r.json() : null)
      .catch(() => null)
      .finally(() => clearTimeout(deadline));
    const mine = session?.myTeam?.find((p) => p.cellId === session.localPlayerCellId);
    selectedSkinId = Number.isSafeInteger(Number(mine?.selectedSkinId)) ? Number(mine.selectedSkinId) : null;
    if (selectedSkinId === skinId) {
      result(selectedSkinId, null);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const skinName = typeof action.skinName === "string" ? action.skinName.trim() : "";
  if (skinName && pinRoseSkinName(skinName)) {
    result(skinId, null, { mode: "rose-skin-monitor", path: location.pathname });
    return;
  }
  result(selectedSkinId, "The client did not confirm the selected skin.");
}

/** Keep Rose 1.6.3's own 250 ms skin-name monitor on Hexcore's selected skin. */
function pinRoseSkinName(skinName) {
  const selectors = [".skin-name-text", ".skins-pane__skin-title", ".skin-name"];
  const labels = selectors.flatMap((selector) => [...document.querySelectorAll(selector)]);
  if (!labels.length) return false;

  clearInterval(roseSkinPinInterval);
  clearTimeout(roseSkinPinTimeout);
  const pin = () => {
    for (const selector of selectors) {
      for (const label of document.querySelectorAll(selector)) {
        if (label.textContent.trim() !== skinName) label.textContent = skinName;
      }
    }
  };
  pin();
  roseSkinPinInterval = setInterval(pin, 100);
  roseSkinPinTimeout = setTimeout(() => {
    clearInterval(roseSkinPinInterval);
    roseSkinPinInterval = 0;
    roseSkinPinTimeout = 0;
  }, 20000);
  return true;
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

/* ---- The client's own page through Hexcore ---- */

// The event pass is the client's own page. Hexcore's UI turns see-through over the page's place, and its frame
// is cut open there: what lies there is the client itself, with its clicks, wheel and films. Hexcore's top bar
// and friends stay around it, and so do its chat, menus and dialogs (`keep`), which the cut leaves out.
// What the client opens over its whole window (a film, a purchase, a reward) can't fit the opening: whatever
// lies over the client's own bars means one is up, however Riot names it, and Hexcore steps aside until it goes.
// Should Riot change the page so that it isn't known any more, Hexcore steps aside for it with a button to come back.
const HUB = "rcp-fe-lol-event-hub";
/** Longest wait for the client's page, in ms. */
const PASS_MS = 6000;
/** Longest wait for the page the client goes to instead, in ms. */
const NEXT_MS = 700;
/** The client is seen until Hexcore's own page has come over it, in ms (PassVeil.tsx). */
const VEIL_MS = 420;
/** Aside for this long, the way back shows too: the bars may have changed and only look covered, in ms. */
const ASIDE_MS = 5000;
/** Places outside the opening, as shares of the window: on the client's top bar and its friends. */
const BARS = [[0.3, 0.03], [0.62, 0.09], [0.93, 0.5], [0.93, 0.8]];
/** The client builds the page anew when it is asked for, in several goes: quiet for this long, it is whole, in ms. */
const QUIET_MS = 180;
/** It starts on that this long after it was asked, with the old page still there until then, in ms. */
const STARTS_MS = 450;
/** Longest wait for a page that never gets quiet, in ms. */
const RESTLESS_MS = 2500;
/** Hexcore's own background melts away over the client before the frame is cut open, in ms (index.css). */
const MELT_MS = 320;
let toNavigation = null;
/** The event the client's page stands on, as far as is known: its own tabs change it (init). */
let hubEvent = "";
let pass = null;
let veiled = 0;

const tellPass = (state, screen) => frameEl()?.contentWindow.postMessage({ type: "hexcore-pass", state, screen }, "*");

/** The client's elements at a place, the top one first, without Hexcore's own. */
const clientAt = (x, y) => document.elementsFromPoint(x * innerWidth, y * innerHeight).filter((e) => !e.closest('[class*="hexcore-"]') && e !== document.body && e !== document.documentElement);

/** The client's page on screen, by its name. */
const screenNow = () => [...document.querySelectorAll(".rcp-fe-viewport-main [data-screen-name]")].find((e) => e.offsetWidth > 0)?.dataset.screenName;

/** The client's event page is on screen and fills the opening. */
function hubShows([l, t, r, b]) {
  const hub = [...document.querySelectorAll(`[data-screen-name="${HUB}"]`)].find((e) => e.offsetWidth > 0)?.getBoundingClientRect();
  if (!hub) return false;
  const x = innerWidth * 0.03;
  const y = innerHeight * 0.03;
  return hub.left <= l * innerWidth + x && hub.top <= t * innerHeight + y && hub.right >= r * innerWidth - x && hub.bottom >= b * innerHeight - y;
}

/** What lies there is a window of the client's, not its page, its bars or its friends. */
function isWindow(top) {
  if (!top || top.closest(".rcp-fe-viewport-main, .rcp-fe-viewport-sidebar, .rcp-fe-viewport-persistent")) return false;
  // The top bar and the window's buttons are kept on the layer of the windows.
  const screen = top.closest("[data-screen-name]");
  return !screen || !(screen.dataset.screenName === "window-controls" || screen.querySelector("lol-uikit-navigation-item"));
}
const overBars = () => BARS.some(([x, y]) => isWindow(clientAt(x, y)[0]));

/** How far a page-sized window's round X reaches over the top bar, in px at 1280 x 720. */
const X_REACH = 24;

/** A page-sized window fits the opening, but for its round X on the top bar's edge: where that is, from left to right. */
function closeButton([l, t, r, b]) {
  if (!isWindow(clientAt((l + r) / 2, (t + b) / 2)[0])) return null;
  const px = 1 / 1280;
  let from = 0;
  let to = 0;
  for (let x = r - 6 * px; x > r - 120 * px; x -= 6 * px) {
    if (!isWindow(clientAt(x, t - 8 / 720)[0])) continue;
    to ||= x;
    from = x;
  }
  return to ? [Math.max(l, from - 14 * px), Math.min(r, to + 14 * px)] : null;
}

function cutFrame(hole, keep = []) {
  const frame = frameEl();
  if (!frame) return;
  let cut = "";
  if (hole) {
    const [l, t, r, b] = hole;
    const x = closeButton(hole);
    const up = t - X_REACH / 720;
    const notch = x ? [[x[0], t], [x[0], up], [x[1], up], [x[1], t]] : [];
    // Each kept place is a hole in the hole, and the way back to the corner undoes itself.
    const kept = keep.flatMap(([kl, kt, kr, kb]) => [[kl, kt], [kr, kt], [kr, kb], [kl, kb], [kl, kt], [0, 0]]);
    const path = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0], [l, t], ...notch, [r, t], [r, b], [l, b], [l, t], [0, 0], ...kept];
    cut = `polygon(evenodd, ${path.map((p) => p.map((n) => `${(n * 100).toFixed(4)}%`).join(" ")).join(", ")})`;
  }
  if (frame.style.clipPath !== cut) frame.style.clipPath = cut;
}

/** The pass goes; the client is still seen for a moment, until Hexcore's own page has come over it. */
function closePass() {
  if (!pass) return;
  clearInterval(pass.clock);
  pass.changes?.disconnect();
  pass = null;
  cutFrame(null);
  frameEl()?.classList.remove("aside");
  clearTimeout(veiled);
  veiled = setTimeout(() => {
    veiled = 0;
    if (pass) return;
    frameEl()?.classList.remove("through");
    restClient();
  }, VEIL_MS);
  layout();
}

function leavePass(screen) {
  closePass();
  tellPass("left", screen);
}

/** The client's page can't be shown through Hexcore: the client's own screens, and a button back. */
function giveWay() {
  const back = pass?.back;
  leavePass();
  shown = false;
  if (buttonEl() && back) buttonEl().textContent = back;
  layout();
}

function watchPass() {
  if (frameEl() !== pass.frame || !shown || leaving) return closePass();
  if (BUSY.includes(lastPhase)) return leavePass();
  const now = performance.now();
  if (!hubShows(pass.hole)) {
    if (!pass.open) return void (now - pass.asked > PASS_MS && giveWay());
    pass.goneAt ||= now;
    const next = screenNow();
    if (next !== HUB && (next || now - pass.goneAt > NEXT_MS)) leavePass(next);
    return;
  }
  pass.goneAt = 0;
  const aside = overBars();
  if (!aside) pass.asideAt = 0;
  else pass.asideAt ||= now;
  frameEl().classList.toggle("aside", aside);
  const wayBack = aside && now - pass.asideAt > ASIDE_MS;
  if (wayBack !== !!pass.wayBack) {
    pass.wayBack = wayBack;
    if (buttonEl()) buttonEl().textContent = pass.back;
    layout();
  }
  if (!pass.open) {
    const whole = !pass.changes || (now - pass.asked > STARTS_MS && now - pass.changedAt > QUIET_MS) || now - pass.asked > RESTLESS_MS;
    if (!whole) return;
    pass.changes?.disconnect();
    pass.open = true;
    pass.openAt = now;
    tellPass("open");
  }
  if (now - pass.openAt > MELT_MS) cutFrame(pass.hole, pass.keep);
}

function openPass(ask) {
  if (!ask) return closePass();
  if (pass?.eventId === ask.eventId) {
    Object.assign(pass, ask);
    if (pass.open && performance.now() - pass.openAt > MELT_MS) cutFrame(pass.hole, pass.keep);
    return;
  }
  if (pass) closePass();
  clearTimeout(veiled);
  pass = { ...ask, frame: frameEl(), open: false, asked: performance.now() };
  // Drawn again under Hexcore before it is seen.
  restClient();
  frameEl().classList.add("through");
  // Without the client's navigation the player opens the pass there.
  if (!toNavigation) return giveWay();
  pass.clock = setInterval(watchPass, 60);
  // It is there still from the last time: asked for again, the client would build it anew before the player's eyes.
  if (hubShows(ask.hole) && (ask.any || hubEvent === ask.eventId)) return watchPass();
  hubEvent = ask.eventId;
  pass.changedAt = 0;
  pass.changes = new MutationObserver((all) => {
    if (pass && all.some((m) => m.target instanceof Element && m.target.closest(`[data-screen-name="${HUB}"]`))) pass.changedAt = performance.now();
  });
  pass.changes.observe(document.body, { subtree: true, childList: true });
  toNavigation.setActive({ id: `${HUB}#${ask.eventId}` }, true, { eventId: ask.eventId });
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
  transition:opacity .25s;color-scheme:normal}
/* Over the client's own page: Hexcore's UI says itself where it is see-through. */
.hexcore-frame.through{background:transparent}
/* The client's own slip on ARAM: Mayhem's page: a name on two lines (Turkish) stood to the left. */
.summary-page-group-name{text-align:center}
/* See-through needs the same color scheme on both sides of the frame: it never changes, or the frame is drawn anew. */
.hexcore-frame.ahead{z-index:2147483001}
.hexcore-frame.over{z-index:2147483001;background:transparent;pointer-events:none}
.hexcore-frame.over.up{pointer-events:auto}
.hexcore-frame.hidden,.hexcore-frame.aside{opacity:0;pointer-events:none}
[data-hexcore-under]{visibility:hidden!important;opacity:0!important}
.hexcore-gone{position:fixed;inset:0;width:100%;height:100%;border:0;z-index:-1;opacity:0;pointer-events:none}
.hexcore-cover{position:fixed;inset:0;z-index:2147483000;transition:opacity .35s;
  background:radial-gradient(60% 60% at 50% 45%,#06264d 0%,#021327 45%,#010a13 100%) #010a13}
.hexcore-cover.out{opacity:0;pointer-events:none}
.hexcore-cover .mid{position:absolute;left:50%;top:43%;width:0;height:0;opacity:0;scale:.7;transition:opacity .7s,scale .9s cubic-bezier(.2,.8,.2,1)}
.hexcore-cover.on .mid{opacity:1;scale:1}
.hexcore-cover .mid i,.hexcore-cover .mid b{position:absolute;left:0;top:0;width:0;height:0;display:block}
.hexcore-cover svg{display:block;transform:translate(-50%,-50%)}
/* Two soft lights that drift behind everything. */
.hexcore-cover .aura{position:absolute;left:50%;top:43%;width:900px;height:700px;margin:-350px -450px;opacity:.75;
  background:radial-gradient(closest-side,rgba(22,110,190,.34),rgba(10,60,120,.12) 55%,transparent);animation:hexcore-drift 14s ease-in-out infinite alternate}
.hexcore-cover .warm{background:radial-gradient(closest-side,rgba(10,200,185,.13),transparent 80%);animation-duration:19s;animation-direction:alternate-reverse}
.hexcore-cover .mid .halo{width:420px;height:420px;margin:-210px;border-radius:50%;animation:hexcore-core 3.3s ease-in-out infinite;
  background:radial-gradient(circle,rgba(95,216,255,.3),rgba(22,99,199,.14) 42%,transparent 68%)}
.hexcore-cover .mid .core{width:110px;height:110px;margin:-55px;border-radius:50%;animation:hexcore-core 3.3s ease-in-out infinite;
  background:radial-gradient(circle,#fff 0%,#c9f5ff 9%,rgba(95,200,255,.6) 24%,rgba(47,140,255,.16) 48%,transparent 70%)}
.hexcore-cover .mid .face{opacity:.45;animation:hexcore-face 3.3s ease-in-out infinite}
.hexcore-cover .mid .lean{transform:rotate(-24deg) rotateX(68deg)}
.hexcore-cover .mid .other{transform:rotate(24deg) rotateX(68deg)}
.hexcore-cover .ring{animation:hexcore-turn 5.6s linear infinite}
.hexcore-cover .other .ring{animation-duration:7.4s;animation-direction:reverse}
.hexcore-cover .other .ring svg{transform:translate(-50%,-50%) scaleY(-1)}
.hexcore-cover .mid .dust{width:8px;height:8px;margin:-4px;border-radius:50%;opacity:0;background:radial-gradient(circle,#e6fbff 0 16%,rgba(127,228,255,.5) 34%,transparent 70%);
  animation:hexcore-dust 6s ease-in-out infinite}
/* The light that runs along the outer frame: a turning beam, seen only through the frame. */
.hexcore-cover .track{position:absolute;left:-134px;top:-134px;width:268px;height:268px;overflow:hidden;
  -webkit-mask:var(--hexcore-track) center/100% 100% no-repeat}
.hexcore-cover .mid .track i{left:50%;top:50%;width:400px;height:400px;margin:-200px;animation:hexcore-turn 4.4s linear infinite;
  background:conic-gradient(transparent 0 58%,rgba(95,216,255,.5) 84%,#eafcff 99%,transparent)}
.hexcore-cover p{position:absolute;left:0;right:0;top:calc(43% + 176px);margin:0;text-align:center;color:#c8aa6e;opacity:0;
  font:700 14px/20px "LoL Display",Georgia,serif;letter-spacing:.14em;transition:opacity .6s .25s}
.hexcore-cover.on.said p{opacity:1}
.hexcore-cover u{position:relative;display:block;width:220px;height:2px;margin:14px auto;overflow:hidden;background:#1e2d3d}
.hexcore-cover u i{position:absolute;inset:0;background:linear-gradient(90deg,transparent,#0ac8b9 40%,#cdfafa 60%,transparent);
  animation:hexcore-run 1.7s cubic-bezier(.45,.1,.55,.9) infinite}
.hexcore-cover small{display:block;color:#a09b8c;font:400 12px/16px "LoL Body",Arial,sans-serif;letter-spacing:.02em;opacity:0;transition:opacity .6s}
.hexcore-cover.long small{opacity:1}
/* The opening takes over: everything is drawn into the core, whose light it lights again. */
.hexcore-cover.go .mid{scale:.12;opacity:0;transition:scale .5s cubic-bezier(.5,0,.8,.4),opacity .2s .32s}
.hexcore-cover.on.said.go p{opacity:0;transition:opacity .2s}
@keyframes hexcore-core{0%,100%{opacity:.65;transform:scale(.9)}50%{opacity:1;transform:scale(1.04)}}
@keyframes hexcore-face{0%,60%,100%{opacity:.28}22%{opacity:1}}
@keyframes hexcore-drift{from{transform:translate(-90px,-30px)}to{transform:translate(90px,40px) scale(1.12)}}
@keyframes hexcore-turn{to{transform:rotate(360deg)}}
@keyframes hexcore-dust{0%{opacity:0;transform:translateY(26px)}35%{opacity:.75}100%{opacity:0;transform:translateY(-54px)}}
@keyframes hexcore-run{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.hexcore-cover i{animation:none!important}.hexcore-cover .track{display:none}}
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

/** The file alone: some of the client's pages (its chat) write the whole address of the same sound. */
const soundFile = (url) => String(url ?? "").replace(/^https?:\/\/127\.0\.0\.1:\d+(?=\/)/, "");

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
    const url = soundFile(this.get("url"));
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
  const track = drawing(134, `<path d="${hexagon(128)}" stroke="#fff" stroke-width="3"/>`).replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  const css = `:root{--hexcore-track:url("data:image/svg+xml,${encodeURIComponent(track)}")}${CSS}`;
  style.textContent = OWN_PENGU ? `${css}\n#pengu-root{display:none!important}` : css;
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
  window.addEventListener("message", onPeekMessage);
  window.addEventListener("keydown", onPeekKey, true);
  setInterval(heartbeat, 1000);
  window.addEventListener("message", (e) => {
    if (frameEl() && e.source === frameEl().contentWindow && e.data?.type === "hexcore-pass") openPass(e.data.ask);
  });
  document.addEventListener("click", (e) => e.target instanceof Element && e.target.closest(`.${HUB}-sub-nav`) && (hubEvent = ""), true);
  try {
    context.rcp?.postInit("rcp-fe-lol-navigation", (api) => {
      toNavigation = api;
    });
  } catch {
    /* no way to the client's pages: Hexcore says it couldn't open the pass */
  }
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
        if (pass) leavePass();
        shown = true;
        e.target.closest(".hexcore-btn").textContent = "Hexcore";
        layout();
      } else send({ type: "open" });
    },
    true,
  );
  setConnected(connected);
  // The client adds screens, and can put the frame anew: looked at now and then.
  // What the client opens under Hexcore meanwhile (its end of game screen, a window) rests at once, not at the next look.
  new MutationObserver(restClient).observe(document.body, { childList: true });
  setInterval(restClient, 1000);
  pageIsLoaded();
}
