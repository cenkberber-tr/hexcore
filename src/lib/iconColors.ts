// The main colour of each summoner icon and skin, for sorting and filtering their galleries by
// colour. A picture is read once (drawn 24 px small on a canvas) and its colour kept in
// localStorage, so only those never seen before are read again. Reading runs a few at a time, only
// while a colour sort or filter is on. Skins' colours come with the app (src/data/skinColors.json,
// made by scripts/skin-colors.py, which must find them as dominantColor does): only newer skins are
// read here.
import { useEffect } from "react";
import { create } from "zustand";

/** Hue in degrees, saturation and brightness in percent. */
export type Hsv = [h: number, s: number, v: number];

export const COLOR_FAMILIES = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink", "white", "grey", "black"] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];

/** A swatch for each family, as shown on the filter. */
export const FAMILY_SWATCH: Record<ColorFamily, string> = {
  red: "#d23c3c",
  orange: "#e8862a",
  yellow: "#e6c93a",
  green: "#3fae4d",
  cyan: "#2fb8c4",
  blue: "#3a6fd8",
  purple: "#8a4fd0",
  pink: "#d85aa8",
  white: "#e8e4da",
  grey: "#7c7f86",
  black: "#15171b",
};

export function familyOf([h, s, v]: Hsv): ColorFamily {
  if (v < 22) return "black";
  if (s < 18) return v > 72 ? "white" : v < 38 ? "black" : "grey";
  if (h < 14 || h >= 345) return "red";
  if (h < 40) return "orange";
  if (h < 68) return "yellow";
  if (h < 160) return "green";
  if (h < 196) return "cyan";
  if (h < 255) return "blue";
  if (h < 290) return "purple";
  return "pink";
}

/** Sort key: by family in rainbow order, then hue, then light to dark. */
export function colorSortKey(c: Hsv): number {
  const f = COLOR_FAMILIES.indexOf(familyOf(c));
  return f * 1_000_000 + Math.round(c[0]) * 1000 + (100 - c[2]);
}

export function toHsv(r: number, g: number, b: number): Hsv {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, max === 0 ? 0 : (d / max) * 100, (max / 255) * 100];
}

/**
 * The colour a person would call the icon's: hues are counted in 24 bins weighted by how
 * colourful and bright each pixel is; the strongest bin wins unless the icon is mostly grey.
 */
export function dominantColor(pixels: Uint8ClampedArray): Hsv {
  const bins = new Float64Array(24);
  const hueSum = new Float64Array(24);
  let weight = 0;
  let sSum = 0;
  let vSum = 0;
  let n = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const [h, s, v] = toHsv(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    n++;
    sSum += s;
    vSum += v;
    const w = (s / 100) * (v / 100);
    if (s < 15 || v < 15) continue;
    const bin = Math.floor(h / 15) % 24;
    bins[bin]! += w;
    hueSum[bin]! += h * w;
    weight += w;
  }
  if (!n) return [0, 0, 0];
  const s = sSum / n;
  const v = vSum / n;
  let best = 0;
  // A bin and its two neighbours, so a hue on a bin's edge isn't split in two.
  let bestScore = -1;
  for (let b = 0; b < 24; b++) {
    const score = bins[b]! + 0.5 * (bins[(b + 23) % 24]! + bins[(b + 1) % 24]!);
    if (score > bestScore) (bestScore = score), (best = b);
  }
  // Mostly grey: little colour weight against the number of pixels.
  if (weight / n < 0.08 || s < 16) return [0, Math.round(Math.min(s, 15)), Math.round(v)];
  const h = bins[best]! > 0 ? hueSum[best]! / bins[best]! : best * 15 + 7.5;
  return [Math.round(h), Math.round(Math.max(s, 20)), Math.round(v)];
}

interface ColorState {
  colors: Record<number, Hsv>;
  /** Pictures that couldn't be read (left out of colour filters). */
  failed: Set<number>;
  /** The colours that come with the app are here (or there are none). */
  ready: boolean;
}

const SIZE = 24;
const PARALLEL = 16;
let canvas: HTMLCanvasElement | null = null;

function read(url: string): Promise<Hsv | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      try {
        canvas ??= document.createElement("canvas");
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.clearRect(0, 0, SIZE, SIZE);
        ctx.drawImage(img, 0, 0, SIZE, SIZE);
        // The outer ring of pixels is often a frame or a dark edge: read the middle.
        resolve(dominantColor(ctx.getImageData(3, 3, SIZE - 6, SIZE - 6).data));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** One kind of picture: its colours known so far, under `key`, and the hook that reads the missing. */
function colorBook(key: string, shipped?: () => Promise<Record<number, Hsv>>) {
  let own: Record<number, Hsv> = {};
  try {
    own = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<number, Hsv>;
  } catch {
    /* nothing kept */
  }
  const useBook = create<ColorState>(() => ({ colors: own, failed: new Set(), ready: !shipped }));
  let asked = false;
  function open() {
    if (asked || !shipped) return;
    asked = true;
    void shipped()
      .then((known) => useBook.setState((s) => ({ colors: { ...known, ...s.colors }, ready: true })))
      .catch(() => useBook.setState({ ready: true }));
  }

  let saveTimer: number | undefined;
  function save() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(own));
      } catch {
        /* storage full: the colours are read again next time */
      }
    }, 800);
  }

  const queue: { id: number; url: string }[] = [];
  const queued = new Set<number>();
  let running = 0;
  // Results go to the store a batch at a time: each update sorts the whole gallery again.
  let found: Record<number, Hsv> = {};
  let lost: number[] = [];
  let flushTimer: number | undefined;
  function flush() {
    flushTimer = undefined;
    const colors = found;
    const failed = lost;
    found = {};
    lost = [];
    own = { ...own, ...colors };
    useBook.setState((s) => ({ colors: { ...s.colors, ...colors }, failed: failed.length ? new Set([...s.failed, ...failed]) : s.failed }));
    save();
  }
  function pump() {
    while (running < PARALLEL && queue.length) {
      const { id, url } = queue.shift()!;
      running++;
      void read(url).then((c) => {
        running--;
        queued.delete(id);
        if (c) found[id] = c;
        else lost.push(id);
        flushTimer ??= window.setTimeout(flush, queue.length > 300 ? 1500 : 400);
        pump();
      });
    }
  }

  /** Reads the colours of `ids` not known yet (while `enabled`); returns how many are still missing. */
  return function useColors(ids: number[], urlOf: (id: number) => string | null, enabled: boolean): { colors: Record<number, Hsv>; missing: number } {
    const { colors, failed, ready } = useBook();
    useEffect(() => {
      if (enabled) open();
    }, [enabled]);
    const missingIds = enabled && ready ? ids.filter((id) => !colors[id] && !failed.has(id)) : [];
    const sig = `${missingIds.length}:${missingIds[0] ?? ""}:${missingIds[missingIds.length - 1] ?? ""}`;
    useEffect(() => {
      // The newest request goes first: the pictures on screen now.
      const fresh = missingIds.filter((id) => !queued.has(id)).map((id) => ({ id, url: urlOf(id) ?? "" }));
      fresh.forEach((x) => queued.add(x.id));
      queue.unshift(...fresh);
      pump();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sig]);
    return { colors, missing: missingIds.length };
  };
}

export const useIconColors = colorBook("hexcore.iconColors.v1");
export const useSkinColors = colorBook("hexcore.skinColors.v1", () => import("@/data/skinColors.json").then((m) => m.default as unknown as Record<number, Hsv>));
