import { describe, expect, it } from "vitest";

const conf = Object.values(import.meta.glob<string>("/src-tauri/tauri.conf.json", { query: "?raw", import: "default", eager: true }))[0]!;
const csp = (JSON.parse(conf) as { app: { security: { csp: string } } }).app.security.csp;
const rule = (name: string) => csp.split(";").map((r) => r.trim().split(/\s+/)).find(([n]) => n === name) ?? [];

describe("the release's page rules", () => {
  // The dev app has none: what they block shows only in a release's own window.
  it("let in what the kept art answers with, from its server here", () => {
    for (const kind of ["img-src", "media-src", "font-src"]) {
      expect(rule(kind)).toContain("https://raw.communitydragon.org");
      expect(rule(kind)).toContain("http://127.0.0.1:47311");
    }
  });
});
