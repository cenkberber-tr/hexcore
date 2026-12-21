// The client's browser stops drawing parts of a page whose layers need too much memory
// (src-tauri/src/drawing.rs notices). Everything is then taken off the screen for a moment, which
// frees it all, and drawn again; if that wasn't enough, the page is loaded again. What was on
// screen goes into Hexcore's log, so the cause can be found.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useNav } from "@/stores/navigation";
import { CLIENT_HOST } from "./clientHost";

/** Full again this soon after a redraw: the page itself holds too much. */
const SOON_MS = 12_000;
/** Never loaded again more often than this. */
const RELOAD_MS = 180_000;
const RELOADED_AT = "hexcore-draw-reload";

/** What takes the most room: how many of each kind there are, and the large layers by name. */
function onScreen(): string {
  const screen = window.innerWidth * window.innerHeight;
  const large: string[] = [];
  let layers = 0;
  const all = document.querySelectorAll<HTMLElement>("body *");
  for (const el of all) {
    const s = getComputedStyle(el);
    if (s.willChange === "auto" && s.transform === "none" && s.opacity === "1" && s.filter === "none" && !(el instanceof HTMLVideoElement)) continue;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    layers++;
    if (box.width * box.height > screen / 2) large.push(`${el.tagName.toLowerCase()} ${Math.round(box.width)}x${Math.round(box.height)} ${String(el.getAttribute("class") ?? "").slice(0, 50)}`);
  }
  const count = (tag: string) => document.getElementsByTagName(tag).length;
  return [
    `page ${useNav.getState().page}`,
    `up ${Math.round(performance.now() / 1000)} s`,
    `${window.innerWidth}x${window.innerHeight} at ${window.devicePixelRatio}`,
    `${all.length} elements, ${layers} layers, ${large.length} large, ${count("video")} videos, ${count("canvas")} canvases, ${document.getAnimations().length} animations`,
    ...large.slice(0, 12),
  ].join("; ");
}

function redraw() {
  const style = document.documentElement.style;
  // Off the screen, a text box loses the cursor.
  const typing = document.activeElement;
  let away = true;
  const back = () => {
    if (!away) return;
    away = false;
    style.removeProperty("display");
    if (typing instanceof HTMLElement && typing !== document.body) typing.focus({ preventScroll: true });
  };
  style.display = "none";
  requestAnimationFrame(() => requestAnimationFrame(back));
  // Frames may be held back: it must never stay away.
  setTimeout(back, 150);
}

export function watchDrawing() {
  if (!CLIENT_HOST) return;
  let last = -Infinity;
  void listen("client://draw-full", () => {
    const now = performance.now();
    const again = now - last < SOON_MS;
    if (!again) void invoke("client_draw_report", { report: onScreen() }).catch(() => undefined);
    last = now;
    const reloaded = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
    if (again && Date.now() - reloaded > RELOAD_MS) {
      sessionStorage.setItem(RELOADED_AT, String(Date.now()));
      window.location.reload();
    } else if (!again) redraw();
  }).catch(() => undefined);
}
