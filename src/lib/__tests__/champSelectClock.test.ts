import { describe, expect, it } from "vitest";
import { phaseTimeLeft, shownSeconds, tickSound } from "@/features/champselect/model";

describe("champion select clock", () => {
  // A real ban phase: the client ticked for "10" at 1797383594307.
  const made = 1797383575239;
  const timer = { phase: "BAN_PICK", adjustedTimeLeftInPhase: 30_000, internalNowInEpochMs: made, totalTimeInPhase: 30_000 };
  it("shows the client's number", () => {
    const at = (now: number) => shownSeconds(phaseTimeLeft(timer, now, made + 40));
    expect(at(1797383594307)).toBe(10);
    expect(at(made + 19_000)).toBe(11);
    expect(at(made + 19_001)).toBe(10);
    expect(at(made + 31_000)).toBe(0);
  });
  it("counts from the arrival when the timer's moment is missing or wrong", () => {
    expect(phaseTimeLeft({ ...timer, internalNowInEpochMs: undefined }, 5000, 4000)).toBe(29_000);
    expect(phaseTimeLeft({ ...timer, internalNowInEpochMs: made - 9e6 }, made + 1000, made)).toBe(29_000);
  });
  it("ticks by the client's rules", () => {
    expect(tickSound(10, "BAN_PICK", "ban", false)).toBe("tick");
    expect(tickSound(11, "BAN_PICK", "ban", false)).toBeNull();
    expect(tickSound(5, "BAN_PICK", null, false)).toBeNull();
    expect(tickSound(6, "PLANNING", "intent", false)).toBeNull();
    expect(tickSound(5, "PLANNING", "intent", false)).toBe("tickSmall");
    expect(tickSound(10, "FINALIZATION", null, false)).toBe("tickSmall");
    expect(tickSound(5, "BAN_PICK", "pick", true)).toBe("tickSmall");
  });
});
