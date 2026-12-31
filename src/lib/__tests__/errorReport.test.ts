import { describe, expect, it } from "vitest";
import form from "../../../.github/ISSUE_TEMPLATE/bug.yml?raw";
import { DESCRIPTION_MAX, factLines, issueUrl, reportText, switchPrivate } from "../errorReport";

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

describe("the switch for private lines", () => {
  const lines = ["a", "rose 1", "b", "c", "rose 2", "d"].map((text) => ({ text, private: text.startsWith("rose") }));
  const text = (...l: string[]) => l.join("\n");

  it("puts them in their place and takes them out again", () => {
    const on = switchPrivate(text("a", "b", "c", "d"), lines, true);
    expect(on.text).toBe(text("a", "rose 1", "b", "c", "rose 2", "d"));
    expect(switchPrivate(on.text, on.lines, false)).toEqual({ text: text("a", "b", "c", "d"), lines });
  });
  it("never brings back a line the player deleted or changed", () => {
    const on = switchPrivate(text("a", "c changed", "d"), lines, true);
    expect(on.text.split("\n").filter((l) => !l.startsWith("rose"))).toEqual(["a", "c changed", "d"]);
    // One private line deleted, too: gone for good.
    const off = switchPrivate(on.text.replace("rose 1\n", ""), on.lines, false);
    expect(off.text).not.toMatch(/rose|b/);
    expect(switchPrivate(off.text, off.lines, true).text).not.toMatch(/rose 1|b/);
  });
  it("takes a changed private line out with the others", () => {
    const off = switchPrivate(text("a", "about r.", "b", "c", "rose 2", "d"), lines, false);
    expect(off.text).toBe(text("a", "b", "c", "d"));
    expect(switchPrivate(off.text, off.lines, true).text).toBe(text("a", "b", "c", "rose 2", "d"));
  });
  it("leaves an emptied text empty", () => {
    expect(switchPrivate("", lines, false).text).toBe("");
  });
});
