import { beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ in: 0, out: 0, inside: true }));
vi.mock("@/lib/lcu", () => ({ isTauri: () => true }));
vi.mock("@/lib/clientIntegration", () => ({
  isAttached: (s: { loader: boolean; plugin: boolean }) => s.loader && s.plugin,
  readClientIntegration: async () => ({ loader: calls.inside, plugin: calls.inside, own: true, view: true, connected: 0, asked: true }),
  attachToClient: async () => ((calls.in += 1), (calls.inside = true)),
  detachFromClient: async () => ((calls.out += 1), !(calls.inside = false)),
}));
const { REST_MS, isAttachKey, isResting, useAttachment } = await import("@/stores/attachment");

const saved = new Map<string, string>();
beforeEach(() => {
  vi.useFakeTimers();
  saved.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
  vi.stubGlobal("window", { setTimeout });
  Object.assign(calls, { in: 0, out: 0, inside: true });
});

it("goes out, and back in only after a rest", async () => {
  const { toggle } = useAttachment.getState();
  await Promise.all([toggle(), toggle(), toggle()]);
  await toggle();
  expect(calls).toMatchObject({ in: 0, out: 1 });
  await vi.advanceTimersByTimeAsync(REST_MS);
  await toggle();
  expect(calls).toMatchObject({ in: 1, out: 1 });
  await vi.advanceTimersByTimeAsync(REST_MS);
});

it("rests after a change made in the other window too, and not for a clock set back", () => {
  expect(isResting(1000, 1000 + REST_MS - 1)).toBe(true);
  expect(isResting(1000, 1000 + REST_MS)).toBe(false);
  expect(isResting(9000, 1000)).toBe(false);
  expect(isResting(0, 1_800_000_000_000)).toBe(false);
});

it("listens to Ctrl+H alone", () => {
  const press = (key: string, held: Partial<Record<"ctrlKey" | "altKey" | "shiftKey", boolean>> = {}) => isAttachKey({ key, ctrlKey: false, altKey: false, shiftKey: false, ...held });
  expect(press("h", { ctrlKey: true })).toBe(true);
  expect(press("H", { ctrlKey: true })).toBe(true);
  expect([press("h"), press("F8"), press("h", { ctrlKey: true, altKey: true }), press("h", { ctrlKey: true, shiftKey: true })]).toEqual([false, false, false, false]);
});
