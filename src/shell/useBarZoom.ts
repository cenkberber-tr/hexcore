// How far to zoom a YouTube video so its black bars (above and below a cinema-wide one, beside one
// made for a squarer window) fall outside the window.
// Measured on YouTube's three small frames of it; a dark scene looks like a bar too, so two frames
// must agree.
import { useEffect, useState } from "react";

const WAIT_MS = 2500;
const DARK = 24;
const known = new Map<string, Promise<number>>();

/** The share of the height that is black at the top and at the bottom of a frame, whichever is less. */
export function barShare(rows: number[]): number {
  const top = rows.findIndex((light) => light > DARK);
  const bottom = [...rows].reverse().findIndex((light) => light > DARK);
  return top < 0 ? 0 : Math.min(top, bottom) / rows.length;
}

/** The share of the width that is black on each side. Bars are the same on both; a scene with a dark side isn't. */
export function sideShare(columns: number[]): number {
  const left = columns.findIndex((light) => light > DARK);
  const right = [...columns].reverse().findIndex((light) => light > DARK);
  return left < 0 || Math.abs(left - right) > columns.length * 0.012 ? 0 : Math.min(left, right) / columns.length;
}

/** The zoom for the bars of three frames. */
export function zoomFor(shares: number[]): number {
  const middle = [...shares].sort((a, b) => a - b)[Math.floor(shares.length / 2)] ?? 0;
  // Thinner ones are only an edge, thicker ones a dark scene.
  return middle < 0.03 || middle > 0.16 ? 1 : 1 / (1 - 2 * middle) + 0.01;
}

async function frameShare(url: string): Promise<{ rows: number; sides: number }> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  const { naturalWidth: w, naturalHeight: h } = img;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, w, h);
  const rows = new Array<number>(h).fill(0);
  const columns = new Array<number>(w).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const light = Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
      rows[y]! += light / w;
      columns[x]! += light / h;
    }
  }
  return { rows: barShare(rows), sides: sideShare(columns) };
}

function measure(id: string): Promise<number> {
  let zoom = known.get(id);
  if (!zoom) {
    zoom = Promise.race([
      Promise.all([1, 2, 3].map((n) => frameShare(`https://i.ytimg.com/vi/${id}/mq${n}.jpg`))).then((frames) => Math.max(zoomFor(frames.map((f) => f.rows)), zoomFor(frames.map((f) => f.sides))), () => 1),
      new Promise<number>((done) => window.setTimeout(() => done(1), WAIT_MS)),
    ]);
    known.set(id, zoom);
  }
  return zoom;
}

/** null while it is measured. */
export function useBarZoom(video: { id: string; zoom?: number } | undefined): number | null {
  const id = video?.id;
  const given = video?.zoom;
  const [found, setFound] = useState<{ id: string; zoom: number } | null>(null);
  useEffect(() => {
    if (!id || given !== undefined) return;
    let over = false;
    void measure(id).then((zoom) => !over && setFound({ id, zoom }));
    return () => {
      over = true;
    };
  }, [id, given]);
  return given ?? (found && found.id === id ? found.zoom : null);
}
