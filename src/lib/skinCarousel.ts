// Where the skin viewer's carousel puts its pictures: the one in view is larger; past five skins it
// turns endlessly around it, otherwise every skin stays in its place.

/** Pictures seen at once. */
export const CAROUSEL_SEEN = 5;
const STEP = 97;
/** Half of what the larger picture takes over an ordinary one. */
const EXTRA = 14;

/** The strip's width. */
export const carouselBox = (n: number) => (n > CAROUSEL_SEEN ? 513 : 125 + STEP * (n - 1));

export interface CarouselSlot {
  /** The skin's place in the list. */
  index: number;
  /** Keeps a picture the same one while the strip turns. */
  key: number;
  /** Its middle, from the strip's middle. */
  x: number;
  big: boolean;
}

/** The pictures for a turn count (which goes on past the list's ends when the strip turns). */
export function carouselSlots(n: number, turn: number): CarouselSlot[] {
  if (n > CAROUSEL_SEEN) {
    // One more on each side than is seen, so the one coming in is there already.
    const reach = 3;
    return Array.from({ length: reach * 2 + 1 }, (_, i) => {
      const d = i - reach;
      const key = turn + d;
      return { index: ((key % n) + n) % n, key, x: d * STEP + Math.sign(d) * EXTRA, big: d === 0 };
    });
  }
  const left = -carouselBox(n) / 2;
  return Array.from({ length: n }, (_, i) => ({
    index: i,
    key: i,
    x: left + i * STEP + (i > turn ? EXTRA * 2 : 0) + (i === turn ? 125 : STEP) / 2,
    big: i === turn,
  }));
}
