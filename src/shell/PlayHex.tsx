// The Play button's left end, cut to the hexagon of our emblem. The client's pictures and videos
// end in an arc there, around its own round logo; their light runs along that arc. So the end is
// redrawn here: the art left and right of the arc is moved onto the hexagon's edge row by row, and
// the edge itself is drawn as a sharp line in the screen's own pixels, coloured row by row from
// the arc. Every effect follows it. The whole button is drawn on the one canvas, so no seam shows.
import { useEffect, useRef, type RefObject } from "react";
import { filmFilter, pictureFilter } from "@/lib/themeArt";
import { useShownTheme } from "@/stores/theme";

/** The client's pictures and videos, in their own pixels. */
const ART_W = 146;
const ART_H = 58;
const MIDDLE = 29;
/** Light is let fade out this far from the art's left side, and from its top and bottom. */
const FADE_X = 11;
const FADE_Y = 9;
const CORNER_FADE = 26;
/** Where our frame hands over to the client's, from the button's left edge. */
const FRAME_FROM = 56;
const FRAME_TO = 76;
export const FRAME_MASK = `linear-gradient(90deg, transparent ${FRAME_FROM}px, #000 ${FRAME_TO}px)`;

const STROKE = 2;
/** The client's arc: its radius and centre. */
const R = 21.5;
const ARC_X = 1;
/** The soft rim of the arc's line, left out so it doesn't blur the sharp one. */
const RIM = 0.75;
/** The hexagon's edge: upright in the middle, then along the emblem's slanted sides. */
const EDGE_X = 22;
const EDGE_HALF = 11.5;
/** Past the button's own outline (the glow) the edge goes on straight. */
const OUTLINE = 16;
/** From here on the art is the client's as it is. */
const STRAIGHT = 37;
/** Drawing stops after this many frames in which nothing moved. */
const STILL_FRAMES = 30;
/**
 * The videos have 30 pictures a second: drawing more often only takes time from the page the click
 * is opening (a 144 Hz screen asked for five times as many). A cross-fade gets up to 60.
 */
const VIDEO_MS = 30;
const FADE_MS = 14;

/** The line's middle and its thickness along a row `d` pixels from the button's middle. */
function arcAt(d: number) {
  const y = Math.min(d, OUTLINE);
  const run = Math.sqrt(R * R - y * y);
  return { x: ARC_X + run, w: (STROKE * R) / run };
}
const edgeAt = (d: number) => EDGE_X - Math.max(0, Math.min(d, OUTLINE) - EDGE_HALF) * Math.sqrt(3);

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d")!;
}

/**
 * `layers` holds the button's pictures (img) and videos, in their order; `watch` changes when
 * another of them shows.
 */
