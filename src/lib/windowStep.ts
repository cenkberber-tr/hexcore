// Ctrl+Up and Ctrl+Down: Hexcore one size larger or smaller. In its own window that is Hexcore's Window
// size; inside the client it is the client's, as its Settings › General changes it.
import { invoke } from "@tauri-apps/api/core";
import { CLIENT_HOST } from "@/host/clientHost";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { useSettings, type WindowSize } from "@/stores/settings";
import { t } from "@/i18n";

/** Where the client keeps its window's size: ZoomScale, over 1280×720. */
const VIDEO = "/lol-settings/v1/local/video";

interface Size {
  size: WindowSize;
  /** False when it is larger than this screen. */
  fits: boolean;
}

const scaleOf = (size: string) => Number(size.split("x")[0]) / 1280;

/** The next size up or down from a scale (the client's can lie between ours), or null at the end. */
export function nextSize(sizes: Size[], scale: number, step: 1 | -1): WindowSize | null {
  const way = sizes.filter((s) => s.fits && (scaleOf(s.size) - scale) * step > 0.001);
  way.sort((a, b) => (scaleOf(a.size) - scaleOf(b.size)) * step);
  return way[0]?.size ?? null;
}

/** The press this is, or null. Not with Shift or Alt, and not while it is held down. */
export function sizeStep(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">): 1 | -1 | null {
  if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return null;
  return e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : null;
}

/** Hexcore's own window at a size. It falls back to a smaller one that fits the screen: what was used is kept. */
export async function setOwnWindowSize(size: WindowSize) {
  try {
    const used = isTauri() ? await invoke<WindowSize>("window_set_size", { size }) : size;
    useSettings.getState().set("windowSize", used);
  } catch (e) {
    notify.error(t("Could not change the window size"), errorMessage(e));
  }
}

async function step(by: 1 | -1) {
  const sizes = await invoke<Size[]>("window_sizes");
  if (!CLIENT_HOST) {
    const next = nextSize(sizes, scaleOf(useSettings.getState().windowSize), by);
    if (next) await setOwnWindowSize(next);
    return;
  }
  const now = await lcu.get<{ data?: { ZoomScale?: number } | null }>(VIDEO);
  const next = nextSize(sizes, now?.data?.ZoomScale ?? 1, by);
  if (next) await lcu.patch(VIDEO, { schemaVersion: 1, data: { ZoomScale: scaleOf(next) } });
}

let last: Promise<void> = Promise.resolve();

/** One after the other: a second press counts from where the first one went. */
export function stepWindowSize(by: 1 | -1) {
  if (!isTauri()) return;
  last = last.then(() => step(by)).catch((e) => void notify.error(t("Could not change the window size"), errorMessage(e)));
}
