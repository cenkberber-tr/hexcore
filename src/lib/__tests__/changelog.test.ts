import { describe, expect, it } from "vitest";
import pkg from "../../../package.json";
import { CHANGELOG, isNextVersion, parseVersion } from "../changelog";

describe("version rule", () => {
  it("moves exactly one part up by one", () => {
    expect(isNextVersion("0.1.0", "0.1.1")).toBe(true);
    expect(isNextVersion("0.1.4", "0.2.0")).toBe(true);
    expect(isNextVersion("0.9.3", "1.0.0")).toBe(true);
    expect(isNextVersion("0.1.0", "0.1.2")).toBe(false);
    expect(isNextVersion("0.1.4", "0.2.4")).toBe(false);
    expect(isNextVersion("0.9.3", "1.0.3")).toBe(false);
    expect(isNextVersion("0.1.0", "0.1.0")).toBe(false);
    expect(isNextVersion("0.1", "0.1.1")).toBe(false);
  });
});

describe("changelog", () => {
  it("starts with the app's version", () => {
    expect(CHANGELOG[0]?.version).toBe(pkg.version);
  });
  it("lists every release newest first, each one step after the one before", () => {
    for (const r of CHANGELOG) expect(parseVersion(r.version), r.version).not.toBeNull();
    for (let i = 0; i + 1 < CHANGELOG.length; i++) expect(isNextVersion(CHANGELOG[i + 1]!.version, CHANGELOG[i]!.version), CHANGELOG[i]!.version).toBe(true);
  });
  it("has notes for every release", () => {
    for (const r of CHANGELOG) expect(r.notes.length, r.version).toBeGreaterThan(0);
  });
});
