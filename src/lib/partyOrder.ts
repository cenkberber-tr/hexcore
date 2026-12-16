// Where each party member stands in the lobby.

/**
 * The client's party order: you in the middle, the others fanning out from you in the order they
 * joined: left, right, then far left, far right. Open slots fill what is left.
 */
export function centredOrder<T>(me: T, others: T[], size: number): (T | null)[] {
  const out: (T | null)[] = Array.from({ length: size }, () => null);
  const mid = Math.floor((size - 1) / 2);
  out[mid] = me;
  const places: number[] = [];
  for (let d = 1; places.length < size - 1; d++) {
    if (mid - d >= 0) places.push(mid - d);
    if (mid + d < size) places.push(mid + d);
  }
  others.slice(0, places.length).forEach((m, i) => (out[places[i]!] = m));
  return out;
}
