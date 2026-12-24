// Draws the emblem's 3D scene off the main thread: the app loads underneath meanwhile, and the
// animation must not stutter for it. Ending the worker frees all of it.
import { createCoreScene, type CoreScene } from "./coreScene";
import { momentAt, type FromWorker, type Scene, type ToWorker } from "./timing";

const post = (m: FromWorker) => (self as unknown as { postMessage(m: FromWorker): void }).postMessage(m);

let scene: CoreScene | null = null;
let kind: Scene = "enter";
/** The scene's own clock, in seconds: it runs on by drawn frames, so a stall holds it instead of skipping. */
let clock = 0;
let last = 0;
/** The most one frame moves the clock, in seconds. */
const LONGEST_FRAME = 0.05;
let frame = 0;

function draw(now: number) {
  frame = requestAnimationFrame(draw);
  clock += Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000);
  last = now;
  const { t, gone } = momentAt(kind, clock);
  scene?.render(t, gone);
  post({ type: "drawn", s: clock });
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    if (m.type === "start") {
      kind = m.scene;
      scene = createCoreScene(m.canvas);
      scene.resize(m.width, m.height, m.ratio);
      await scene.ready();
      // Drawn once unseen: the first real frame must not wait for anything.
      const first = momentAt(kind, 0);
      scene.render(first.t, first.gone);
      last = performance.now();
      post({ type: "ready", at: performance.timeOrigin + last });
      frame = requestAnimationFrame(draw);
    } else if (m.type === "resize") scene?.resize(m.width, m.height, m.ratio);
    else if (m.type === "point") scene?.point(m.x, m.y);
    else if (m.type === "seek") {
      cancelAnimationFrame(frame);
      const { t, gone } = momentAt(kind, m.s);
      scene?.render(t, gone);
      post({ type: "drawn", s: m.s });
    }
  } catch (error) {
    post({ type: "failed", message: String(error) });
  }
};
