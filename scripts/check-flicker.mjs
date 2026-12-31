// Does any part of Hexcore flicker inside the client: go black or missing for a frame and come back?
// The client's browser (Chromium 108) does it where ours doesn't, and a screenshot over the debugging port draws
// everything anew and never shows it: so the client's window is filmed as it stands on the screen.
//
// Opens every page and sample screen in turn, in the hardest case known (a colour theme, a moving background, the
// Play button lit), films each and lists the ones that flicker. First it brings the flicker about on purpose, with
// the filter that caused it in 0.4.0: if that isn't seen, the check is worth nothing and says so.
//
//   node scripts/check-flicker.mjs [screen…] [--seconds=3] [--pictures=folder]
//
// With --pictures the worst place of each such screen is kept: the frame before, the frame itself and the one after.
// They show your client as it was, names included.
//
// Needs: the client open with Hexcore in it (the dev app or a release), its window in
// front and left alone meanwhile, ffmpeg, and Pengu's debugging port: "RemoteDebuggingPort=9555" in the file
// %LOCALAPPDATA%\Hexcore\data\pengu\config, read when the client starts. Changes no setting, sends nothing to
// anyone, joins no queue. Ends with 0 when all is clean, 1 when something flickers, 2 when it couldn't tell.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const PORT = 9555;
const THEME = "#a11a1a";
const FPS = 30;
const COLS = 160;
const ROWS = 90;
const CELLS = COLS * ROWS;
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--"));
const SECONDS = Number(args.find((a) => a.startsWith("--seconds="))?.slice(10) ?? 3);
const PICTURES = args.find((a) => a.startsWith("--pictures="))?.slice(11);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class CannotTell extends Error {}

// ——— The page, over the debugging port ———
async function connect() {
  const list = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => null);
  if (!list) throw new CannotTell(`No client with the debugging port ${PORT} open`);
  const view = list.find((x) => x.webSocketDebuggerUrl && x.type === "iframe" && x.url.includes("host=client"));
  if (!view) throw new CannotTell("Hexcore isn't in the client");
  const ws = new WebSocket(view.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  const run = (js) =>
    new Promise((ok, no) => {
      const n = ++id;
      const late = setTimeout(() => no(new Error("no answer from the page")), 20_000);
      waiting.set(n, (m) => {
        clearTimeout(late);
        const wrong = m.error ?? m.result?.exceptionDetails;
        if (wrong) no(new Error(wrong.exception?.description ?? wrong.message ?? wrong.text));
        else ok(m.result.result.value);
      });
      ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true } }));
    });
  return { run, close: () => ws.close() };
}

/** In a release the hook comes with the developer tools; without them its file is found in the bundle and loaded, which changes no setting. */
const HOOK = `
  if (!document.querySelector('.top-nav')) return false;
  for (const s of window.hexcoreCheck ? [] : document.querySelectorAll('script[src], link[rel=modulepreload]')) {
    const url = s.src || s.href;
    const name = new URL(url).origin === location.origin && /screenCheck-[\\w-]+\\.js/.exec(await fetch(url).then((r) => r.text()))?.[0];
    if (name) { await import(new URL(name, new URL('/assets/', location.origin)).href); break; }
    // The app itself is loaded by the entry (main.tsx).
    for (const e of performance.getEntriesByType('resource')) {
      if (!/\\/assets\\/boot-[\\w-]+\\.js$/.test(e.name)) continue;
      const inside = /screenCheck-[\\w-]+\\.js/.exec(await fetch(e.name).then((r) => r.text()))?.[0];
      if (inside) await import(new URL(inside, new URL('/assets/', location.origin)).href);
    }
    if (window.hexcoreCheck) break;
  }
  return !!window.hexcoreCheck;`;
/** The view, once its page is up and has the hook of src/shell/screenCheck.ts. */
async function view() {
  for (let i = 0; i < 40; i++) {
    const v = await connect().catch((e) => (i < 39 ? null : Promise.reject(e)));
    if (v) {
      if (await v.run(HOOK).catch(() => false)) return v;
      v.close();
    }
    await sleep(500);
  }
  throw new CannotTell("Hexcore's page isn't up, or has no check in it (0.4.1 and later have)");
}

