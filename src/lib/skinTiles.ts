// The skins in champion select, as the client lays them out (rcp-fe-lol-champ-select 16.24): the one you
// look at in the middle, up to two on each side, going round at the ends.

export const wrapAt = (i: number, n: number) => (n > 0 ? ((i % n) + n) % n : 0);

/** How far to turn from one skin to another: the shorter way round. */
export function carouselStep(from: number, to: number, n: number): number {
  const s = to - from;
  return Math.abs(s) <= n / 2 ? s : (s > 0 ? -1 : 1) * (n - Math.abs(s));
}

/** Which places beside the middle (0) hold a skin. Four fill all five places; with two, the other stands on its own side. */
export function carouselOffsets(at: number, n: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [0];
  if (n === 2) return at === 0 ? [0, 1] : [-1, 0];
  return n === 3 ? [-1, 0, 1] : [-2, -1, 0, 1, 2];
}

const SIDE = 72;
const MIDDLE = 116;
const GAP = 14;
/** A place's box in the 460 x 64 row. */
export function tilePlace(o: number): { left: number; top: number; width: number; height: number } {
  const middle = 2 * (SIDE + GAP);
  if (o === 0) return { left: middle, top: 0, width: MIDDLE, height: 64 };
  return { left: o < 0 ? middle + o * (SIDE + GAP) : middle + MIDDLE + GAP + (o - 1) * (SIDE + GAP), top: 7, width: SIDE, height: 50 };
}
