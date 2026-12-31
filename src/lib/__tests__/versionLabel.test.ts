import { expect, it } from "vitest";
import { versionLabel } from "@/lib/versionLabel";

it("marks the dev app's version only", () => {
  expect(versionLabel("0.3.4", true)).toBe("0.3.4 TEST");
  expect(versionLabel("0.3.4", false)).toBe("0.3.4");
});
