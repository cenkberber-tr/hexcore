// Removing many friends. The client answers each request at once (204) but takes the friend off the
// list seconds later, in bursts: only the list itself tells how far it is. So everything is asked
// for quickly, then the list is watched, and whoever is still on it after a quiet while is asked
// for again.
import { runBulk } from "@/lib/bulk";

export interface RemoveFriendsOptions {
  remove: (id: string) => Promise<unknown>;
  /** The ids on the list right now. */
  list: () => Promise<string[]>;
  onProgress?: (gone: number) => void;
  stopped?: () => boolean;
  /** How often the list is read, and how long it may stand still before asking again. */
  every?: number;
  quiet?: number;
  rounds?: number;
}

/** How many of `ids` are off the list in the end. */
export async function removeFriends(ids: readonly string[], { remove, list, onProgress, stopped = () => false, every = 400, quiet = 8000, rounds = 3 }: RemoveFriendsOptions): Promise<number> {
  let left = [...ids];
  const look = async () => {
    // An unreadable list says nothing: what was known stays.
    const now = await list().catch(() => null);
    if (!now) return;
    const on = new Set(now);
    left = left.filter((id) => on.has(id));
    onProgress?.(ids.length - left.length);
  };
  for (let round = 0; round < rounds && left.length && !stopped(); round++) {
    let sending = true;
    const sent = runBulk(left, remove, { stopped }).finally(() => {
      sending = false;
    });
    let still = 0;
    while (left.length && !stopped() && (sending || still < quiet)) {
      await new Promise((r) => setTimeout(r, every));
      const before = left.length;
      await look();
      still = sending || left.length < before ? 0 : still + every;
    }
    await sent;
  }
  await look();
  return ids.length - left.length;
}
