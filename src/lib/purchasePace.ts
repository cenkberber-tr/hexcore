// Buying several things without wearing the client out. Every purchase makes the client work out
// its inventory and store again, so they go one at a time: after each one a pause, and the next
// only once the client answers quickly again.
import { lcu } from "./lcu";

export type Wallet = Record<string, number>;
export const readWallet = () => lcu.get<Wallet>('/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence","lol_mythic_essence"]');

/** The pause after every purchase, and the longer one while the client is behind. */
const PAUSE_MS = 1500;
const BEHIND_MS = 4000;
/** A client that keeps up answers for the wallet in a few milliseconds. */
const QUICK_MS = 800;
const TRIES = 6;

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Asks something small until the client answers it quickly. Its answer, or null when it stays behind (or `on` turns false). */
export async function untilQuick<T>(ask: () => Promise<T>, pause = wait, on: () => boolean = () => true): Promise<T | null> {
  for (let i = 0; i < TRIES && on(); i++) {
    const asked = Date.now();
    const answer = await ask().catch(() => null);
    if (answer !== null && Date.now() - asked <= QUICK_MS) return answer;
    await pause(BEHIND_MS);
  }
  return null;
}

/** Waits until the client has caught up. The wallet as it is then, or null when it stays behind. */
export async function letClientRest(): Promise<Wallet | null> {
  await wait(PAUSE_MS);
  return untilQuick(readWallet);
}
