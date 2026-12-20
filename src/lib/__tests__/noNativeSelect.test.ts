import { describe, expect, it } from "vitest";

const tsxFiles = import.meta.glob<string>("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("no native <select> elements", () => {
  it("contains zero raw <select tags in any src/**/*.tsx file", () => {
    const entries = Object.entries(tsxFiles);
    expect(entries.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const [file, source] of entries) {
      const lines = source.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/<select\b/.test(line)) {
          offenders.push(`${file}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(offenders).toEqual([]);
  });
});
