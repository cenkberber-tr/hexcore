// Buying several things without wearing the client out. Every purchase makes the client work out
// its inventory and store again, so they go one at a time. How long it rests between two follows how
// fast it answers: shorter while it keeps up, longer as soon as it slows, and a breather now and then
// in any case, as the work piles up unseen. What Hexcore itself would read again waits for the end
// (lib/quietTime.ts).
import { lcu } from "./lcu";

export type Wallet = Record<string, number>;
export const readWallet = () => lcu.get<Wallet>('/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence","lol_mythic_essence"]');

/** The rest after a purchase: at first, at least and at most. */
export const PACE = { first: 700, least: 300, most: 5000 };
/** Every so many purchases it rests this long at least. */
const BREATHER = { every: 8, ms: 2000 };
const BEHIND_MS = 4000;
/** After an answer that did come, only late: about as long as it took. Right after a purchase the
 *  client asks the server for the wallet anew, a second or more even when all is well. */
const LATE_MS = 500;
/** A client that keeps up answers for the wallet in a few milliseconds; past QUICK_MS it is behind. */
const EASY_MS = 150;
const QUICK_MS = 800;
/** A purchase itself takes the server a moment; longer than this, the client labours. */
const LONG_PURCHASE_MS = 2500;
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

export interface PaceOptions {
  /** False once the player stopped the run: no more waiting for its sake. */
  on?: () => boolean;
  /** Told when the client falls behind, and when it is back. */
  onBehind?: (behind: boolean) => void;
}

/**
 * The rests of one run of purchases. Called after each with how long it took (Infinity: no answer);
 * gives the wallet as it is then, or null when the client stays behind or the run was stopped.
 */
export function clientPace({ on = () => true, onBehind = () => {} }: PaceOptions = {}, ask: () => Promise<Wallet> = readWallet) {
  let pause = PACE.first;
  let count = 0;
  /** In short steps, so that Stop doesn't wait for a long one. */
  const rest = async (ms: number) => {
    for (let left = ms; left > 0 && on(); left -= 250) await wait(Math.min(250, left));
  };
  return async function afterPurchase(took: number): Promise<Wallet | null> {
    count++;
    if (took > LONG_PURCHASE_MS) pause = Math.min(PACE.most, Math.max(pause * 2, 1500));
    await rest(Math.max(pause, count % BREATHER.every === 0 ? BREATHER.ms : 0));
    if (!on()) return null;
    const asked = Date.now();
    const quick = await ask().catch(() => null);
    const ms = Date.now() - asked;
    if (quick !== null && ms <= QUICK_MS) {
      if (ms > EASY_MS) pause = Math.min(PACE.most, pause * 1.5);
      else if (took <= LONG_PURCHASE_MS) pause = Math.max(PACE.least, pause * 0.8);
      return quick;
    }
    pause = Math.min(PACE.most, quick === null ? Math.max(pause * 2, 2000) : pause * 1.5);
    onBehind(true);
    await rest(quick === null ? BEHIND_MS : Math.min(BEHIND_MS, Math.max(LATE_MS, ms)));
    const later = await untilQuick(ask, rest, on);
    onBehind(false);
    return later;
  };
}