const dir = mkdtempSync(join(tmpdir(), "hexcore-flicker-"));
const FILM = join(dir, "film.mkv");

// ——— The window: its place, and whether anything lies over it ———
const helper = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `
Add-Type @'
using System;using System.Runtime.InteropServices;
public class Win{ [StructLayout(LayoutKind.Sequential)] public struct R{public int L,T,Rt,B;} [StructLayout(LayoutKind.Sequential)] public struct P{public int X,Y;}
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c,string t);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out R r);
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h,uint f);
public static string Look(){ var h=FindWindow("RCLIENT",null); if(h==IntPtr.Zero) return "none"; R r; GetWindowRect(h,out r); int w=r.Rt-r.L,g=r.B-r.T; bool top=w>0;
 for(int y=1;y<10;y+=2) for(int x=1;x<10;x+=2){ var p=new P{X=r.L+w*x/10,Y=r.T+g*y/10}; if(GetAncestor(WindowFromPoint(p),2)!=h) top=false; } return r.L+" "+r.T+" "+w+" "+g+" "+(top?1:0); } }
'@
[void][Win]::SetProcessDPIAware()
while($null -ne [Console]::In.ReadLine()){ [Console]::Out.WriteLine([Win]::Look()) }`], { stdio: ["pipe", "pipe", "inherit"] });
const answers = createInterface({ input: helper.stdout })[Symbol.asyncIterator]();
async function clientWindow() {
  helper.stdin.write("\n");
  const said = (await answers.next()).value;
  if (!said || said === "none") throw new CannotTell("The client's window isn't there");
  const [left, top, width, height, front] = said.split(" ").map(Number);
  return { left, top, width, height, front: front === 1 };
}

/** The window filmed as it stands on the screen: grey, one value for each cell and frame. Null: something lay over it. */
async function film(seconds) {
  const at = await clientWindow();
  if (!at.front) return null;
  const cam = spawn("ffmpeg", ["-v", "error", "-f", "gdigrab", "-framerate", String(FPS), "-draw_mouse", "0", "-offset_x", String(at.left), "-offset_y", String(at.top), "-video_size", `${at.width & ~1}x${at.height & ~1}`, "-t", String(seconds), "-i", "desktop", "-c:v", "libx264", "-qp", "0", "-preset", "ultrafast", "-y", FILM], { stdio: ["ignore", "ignore", "inherit"] });
  await new Promise((ok, no) => (cam.on("close", ok), cam.on("error", () => no(new CannotTell("ffmpeg isn't installed")))));
  const after = await clientWindow();
  if (!after.front || after.left !== at.left || after.top !== at.top) return null;
  return execFileSync("ffmpeg", ["-v", "error", "-i", FILM, "-vf", `format=gray,scale=${COLS}:${ROWS}:flags=area`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 30 });
}

