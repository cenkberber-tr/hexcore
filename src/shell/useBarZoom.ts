// How far to zoom a YouTube video so the black bars of a cinema-wide one fall outside the window.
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

/** The zoom for the bars of three frames. */
export function zoomFor(shares: number[]): number {
  const middle = [...shares].sort((a, b) => a - b)[Math.floor(shares.length / 2)] ?? 0;
  // Thinner ones are only an edge, thicker ones a dark scene.
  return middle < 0.03 || middle > 0.16 ? 1 : 1 / (1 - 2 * middle) + 0.01;
}

async function frameShare(url: string): Promise<number> {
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
  return barShare(
    Array.from({ length: h }, (_, y) => {
      let light = 0;
      for (let i = y * w * 4; i < (y + 1) * w * 4; i += 4) light += Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
      return light / w;
    }),
  );
}

function measure(id: string): Promise<number> {
  let zoom = known.get(id);
  if (!zoom) {
    zoom = Promise.race([
      Promise.all([1, 2, 3].map((n) => frameShare(`https://i.ytimg.com/vi/${id}/mq${n}.jpg`))).then(zoomFor, () => 1),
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
