import { describe, expect, it } from "vitest";
import form from "../../../.github/ISSUE_TEMPLATE/bug.yml?raw";
import { DESCRIPTION_MAX, factLines, issueUrl, reportText } from "../errorReport";

describe("problem report", () => {
  it("fills GitHub's form in", () => {
    const url = new URL(issueUrl(" Dostlar görünmüyor\nikinci satır & # ", "Hexcore: 0.3.4"));
    expect(url.origin + url.pathname).toBe("https://github.com/cenkberber-tr/hexcore/issues/new");
    expect(url.searchParams.get("title")).toBe("Dostlar görünmüyor");
    expect(url.searchParams.get("what")).toBe("Dostlar görünmüyor\nikinci satır & #");
    expect(url.searchParams.get("system")).toBe("Hexcore: 0.3.4");
  });
  it("stays short enough for an address, and never cuts an emoji in half", () => {
    expect(issueUrl("ş".repeat(5000), "x".repeat(5000)).length).toBeLessThan(8000);
    expect(() => issueUrl("a" + "😀".repeat(DESCRIPTION_MAX), "")).not.toThrow();
  });
  it("names fields the form has", () => {
    for (const id of ["what", "system", "log"]) expect(form).toContain(`id: ${id}\n`);
  });
  it("leaves empty facts and parts out", () => {
    expect(factLines([["Client", null], ["Page", "loot"]])).toBe("Page: loot");
    expect(reportText("", "Page: loot", "")).toBe("Page: loot");
  });
});