// ——— What flickers ———
/** At least this many cells (10 px each at 1600×900), so that a light that blinks by itself doesn't count. */
const MIN_CELLS = 24;
/** Gone for this many frames at most. */
const MAX_GONE = 4;
/** The frames in which a part went black, or away and back again, and where. */
function flickers(pixels, films = []) {
  // Films with scenes of their own cut and flash: under them only what goes black counts.
  const inFilm = (c) => films.some(([l, t, r, b]) => (c % COLS) / COLS >= l - 0.01 && (c % COLS) / COLS <= r && Math.floor(c / COLS) / ROWS >= t - 0.01 && Math.floor(c / COLS) / ROWS <= b);
  const own = Array.from({ length: CELLS }, (_, c) => inFilm(c));
  const frames = Math.floor(pixels.length / CELLS);
  const at = (f, c) => pixels[f * CELLS + c];
  const bad = [];
  for (let f = 1; f < frames - 1; f++) {
    const cells = [];
    let changed = 0;
    for (let c = 0; c < CELLS; c++) {
      const before = at(f - 1, c);
      const now = at(f, c);
      if (Math.abs(now - before) < 9 || (own[c] && now > 1)) continue;
      changed++;
      for (let g = 1; g <= MAX_GONE && f + g < frames; g++) {
        if (Math.abs(at(f + g, c) - before) > 2) continue;
        cells.push(c);
        break;
      }
    }
    // Most of it comes back: where a slide gives way to the next, only a few places happen to.
    if (cells.length < MIN_CELLS || cells.length < changed / 2) continue;
    const xs = cells.map((c) => c % COLS);
    const ys = cells.map((c) => Math.floor(c / COLS));
    const black = cells.filter((c) => at(f, c) <= 1).length;
    bad.push({ f, cells: cells.length, black, box: [Math.min(...xs) / COLS, Math.min(...ys) / ROWS, (Math.max(...xs) + 1) / COLS, (Math.max(...ys) + 1) / ROWS] });
  }
  return { frames, bad };
}
const place = ([l, t, r, b]) => `x ${Math.round(l * 1280)}–${Math.round(r * 1280)}, y ${Math.round(t * 720)}–${Math.round(b * 720)}`;

/** Keeps the frames before, at and after a flicker, side by side. */
function keep(name, { f }) {
  if (!PICTURES) return;
  mkdirSync(PICTURES, { recursive: true });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", FILM, "-vf", `select=between(n\\,${f - 1}\\,${f + 1}),scale=640:-1,tile=3x1`, "-frames:v", "1", join(PICTURES, `${name.replace(/[^\w-]+/g, "-")}.png`)]);
}

// ——— The hardest case ———
/** A moving picture of dark, quiet colours: its own motion must not look like a flicker. */
function movingPicture() {
  const file = join(dir, "moving.gif");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=640x360:r=25:d=2,format=gray,geq=lum='50+4*sin(2*PI*(X/160+N/50))*cos(2*PI*(Y/120-N/50))',split[a][b];[a]palettegen=max_colors=16[p];[b][p]paletteuse=dither=none", "-loop", "0", file]);
  return `data:image/gif;base64,${readFileSync(file).toString("base64")}`;
}
const PREPARE = (picture) => `
  const c = window.hexcoreCheck; c.theme(${JSON.stringify(THEME)});
  // The player's own moving background, on the screens that draw it themselves too.
  for (const img of document.querySelectorAll('img[src*="127.0.0.1:47311/own/"]')) img.src = ${JSON.stringify(picture)};
  const stage = document.querySelector('.behind-pages');
  if (stage && !document.getElementById('check-moving')) {
    const img = document.createElement('img'); img.id = 'check-moving'; img.src = ${JSON.stringify(picture)};
    img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover'; stage.append(img);
  }`;
/** Where the larger films with scenes of their own are (the client's effects are small or keep one light). */
const FILMS = `return [...document.querySelectorAll('video')].filter((x) => !x.paused).map((x) => x.getBoundingClientRect()).filter((b) => b.width * b.height > innerWidth * innerHeight * 0.12).map((b) => [b.left / innerWidth, b.top / innerHeight, b.right / innerWidth, b.bottom / innerHeight]);`;
/** The pointer over the Play button, as far as the page can tell. */
const LIGHT = `document.querySelector('.top-nav [data-sound=none].group')?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }));`;

