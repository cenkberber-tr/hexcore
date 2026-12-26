import { expect, it } from "vitest";
import { roseTookPengu } from "@/lib/clientIntegration";

it("goes back into the client only when Rose had just closed", () => {
  const now = 1_000_000;
  expect(roseTookPengu(now - 1000, false, now)).toBe(true);
  expect(roseTookPengu(now, true, now)).toBe(false);
  expect(roseTookPengu(now - 120_000, false, now)).toBe(false);
  expect(roseTookPengu(0, false, now)).toBe(false);
});
