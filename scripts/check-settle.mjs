// Does a menu jump into place when its opening animation ends (CLAUDE.md, invariant 15)?
// Opens the menus of the sample champion select in a hidden Chrome of its own, films the entrance
// and, at each window size, reports every box that moved after it appeared and how much the picture
// still changes once the fade is over. The dev app (or `pnpm dev`) must be running on port 1420.
//
//   node scripts/check-settle.mjs [name…]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
if (!CHROME) throw new Error("No Chrome or Edge found");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** How each menu is opened (page script), what has to stand there first (`before`), and the box to watch. */
const byLabel = (en, tr) => `[...document.querySelectorAll('button')].find(b=>['${en}','${tr}'].includes(b.getAttribute('aria-label')))`;
/** Clash's sample team, opened before the filming starts. */
const CLASH = `app('/src/features/clash/sample.ts').then(async(m)=>{m.startClashSample('team');await w(1200)})`;
const MENUS = [
  { name: "runes", open: `${byLabel("Edit runes", "Rünleri düzenle")}.click()`, box: "[role=dialog]" },
  { name: "recommended", open: `${byLabel("Recommended runes", "Önerilen rünler")}.click()`, box: "[role=dialog]" },
  { name: "spells", open: `document.querySelector('[data-spell-slot="1"]').click()`, box: "[data-pop]" },
  { name: "ward", open: `${byLabel("Ward skin", "Totem Görünümü")}.click()`, box: "[data-pop]" },
  { name: "chromas", open: `${byLabel("Chromas", "Renkler")}.click()`, box: "[data-pop]" },
  { name: "emoji", open: `app('/src/stores/chat.ts').then(async(m)=>{m.useChat.getState().show('sample@tr1');await w(400);document.querySelector('[data-sound=social] textarea').parentElement.parentElement.querySelector('button').click()})`, box: "[data-emoji]" },
  { name: "clash-identity", before: CLASH, open: `${byLabel("Team Identity", "Takım Kimliği")}.click()`, box: "[role=dialog]" },
  { name: "clash-invite", before: CLASH, open: `[...document.querySelectorAll('button')].find(b=>['Invite a player','Oyuncu davet et'].includes(b.textContent)).click()`, box: "[role=dialog]" },
  { name: "clash-ticket", before: CLASH, open: `document.querySelector('img[src*="/tickets/ticket-local"]').parentElement.click()`, box: "[role=menu]" },
  { name: "settings", open: `app('/src/stores/settingsDialog.ts').then(m=>m.openSettings())`, box: "[role=dialog]" },
];

