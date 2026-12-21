// Plays the emblem's 3D scene in an element: loads its worker, keeps it at the window's size and
// tells it where the pointer is, with its sounds (sound.ts). `stop` frees everything.
import { sceneSound } from "./sound";
import type { FromWorker, Scene, ToWorker } from "./timing";

/** The longest wait for the scene, in ms; after it, the caller does without. Coming over the client it
    can take its time: the client is there to look at meanwhile. */
const PATIENCE_MS: Record<Scene, number> = { window: 2500, enter: 5000, leave: 1500 };

export interface CorePlayer {
  send: (m: ToWorker) => void;
  stop: () => void;
  /** How far the scene has been drawn, in seconds, and when that was heard (`performance.now()`). */
  drawn: () => { s: number; at: number };
}

/** `onReady` gets the moment it began, on this page's `performance.now()` clock. */
export function playCore(host: HTMLElement, scene: Scene, onReady: (began: number) => void, onFail: () => void): CorePlayer {
  let over = false;
  let worker: Worker | null = null;
  let drawn = { s: 0, at: 0 };
  const sound = sceneSound(scene);
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 h-full w-full";
  const measure = () => ({ width: window.innerWidth, height: window.innerHeight, ratio: Math.min(2, window.devicePixelRatio || 1) });
  const send = (m: ToWorker, move: Transferable[] = []) => worker?.postMessage(m, move);
  const onResize = () => send({ type: "resize", ...measure() });
  const onMove = (e: PointerEvent) =>
    send({ type: "point", x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 });
  const stop = () => {
    over = true;
    sound.end();
    window.clearTimeout(patience);
    worker?.terminate();
    worker = null;
    canvas.remove();
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pointermove", onMove);
  };
  const giveUp = () => {
    if (over) return;
    sound.end(true);
    stop();
    onFail();
  };
  const patience = window.setTimeout(giveUp, PATIENCE_MS[scene]);
  window.addEventListener("resize", onResize);
  window.addEventListener("pointermove", onMove);
  try {
    worker = new Worker(new URL("./core.worker.ts", import.meta.url), { type: "module" });
    worker.onerror = giveUp;
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      if (over) return;
      if (e.data.type === "failed") return giveUp();
      if (e.data.type === "drawn") {
        drawn = { s: e.data.s, at: performance.now() };
        sound.drawn(e.data.s);
      }
      if (e.data.type !== "ready") return;
      drawn = { s: 0, at: performance.now() };
      window.clearTimeout(patience);
      onReady(e.data.at - performance.timeOrigin);
    };
    const offscreen = canvas.transferControlToOffscreen();
    host.append(canvas);
    send({ type: "start", scene, canvas: offscreen, ...measure() }, [offscreen]);
  } catch {
    giveUp();
  }
  return { send, stop, drawn: () => drawn };
}