export function HexEnd({ layers, watch }: { layers: RefObject<HTMLElement>; watch: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useShownTheme();
  useEffect(() => {
    const canvas = ref.current;
    const box = layers.current;
    const art = box?.querySelector("img");
    if (!canvas || !box || !art) return;
    const out = canvas.getContext("2d")!;
    let sized = "";
    let flat = out;
    let bent = out;
    let line = out;
    let colours = out;
    let soft = out;
    let mask = out;
    /** Screen pixels: where the art starts in the canvas, and its size, as the browser snaps it. */
    let left = 0;
    let top = 0;
    let kx = 1;
    let ky = 1;

    /** Sizes everything to the screen's pixels (again when the window's zoom changes). */
    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      const a = art.getBoundingClientRect();
      const c = canvas.getBoundingClientRect();
      const snap = (n: number) => Math.round(n * ratio);
      const now = [ratio, a.left, a.top, a.width, a.height, c.left, c.top].join();
      if (now === sized) return;
      sized = now;
      left = snap(a.left) - snap(c.left);
      top = snap(a.top) - snap(c.top);
      kx = (snap(a.right) - snap(a.left)) / ART_W;
      ky = (snap(a.bottom) - snap(a.top)) / ART_H;
      const width = Math.round(left + ART_W * kx);
      const height = Math.round(top + ART_H * ky);
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width / ratio}px`;
      canvas.style.height = `${height / ratio}px`;
      flat = makeCanvas(Math.ceil(ART_W * kx), height);
      bent = makeCanvas(width, height);
      // The pieces of a row meet inside a pixel: added up, no gap shows between them.
      bent.globalCompositeOperation = "lighter";
      line = makeCanvas(width, height);
      colours = makeCanvas(1, height);
      soft = makeCanvas(1, Math.ceil(height / 5));
      mask = makeCanvas(width, height);
      // The edge: whole pixels where it is upright, cut off level at the button's top and bottom.
      const thick = Math.max(1, Math.round(STROKE * kx));
      const upright = Math.round(left + (EDGE_X - STROKE / 2) * kx) + thick / 2;
      const y = (d: number) => top + (MIDDLE + d) * ky;
      const far = OUTLINE + 4;
      const x = upright - (far - EDGE_HALF) * Math.sqrt(3) * kx;
      mask.beginPath();
      mask.rect(0, Math.round(y(-OUTLINE)), width, Math.round(y(OUTLINE)) - Math.round(y(-OUTLINE)));
      mask.clip();
      mask.beginPath();
      mask.moveTo(x, y(-far));
      mask.lineTo(upright, y(-EDGE_HALF));
      mask.lineTo(upright, y(EDGE_HALF));
      mask.lineTo(x, y(far));
      mask.lineWidth = thick;
      mask.lineJoin = "miter";
      mask.stroke();
    };

    // The theme's colours are drawn in here. As a filter over the canvas, which is drawn anew all the
    // while, they are what makes the client's window go black in places (themeArt.ts). A picture is coloured once.
    const [ofPictures, ofFilms] = [pictureFilter(theme), filmFilter(theme)];
    const coloured = new Map<HTMLImageElement, HTMLCanvasElement>();
    const inColour = (layer: HTMLImageElement) => {
      if (ofPictures === "none") return layer;
      let done = coloured.get(layer);
      if (!done) {
        const pen = makeCanvas(layer.naturalWidth, layer.naturalHeight);
        pen.filter = ofPictures;
        pen.drawImage(layer, 0, 0);
        coloured.set(layer, (done = pen.canvas));
      }
      return done;
    };

    let fading = false;
    /** Draws what shows now; true while a video or a cross-fade runs. */
    const draw = () => {
      let busy = false;
      fading = false;
      fit();
      const { width, height } = canvas;
      out.clearRect(0, 0, width, height);
      for (const layer of box.querySelectorAll<HTMLImageElement | HTMLVideoElement>("img, video")) {
        const opacity = Number(getComputedStyle(layer).opacity);
        const ready = layer instanceof HTMLVideoElement ? layer.readyState >= 2 : layer.complete && layer.naturalWidth > 0;
        if (opacity > 0 && (opacity < 1 || layer instanceof HTMLVideoElement)) busy = true;
        if (opacity > 0 && opacity < 1) fading = true;
        if (!ready || opacity <= 0) continue;
        flat.clearRect(0, 0, flat.canvas.width, height);
        const film = layer instanceof HTMLVideoElement;
        flat.filter = film ? ofFilms : "none";
        flat.drawImage(film ? layer : inColour(layer), 0, top, ART_W * kx, ART_H * ky);
        flat.filter = "none";
        // The videos' light runs up to their sides: faded out there, or the side shows as a line.
        flat.globalCompositeOperation = "destination-in";
        const across = flat.createLinearGradient(0, 0, FADE_X * kx, 0);
        across.addColorStop(0, "transparent");
        across.addColorStop(1, "#000");
        flat.fillStyle = across;
        flat.fillRect(0, 0, flat.canvas.width, height);
        const down = flat.createLinearGradient(0, top, 0, top + ART_H * ky);
        down.addColorStop(0, "transparent");
        down.addColorStop(FADE_Y / ART_H, "#000");
        down.addColorStop(1 - FADE_Y / ART_H, "#000");
        down.addColorStop(1, "transparent");
        flat.fillStyle = down;
        flat.fillRect(0, 0, flat.canvas.width, height);
        flat.globalCompositeOperation = "source-over";
        bent.clearRect(0, 0, width, height);
        colours.clearRect(0, 0, 1, height);
        soft.clearRect(0, 0, 1, soft.canvas.height);
        line.globalCompositeOperation = "source-over";
        line.clearRect(0, 0, width, height);
        const first = Math.ceil(top + (MIDDLE - OUTLINE + 1.5) * ky);
        const last = Math.floor(top + (MIDDLE + OUTLINE - 1.5) * ky) - 1;
        for (let row = 0; row < height; row++) {
          const d = Math.abs((row + 0.5 - top) / ky - MIDDLE);
          const arc = arcAt(d);
          const edge = left + edgeAt(d) * kx;
          const a = (arc.x - arc.w / 2 - RIM) * kx;
          const b = (arc.x + arc.w / 2 + RIM) * kx;
          // Both sides reach the line's middle; the line covers where they meet.
          bent.drawImage(flat.canvas, 0, row, a, 1, edge - a, row, a, 1);
          bent.drawImage(flat.canvas, b, row, STRAIGHT * kx - b, 1, edge, row, left + STRAIGHT * kx - edge, 1);
          // Past the line's ends its last colour goes on, so nothing dark runs into them.
          const from = Math.max(first, Math.min(last, row));
          const at = arcAt(Math.abs((from + 0.5 - top) / ky - MIDDLE));
          colours.drawImage(flat.canvas, Math.round(at.x * kx - 0.5), from, 1, 1, 0, row, 1, 1);
        }
        const rest = Math.floor(STRAIGHT * kx);
        bent.clearRect(left + rest, 0, width, height);
        bent.drawImage(flat.canvas, rest, 0, flat.canvas.width - rest, height, left + rest, 0, flat.canvas.width - rest, height);
        // Above and below the button the light has no line to end at: it fades in from the corner.
        const corner = left + (edgeAt(OUTLINE) - STROKE) * kx;
        const fadeIn = bent.createLinearGradient(corner, 0, corner + CORNER_FADE * kx, 0);
        fadeIn.addColorStop(0, "#000");
        fadeIn.addColorStop(0.5, "rgba(0,0,0,0.6)");
        fadeIn.addColorStop(1, "transparent");
        bent.globalCompositeOperation = "destination-out";
        bent.fillStyle = fadeIn;
        const over = Math.round(top + (MIDDLE - OUTLINE) * ky);
        const under = Math.round(top + (MIDDLE + OUTLINE) * ky);
        bent.fillRect(0, 0, width, over);
        bent.fillRect(0, under, width, height - under);
        bent.globalCompositeOperation = "lighter";
        // Evened out along the line, or each row's own shade shows as a step.
        soft.drawImage(colours.canvas, 0, 0, 1, soft.canvas.height);
        line.drawImage(soft.canvas, 0, 0, width, height);
        line.globalCompositeOperation = "destination-in";
        line.drawImage(mask.canvas, 0, 0);
        out.globalAlpha = opacity;
        out.drawImage(bent.canvas, 0, 0);
        out.drawImage(line.canvas, 0, 0);
      }
      out.globalAlpha = 1;
      return busy;
    };
    let frame = 0;
    // Counted in frames, not time: after a stall the last picture must still be drawn.
    let still = 0;
    let drawnAt = -Infinity;
    const step = () => {
      const now = performance.now();
      // While nothing moves every frame is looked at: a fade that starts is caught at once.
      if (still > 0 || now - drawnAt >= (fading ? FADE_MS : VIDEO_MS)) {
        drawnAt = now;
        still = draw() ? 0 : still + 1;
      }
      frame = still < STILL_FRAMES ? requestAnimationFrame(step) : 0;
    };
    // A picture still loading is drawn when it comes; a new window size changes the pixels.
    const again = () => {
      still = 0;
      drawnAt = -Infinity;
      if (!frame) step();
    };
    step();
    box.addEventListener("load", again, true);
    window.addEventListener("resize", again);
    return () => {
      cancelAnimationFrame(frame);
      box.removeEventListener("load", again, true);
      window.removeEventListener("resize", again);
    };
  }, [layers, watch, theme]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute left-0 top-[-9px]" />;
}

/** The thin frame's left end: half a hexagon around the emblem, in the client's frame colours. */
export function HexFrame({ grey }: { grey: boolean }) {
  const d = `M ${FRAME_TO + 2} 0.5 H 8.8 L -3 7.3 V 32.7 L 8.8 39.5 H ${FRAME_TO + 2}`;
  return (
    <svg aria-hidden width={FRAME_TO + 4} height={40} viewBox={`-4 0 ${FRAME_TO + 4} 40`} className="pointer-events-none absolute left-[-4px] top-0" style={{ maskImage: `linear-gradient(90deg, #000 ${FRAME_FROM + 4}px, transparent ${FRAME_TO + 4}px)`, WebkitMaskImage: `linear-gradient(90deg, #000 ${FRAME_FROM + 4}px, transparent ${FRAME_TO + 4}px)` }}>
      <path d={d} className="transition-[fill,stroke] duration-500 ease-in-out" style={{ fill: grey ? "rgb(var(--hex-black))" : "rgba(1,9,19,0.75)", stroke: grey ? "#3b3b40" : "rgb(var(--gold-6))" }} />
    </svg>
  );
}
