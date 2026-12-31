import { expect, it } from "vitest";
import { fivesOpenAt } from "@/lib/fivesQueue";

const at = (s: string) => Date.parse(s);
const opens = (now: string, platform: string) => new Date(fivesOpenAt(at(now), platform)).toISOString();

it("opens on Friday at 16:00 by the server's clock during the week", () => {
  // Thursday 2026-12-31 in Turkey (UTC+3).
  expect(opens("2026-12-31T15:00:00Z", "TR1")).toBe("2027-01-01T13:00:00.000Z");
  expect(opens("2026-12-28T02:00:00Z", "TR1")).toBe("2027-01-01T13:00:00.000Z");
});

it("opens the same day at the weekend, and until Monday 04:00", () => {
  expect(opens("2027-01-02T06:00:00Z", "TR1")).toBe("2027-01-02T13:00:00.000Z");
  expect(opens("2026-12-28T00:30:00Z", "TR1")).toBe("2026-12-28T13:00:00.000Z");
});

it("minds a change of the clocks before the opening", () => {
  // Berlin goes to summer time on 2027-03-28.
  expect(opens("2027-03-25T12:00:00Z", "EUW1")).toBe("2027-03-26T15:00:00.000Z");
  expect(opens("2027-03-30T12:00:00Z", "EUW1")).toBe("2027-04-02T14:00:00.000Z");
});
