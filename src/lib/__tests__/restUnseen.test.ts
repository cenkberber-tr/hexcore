import { describe, expect, it, vi } from "vitest";
import { rester } from "@/host/restUnseen";

const film = (more: object = {}) => {
  const v = { loop: true, paused: false, muted: true, isConnected: true, pause: vi.fn(() => void (v.paused = true)), play: vi.fn(async () => void (v.paused = false)), ...more };
  return v;
};
const motion = (iterations: number) => {
  const a = { playState: "running" as AnimationPlayState, effect: { getTiming: () => ({ iterations }) } as unknown as AnimationEffect, pause: vi.fn(() => void (a.playState = "paused")), play: vi.fn(() => void (a.playState = "running")) };
  return a;
};

describe("resting while the client is minimized", () => {
  it("pauses what goes on for ever and starts only that again", () => {
    const [loop, once, still, loud, muted] = [film(), film({ loop: false }), film({ paused: true }), film({ muted: false, webkitAudioDecodedByteCount: 9 }), film({ muted: false })];
    const [turning, fading] = [motion(Infinity), motion(1)];
    const rest = rester(() => [loop, once, still, loud, muted], () => [turning, fading]);
    rest(true);
    expect([loop, once, still, loud, muted].map((v) => v.pause.mock.calls.length)).toEqual([1, 0, 0, 0, 1]);
    expect([turning.playState, fading.playState]).toEqual(["paused", "running"]);
    // Looked at again meanwhile: nothing twice.
    rest(true);
    expect(loop.pause).toHaveBeenCalledTimes(1);
    rest(false);
    expect([loop.paused, muted.paused, still.paused]).toEqual([false, false, true]);
    expect(turning.playState).toBe("running");
    expect(still.play).not.toHaveBeenCalled();
    rest(false);
    expect(loop.play).toHaveBeenCalledTimes(1);
  });
  it("leaves alone what was taken off the page meanwhile", () => {
    const v = film();
    const a = motion(Infinity);
    const rest = rester(() => [v], () => [a]);
    rest(true);
    v.isConnected = false;
    a.playState = "idle";
    rest(false);
    expect([v.play.mock.calls.length, a.play.mock.calls.length]).toEqual([0, 0]);
  });
});
