// While the client is hard at work (a cart being bought), what Hexcore would read again after each of
// its events waits: every purchase changes the inventory, and each change had its lists read anew.
// Once it is over, what changed meanwhile is read once (hooks/useLcuQuery.ts).
const HEAVY = ["/lol-inventory/", "/lol-loot/", "/lol-champions/", "/lol-collections/", "/lol-store/", "/lol-catalog/"];
/** Small, and worth seeing go down. */
const LIGHT = "/lol-inventory/v1/wallet";

let runs = 0;
const over = new Set<() => void>();

export const heldBack = (uri: string) => runs > 0 && !uri.startsWith(LIGHT) && HEAVY.some((p) => uri.startsWith(p));

/** Until the returned function is called. */
export function keepQuiet(): () => void {
  runs++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--runs === 0) for (const f of [...over]) f();
  };
}

export function onQuietOver(f: () => void): () => void {
  over.add(f);
  return () => over.delete(f);
}