let v;
let home;
let code = 0;
try {
  v = await view();
  const phase = await v.run("return window.hexcoreCheck.phase()").catch(() => "None");
  if (!["None", "Lobby", "EndOfGame"].includes(phase)) throw new CannotTell(`The client is busy (${phase}): try again when it is free`);
  home = await v.run("return window.hexcoreCheck.page()");
  const picture = movingPicture();
  const { pages, samples } = await v.run("const { pages, samples } = window.hexcoreCheck; return { pages, samples }");
  const names = [...pages, ...samples].filter((n) => !only.length || only.includes(n));
  if (!names.length) throw new CannotTell(`No such screen. There are: ${[...pages, ...samples].join(", ")}`);

  /** Films until nothing lies over the window; null after three goes. */
  const look = async (seconds) => {
    for (let i = 0; i < 3; i++) {
      const pixels = await film(seconds);
      if (pixels) return flickers(pixels, await v.run(FILMS));
      await sleep(1500);
    }
    return null;
  };

  await v.run(PREPARE(picture));
  await v.run("return window.hexcoreCheck.open('patch-summary')");
  await sleep(2000);
  // Said on the screen, or whoever looks on takes it for the real thing.
  await v.run(`const d = document.createElement('div'); d.id = 'check-says'; d.textContent = ${JSON.stringify("Titreme taraması: bu birkaç saniyelik titreme bilerek yapılıyor")};
    d.style.cssText = 'position:fixed;left:50%;top:330px;transform:translateX(-50%);z-index:300;padding:14px 22px;background:#010a13;border:1px solid #c8aa6e;color:#f0e6d2;font-size:16px;white-space:nowrap;pointer-events:none'; document.body.append(d);`);
  await v.run("const s = new CSSStyleSheet(); s.replaceSync('video { filter: url(#theme-art) !important }'); window.checkSheet = s; document.adoptedStyleSheets = [...document.adoptedStyleSheets, s];" + LIGHT);
  await sleep(800);
  const known = await look(4);
  await v.run("document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== window.checkSheet); document.getElementById('check-says')?.remove()");
  if (!known) throw new CannotTell("Something lies over the client's window");
  if (!known.bad.length) throw new CannotTell("The flicker brought about on purpose wasn't seen: this computer can't tell");
  console.log(`On purpose, with the old filter: ${known.bad.length} of ${known.frames} frames flicker, so it would be seen.\n`);

  const found = [];
  const once = [];
  const missed = [];
  for (const name of names) {
    await v.run(PREPARE(picture));
    await v.run(`return window.hexcoreCheck.open(${JSON.stringify(name)})`);
    await sleep(1200);
    await v.run(PREPARE(picture));
    await sleep(1000);
    await v.run(LIGHT);
    await sleep(500);
    let seen = await look(SECONDS);
    // A flicker goes on; a slide that changes or a light that flashes is there once.
    if (seen?.bad.length) {
      const again = await look(SECONDS);
      if (again && !again.bad.length) once.push(`${name} (${place(seen.bad[0].box)})`);
      seen = again;
    }
    if (!seen) missed.push(name);
    else if (seen.bad.length) found.push(name);
    const worst = seen?.bad.reduce((a, b) => (b.cells > a.cells ? b : a), seen.bad[0] ?? null);
    if (worst) keep(name, worst);
    console.log(`${!seen ? "?" : worst ? "✗" : "✓"} ${name}${!seen ? ": something lay over the window" : worst ? `: ${seen.bad.length} of ${seen.frames} frames, worst at ${place(worst.box)}${worst.black ? ", black" : ""}` : ""}`);
    if (samples.includes(name)) {
      await v.run("setTimeout(() => location.reload(), 50)");
      v.close();
      await sleep(1500);
      v = await view();
      await sleep(800);
    }
  }
  if (found.length) code = 1;
  else if (missed.length) code = 2;
  console.log(`\n${names.length - found.length - missed.length} of ${names.length} screens are clean.${once.length ? ` Something changed for a moment, but not again: ${once.join("; ")}.` : ""}${found.length ? ` Flickering: ${found.join(", ")}.` : ""}${missed.length ? ` Not seen: ${missed.join(", ")}.` : ""}`);
} catch (e) {
  code = 2;
  console.error(e instanceof CannotTell ? e.message : e);
} finally {
  // As it was: the try's colour goes with the page, the page opened before comes back.
  await v
    ?.run(`document.getElementById('check-moving')?.remove(); document.getElementById('check-says')?.remove(); window.hexcoreCheck?.theme(null); document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== window.checkSheet);
      document.querySelector('.top-nav [data-sound=none].group')?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));${home ? `await window.hexcoreCheck?.open(${JSON.stringify(home)})` : ""}`)
    .catch(() => undefined);
  helper.kill();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