// ——— Chrome over its debugging protocol ———
const profile = mkdtempSync(join(tmpdir(), "hexcore-settle-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars=false", "--window-size=1280,720", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const endpoint = await new Promise((ok, no) => {
  let text = "";
  chrome.stderr.on("data", (d) => {
    text += d;
    const m = text.match(/ws:\/\/[^\s]+/);
    if (m) ok(m[0]);
  });
  setTimeout(() => no(new Error("Chrome did not start")), 15000);
});
const port = new URL(endpoint).port;

async function openTab(url) {
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  const frames = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    } else if (m.method === "Page.screencastFrame") {
      frames.push({ at: m.params.metadata.timestamp * 1000, data: m.params.data });
      ws.send(JSON.stringify({ id: ++id, method: "Page.screencastFrameAck", params: { sessionId: m.params.sessionId } }));
    }
  };
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      const n = ++id;
      waiting.set(n, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression: `(async()=>{${expression}})()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, run, frames };
}

/** An 8-bit RGB(A) PNG's pixels. */
function decode(base64) {
  const png = Buffer.from(base64, "base64");
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const bpp = png[25] === 6 ? 4 : 3;
  const parts = [];
  for (let p = 8; p < png.length; ) {
    const size = png.readUInt32BE(p);
    if (png.toString("ascii", p + 4, p + 8) === "IDAT") parts.push(png.subarray(p + 8, p + 8 + size));
    p += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const row = width * bpp;
  const out = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= bpp ? out[y * row + x - bpp] : 0;
      const b = y ? out[(y - 1) * row + x] : 0;
      const c = y && x >= bpp ? out[(y - 1) * row + x - bpp] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + add;
    }
  }
  return { width, height, bpp, row, out };
}

/** The share of the box's pixels (in %) that differ visibly between two pictures, and where. */
function change(a, b, r) {
  let n = 0;
  let all = 0;
  const at = [1e9, 1e9, 0, 0];
  for (let y = Math.max(0, r.y); y < Math.min(a.height, r.y + r.h); y++)
    for (let x = Math.max(0, r.x); x < Math.min(a.width, r.x + r.w); x++) {
      all++;
      const i = y * a.row + x * a.bpp;
      if (Math.max(Math.abs(a.out[i] - b.out[i]), Math.abs(a.out[i + 1] - b.out[i + 1]), Math.abs(a.out[i + 2] - b.out[i + 2])) > 10) {
        n++;
        at[0] = Math.min(at[0], x - r.x);
        at[1] = Math.min(at[1], y - r.y);
        at[2] = Math.max(at[2], x - r.x);
        at[3] = Math.max(at[3], y - r.y);
      }
    }
  return { pct: +((n / Math.max(all, 1)) * 100).toFixed(2), at };
}

/** The page's own copy of a module: after a hot reload Vite serves it under another address. */
const APP = `const app = (path) => import(performance.getEntriesByType('resource').map((e) => e.name).filter((n) => new URL(n).pathname === path).pop() ?? path);`;

/** The sample draft, played to the last step (the skins, with everything enabled). */
const TO_FINAL = `
  ${APP}
  // Planning and the ban reveal wait out their timers: hurry those.
  const timeout = window.setTimeout;
  const w = (ms) => new Promise((r) => timeout(r, ms));
  window.setTimeout = (fn, ms, ...rest) => timeout(fn, ms > 2000 ? 300 : ms, ...rest);
  const c = await app('/src/stores/connection.ts');
  c.useConnection.setState({ status: { state: 'connected', port: 1, pid: 1, websocket: true, message: null } });
  const m = await app('/src/features/champselect/model.ts');
  await w(500);
  m.useSampleChampSelect.getState().start();
  (await app('/src/stores/navigation.ts')).useNav.getState().go('champselect');
  await w(1500);
  const press = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()) && !b.disabled)?.click();
  for (let i = 0; i < 40 && document.querySelectorAll('[data-tile]').length < 20; i++) await w(250);
  for (let i = 0; i < 40 && !${byLabel("Chromas", "Renkler")}; i++) {
    if (/Dizilimini|loadout/i.test(document.body.innerText)) {
      ${byLabel("Next", "Sonraki")}?.click();
      await w(350);
      continue;
    }
    [...document.querySelectorAll('[data-tile]')].filter((t) => t.ariaDisabled !== 'true')[8 + (i % 4)]?.click();
    await w(400);
    press(/^(Lock in|Kesinleştir|Ban|Hazır|Yasakla)$/i);
    await w(500);
    press(/^(Cancel|İptal)$/i);
  }
  window.setTimeout = timeout;
  return !!${byLabel("Chromas", "Renkler")};`;

/** Opens the menu and writes down where every box inside is, frame by frame. */
const film = (menu) => `
  ${APP}
  const w = (ms) => new Promise((r) => setTimeout(r, ms));
  const seen = new Map();
  const moves = [];
  const path = (el) => el.tagName.toLowerCase() + (el.getAttribute('aria-label') ? '[' + el.getAttribute('aria-label') + ']' : '') + ' "' + (el.textContent ?? '').trim().slice(0, 24) + '"';
  const t0 = performance.now();
  ${menu.open};
  let box;
  while (performance.now() - t0 < 1600) {
    await new Promise((r) => requestAnimationFrame(r));
    box = document.querySelector(${JSON.stringify(menu.box)});
    if (!box) continue;
    const now = performance.now() - t0;
    for (const el of [box, ...box.querySelectorAll('*')]) {
      const r = el.getBoundingClientRect();
      const was = seen.get(el);
      if (was && now - was.since > 50 && Math.max(Math.abs(r.x - was.x), Math.abs(r.y - was.y), Math.abs(r.width - was.width), Math.abs(r.height - was.height)) > 0.02 && moves.length < 12)
        moves.push(Math.round(now) + ' ms ' + path(el) + ' ' + [r.x - was.x, r.y - was.y, r.width - was.width, r.height - was.height].map((v) => +v.toFixed(2)).join(' '));
      seen.set(el, { x: r.x, y: r.y, width: r.width, height: r.height, since: was?.since ?? now });
    }
  }
  if (!box) return null;
  const r = box.getBoundingClientRect();
  const d = devicePixelRatio;
  return { rect: { x: r.x * d, y: r.y * d, w: r.width * d, h: r.height * d }, moves, start: performance.timeOrigin + t0 };`;

let bad = 0;
try {
  const jobs = (process.env.SCALES ?? "0.8,1,1.25").split(",").map(Number).map(async (scale) => {
    const lines = [];
    const tab = await openTab("http://localhost:1420/");
    await tab.send("Page.enable");
    await tab.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: scale, mobile: false });
    await tab.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await sleep(3500);
    if (!(await tab.run(TO_FINAL))) {
      bad++;
      const shot = join(tmpdir(), `hexcore-settle-stuck-${scale}.png`);
      writeFileSync(shot, Buffer.from((await tab.send("Page.captureScreenshot")).data, "base64"));
      return `Window ${1280 * scale}x${720 * scale}\n  the sample did not reach the skins, see ${shot}`;
    }
    await sleep(1200);
    for (const menu of MENUS.filter((m) => !only.length || only.includes(m.name))) {
      // Once unseen, so pictures come from the cache as they do in use.
      let result;
      for (let round = 0; round < 2; round++) {
        if (menu.before) await tab.run(`${APP} const w = (ms) => new Promise((r) => setTimeout(r, ms)); await ${menu.before};`);
        tab.frames.length = 0;
        if (round) await tab.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
        result = await tab.run(film(menu)).catch((e) => ({ error: e.message.split("\n")[0] }));
        if (round) await tab.send("Page.stopScreencast");
        const shut = "document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.body.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));document.querySelector('[role=dialog]')&&window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));";
        await tab.run(shut);
        await sleep(600);
        if (!result || result.error) break;
      }
      if (!result || result.error) {
        bad++;
        lines.push(`  ${menu.name}: did not open${result ? ` (${result.error})` : ""}`);
        continue;
      }
      const rect = { x: Math.floor(result.rect.x), y: Math.floor(result.rect.y), w: Math.ceil(result.rect.w), h: Math.ceil(result.rect.h) };
      const shots = tab.frames.filter((f) => f.at >= result.start - 5 && f.at < result.start + 1500).map((f) => ({ ms: f.at - result.start, data: f.data, img: decode(f.data) }));
      const fit = shots[0] ? shots[0].img.width / (1280 * scale) : 1;
      const r = { x: Math.round(rect.x * fit), y: Math.round(rect.y * fit), w: Math.round(rect.w * fit), h: Math.round(rect.h * fit) };
      const steps = shots.slice(1).map((s, i) => ({ ms: Math.round(s.ms), i, ...change(shots[i].img, s.img, r) })).filter((s) => s.pct > 0.02);
      // A menu fades in where it stands: no box may ever move, and once the fade is over nothing may change.
      const jump = steps.find((s) => s.ms > steps[0].ms + 300 && s.pct > 1);
      if (jump || result.moves.length) bad++;
      const whole = [result.rect.x, result.rect.y].every((v) => Math.abs(v - Math.round(v)) < 0.02);
      if (!whole) bad++;
      lines.push(`  ${jump ? "JUMP " : "ok   "}${menu.name}${whole ? "" : `  NOT ON WHOLE PIXELS (${result.rect.x.toFixed(2)}, ${result.rect.y.toFixed(2)})`}  frames ${shots.length}, last steps: ${steps.slice(-7).map((s) => `${s.ms}ms ${s.pct}%`).join(", ")}`);
      if (jump) {
        const files = [jump.i, jump.i + 1].map((i, n) => {
          const file = join(tmpdir(), `hexcore-settle-${menu.name}-${scale}-${n ? "after" : "before"}.png`);
          writeFileSync(file, Buffer.from(shots[i].data, "base64"));
          return file;
        });
        lines.push(`       ${jump.ms} ms, inside ${jump.at.join(" ")} of the box: ${files.join(" ")}`);
      }
      result.moves.forEach((m) => lines.push(`       moved: ${m}`));
    }
    return `Window ${1280 * scale}x${720 * scale}\n${lines.join("\n")}`;
  });
  for (const text of await Promise.all(jobs)) console.log(text);
} finally {
  chrome.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(bad ? `${bad} problem(s)` : "Every menu settles in place.");
process.exit(bad ? 1 : 0);
