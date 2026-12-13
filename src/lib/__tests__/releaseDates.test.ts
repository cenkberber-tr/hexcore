import { describe, expect, it } from "vitest";
import { catalogDate, patchForDate, patchLabel } from "../releaseDates";
import type { PatchEntry } from "../patchNotes";

const entry = (patch: string, date: string): PatchEntry => ({ title: "", path: `/${patch}`, patch, date, image: null, description: "" });
// Newest first, like the site's list.
const patches = [entry("26.23", "2026-11-17T17:00:00Z"), entry("26.22", "2026-11-03T17:00:00Z"), entry("26.21", "2026-10-20T17:00:00Z")];

describe("release dates", () => {
  it("finds the patch a date falls in", () => {
    expect(patchForDate("2026-11-18", patches)).toBe("26.23");
    expect(patchForDate("2026-11-10", patches)).toBe("26.22");
    // Released the day the notes came out.
    expect(patchForDate("2026-11-03", patches)).toBe("26.22");
    expect(patchForDate("2026-10-01", patches)).toBeNull();
  });

  it("labels old patch numbers", () => {
    expect(patchLabel("1.0.0.131")).toBe("V1.0.0.131");
    expect(patchLabel("14.2")).toBe("14.2");
  });

  it("reads catalog dates in ms or seconds", () => {
    expect(catalogDate(1757462400000)).toBe("2025-09-10");
    expect(catalogDate(1757462400)).toBe("2025-09-10");
    expect(catalogDate(0)).toBeNull();
  });
});
