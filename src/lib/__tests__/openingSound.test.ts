import { describe, expect, it } from "vitest";
import { clientLevel, CUES } from "@/shell/splash/sound";
import { CLOSE, LOCK, OPEN } from "@/shell/splash/timing";

describe("the opening's sounds", () => {
  it("follow the client's volume", () => {
    expect(clientLevel({ data: { masterSoundEnabled: true, masterVolume: 50, sfxVolume: 40 } })).toBeCloseTo(0.2);
    expect(clientLevel({ data: { masterSoundEnabled: false, masterVolume: 50, sfxVolume: 40 } })).toBe(0);
    expect(clientLevel({})).toBeCloseTo(0.16);
  });
  it("start at the scene's own moments", () => {
    expect(CUES.window.map((c) => c.at)).toEqual([0, LOCK]);
    expect(CUES.enter.map((c) => c.at)).toEqual([0, LOCK, OPEN]);
    expect(CUES.leave.map((c) => c.at)).toEqual([0, CLOSE]);
  });
});
