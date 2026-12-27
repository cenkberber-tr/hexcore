// A picture drawn once onto a canvas of the screen's own pixels, filling its box from the middle (as
// object-cover does). For pictures on layers of their own in the client's browser (Chromium 108): it draws
// an <img> there in tiles and decodes it apart, and in the honor cards a part of the picture stayed away or
// came and went on every frame. A canvas is one surface: it is there whole, or not at all.
import { useEffect, useRef, useState } from "react";

/** The part of a picture that fills a box, taken from its middle. */
export function coverOf(picture: { w: number; h: number }, box: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const scale = Math.max(box.w / picture.w, box.h / picture.h);
  const w = box.w / scale;
  const h = box.h / scale;
  return { x: (picture.w - w) / 2, y: (picture.h - h) / 2, w, h };
}

const RETRY_MS = 4000;

export function WholePicture({ src, className = "" }: { src: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let alive = true;
    let retry = 0;
    let picture: HTMLImageElement | null = null;
    const draw = () => {
      // The box's own size: getBoundingClientRect would count the hover zoom in.
      const box = { w: Math.round(canvas.offsetWidth * devicePixelRatio), h: Math.round(canvas.offsetHeight * devicePixelRatio) };
      const ctx = canvas.getContext("2d");
      if (!alive || !picture || !ctx || !box.w || !box.h) return;
      if (canvas.width !== box.w || canvas.height !== box.h) Object.assign(canvas, { width: box.w, height: box.h });
      ctx.imageSmoothingQuality = "high";
      const part = coverOf({ w: picture.naturalWidth, h: picture.naturalHeight }, box);
      ctx.drawImage(picture, part.x, part.y, part.w, part.h, 0, 0, box.w, box.h);
      setReady(true);
    };
    const load = (again: boolean) => {
      const img = new Image();
      img.src = again ? `${src}${src.includes("?") ? "&" : "?"}retry=1` : src;
      // Decoded whole before it is drawn.
      img.decode().then(
        () => {
          picture = img;
          draw();
        },
        () => {
          if (alive && !again) retry = window.setTimeout(() => load(true), RETRY_MS);
        },
      );
    };
    setReady(false);
    load(false);
    // Another window size or zoom; and a graphics card that lost what was drawn.
    const sizes = new ResizeObserver(draw);
    sizes.observe(canvas);
    window.addEventListener("resize", draw);
    canvas.addEventListener("contextrestored", draw);
    return () => {
      alive = false;
      window.clearTimeout(retry);
      sizes.disconnect();
      window.removeEventListener("resize", draw);
      canvas.removeEventListener("contextrestored", draw);
    };
  }, [src]);

  return <canvas ref={ref} aria-hidden className={`${className} transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`} />;
}
