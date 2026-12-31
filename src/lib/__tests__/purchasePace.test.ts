import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clientPace, PACE, type Wallet } from "../purchasePace";
import { heldBack, keepQuiet, onQuietOver } from "../quietTime";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A client that answers for the wallet after `ms()`; null: never. */
function made(ms: () => number | null, on?: () => boolean) {
  const behind: boolean[] = [];
  const ask = () => new Promise<Wallet>((ok, no) => { const d = ms(); setTimeout(() => (d === null ? no("silence") : ok({ RP: 1 })), d ?? 10_000); });
  const rest = clientPace({ on, onBehind: (b) => behind.push(b) }, ask);
  /** How long the rest after a purchase took, and what it gave. */
  const after = async (took = 200) => {
    const start = Date.now();
    const p = rest(took);
    await vi.runAllTimersAsync();
    return { wallet: await p, ms: Date.now() - start };
  };
  return { after, behind };
}

it("gets quicker with a client that keeps up, with a breather now and then", async () => {
  const c = made(() => 5);
  const rests: number[] = [];
  for (let i = 0; i < 16; i++) rests.push((await c.after()).ms);
  expect(rests[0]).toBeLessThan(PACE.first + 50);
  expect(rests[6]).toBeLessThan(PACE.least + 50);
  expect([rests[7]! >= 2000, rests[15]! >= 2000]).toEqual([true, true]);
  // The old pace: a second and a half after each.
  expect(rests.reduce((a, b) => a + b)).toBeLessThan((16 * 1500) / 2);
});

it("rests longer once the client slows, and waits when it falls behind", async () => {
  let ms: number | null = 400;
  const c = made(() => ms);
  const first = (await c.after()).ms;
  expect((await c.after()).ms).toBeGreaterThan(first);
  expect(c.behind).toEqual([]);
  // Two answers too late, then well again.
  let late = 2;
  const slow = made(() => (late-- > 0 ? 3000 : 5));
  const r = await slow.after();
  expect(r.wallet).toEqual({ RP: 1 });
  expect(r.ms).toBeGreaterThan(8000);
  expect(slow.behind).toEqual([true, false]);
  ms = null;
  expect((await c.after()).wallet).toBeNull();
});

it("doesn't take one answer a little late for a client that is stuck", async () => {
  // Measured with three champions: 1.5 s for the wallet right after a purchase, then at once.
  let late = true;
  const c = made(() => (late ? ((late = false), 1460) : 5));
  expect((await c.after(600)).ms).toBeLessThan(4000);
  expect((await c.after()).ms).toBeLessThan(1500);
});

it("takes a long purchase for a sign, and stops waiting when told to stop", async () => {
  const c = made(() => 5);
  expect((await c.after(4000)).ms).toBeGreaterThanOrEqual(1500);
  let on = true;
  const stopped = made(() => 3000, () => on);
  setTimeout(() => (on = false), 900);
  const r = await stopped.after();
  expect(r.wallet).toBeNull();
  expect(r.ms).toBeLessThan(5000);
});

it("holds Hexcore's own reads back while buying, the wallet's not", () => {
  const read = vi.fn();
  const off = onQuietOver(read);
  const over = keepQuiet();
  expect([heldBack("/lol-inventory/v2/inventory/CHAMPION_SKIN"), heldBack("/lol-inventory/v1/wallet"), heldBack("/lol-lobby/v2/lobby")]).toEqual([true, false, false]);
  over();
  over();
  expect(heldBack("/lol-inventory/v2/inventory/CHAMPION_SKIN")).toBe(false);
  expect(read).toHaveBeenCalledTimes(1);
  off();
});
