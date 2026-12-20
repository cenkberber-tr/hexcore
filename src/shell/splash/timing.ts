// What the emblem's 3D scene (a worker) and the screens that play it share.

/** The emblem's corner, from its middle, in the scene's own units… */
export const CORNER = 184;
/** …and in pixels on the screen. */
export const CORNER_PX = 122;
/** The emblem's middle, as a share of the window's height. */
export const CENTRE_Y = 0.43;
/** When the parts lock together, in seconds. */
export const LOCK = 1.42;
/** When the emblem is done and the opening may leave. */
export const END = 2.75;

/* Inside the client: the emblem bursts open and the client turns into Hexcore. */

/** When the emblem bursts open. */
export const OPEN = 2.05;
/** How long the cells take to reach the window's corners. */
export const SPREAD = 0.95;
/** When the last light is gone: the cells' rims go on glowing for a moment, and fade. */
export const OPENED = OPEN + SPREAD + 0.75;
/** Leaving, the same backwards: the cells close and the emblem comes together… */
export const CLOSE = 0.95;
/** …then it goes out. */
export const VANISH = 0.42;

/**
 * What plays: the opening in Hexcore's own window, the client turning into Hexcore, or the
 * client coming back.
 */
export type Scene = "window" | "enter" | "leave";

/** The scene's moment after `s` seconds: its time, and how far the emblem has gone out (0 to 1). */
export function momentAt(scene: Scene, s: number): { t: number; gone: number } {
  if (scene !== "leave") return { t: s, gone: 0 };
  // Quick at first, gentle as the emblem closes.
  const back = 1 - (1 - Math.min(1, s / CLOSE)) ** 1.6;
  return { t: OPENED - (OPENED - OPEN) * back, gone: Math.min(1, Math.max(0, (s - CLOSE) / VANISH)) };
}

export type ToWorker =
  | { type: "start"; scene: Scene; canvas: OffscreenCanvas; width: number; height: number; ratio: number }
  | { type: "resize"; width: number; height: number; ratio: number }
  | { type: "point"; x: number; y: number }
  /** Turns flat to the viewer, over `ms`: the drawn mark takes over. */
  | { type: "settle"; ms: number }
  /** Draws one moment and stops there (for trying it out). */
  | { type: "seek"; s: number; still?: number };

/** `at`: when the scene began, on the clock both sides share (timeOrigin + now). */
export type FromWorker = { type: "ready"; at: number } | { type: "failed"; message: string } | { type: "drawn"; s: number };
