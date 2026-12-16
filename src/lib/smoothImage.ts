// Big pictures drawn very small (a 1215 px splash in a 40 px scoreboard row) come out jagged:
// the webview scales them down in one step, without smoothing. Here such a picture is scaled
// down once, with the browser's best filter, to about the size it is shown at, and that small
// copy is drawn instead. Until it is ready (or if the picture can't be read), the original shows.
import { useEffect, useState } from "react";

const cache = new Map<string, Promise<string | null>>();

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // CommunityDragon allows reading its pictures; without this the canvas could not export.
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function downscale(url: string, width: number): Promise<string | null> {
  try {
    const img = await load(url);
    if (img.naturalWidth <= width * 1.5) return null;
    const height = Math.round((img.naturalHeight * width) / img.naturalWidth);
    const bitmap = await createImageBitmap(img, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    return null;
  }
}

/**
 * `url` scaled down to `cssWidth` CSS pixels wide (times the screen's pixel ratio, which
 * includes the window's zoom). Returns the original until the small copy is ready.
 */
export function useSmoothImage(url: string | null, cssWidth: number): string | null {
  const width = Math.ceil(cssWidth * (window.devicePixelRatio || 1));
  const key = url ? `${width}|${url}` : "";
  const [done, setDone] = useState<{ key: string; src: string | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    let job = cache.get(key);
    if (!job) {
      job = downscale(url, width);
      cache.set(key, job);
    }
    void job.then((src) => alive && setDone({ key, src }));
    return () => {
      alive = false;
    };
  }, [key, url, width]);
  return done?.key === key && done.src ? done.src : url;
}
