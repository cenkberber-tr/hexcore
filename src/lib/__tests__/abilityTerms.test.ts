import { describe, expect, it } from "vitest";
import { formatLeveling, localizeAttribute, localizeUnit } from "../abilityData";

describe("ability wording", () => {
  it("uses the Turkish table for Meraki attributes", () => {
    expect(localizeAttribute("Trap Duration", "tr")).toBe("Tuzak Süresi");
    expect(localizeAttribute("Reduced Damage", "tr")).toBe("Azaltılmış Hasar");
    expect(localizeAttribute("Headshot Damage Increase", "tr")).toBe("Tam Kafadan Hasar Artışı");
    expect(localizeAttribute("Trap Duration", "en")).toBe("Trap Duration");
  });

  it("translates units, including possessives", () => {
    expect(localizeUnit("seconds", "tr")).toBe("sn");
    expect(localizeUnit("% of target's maximum health", "tr")).toBe("% hedefin azami canı");
    expect(localizeUnit("% per 100 of Sona's AP", "tr")).toBe("% her 100 Sona AP'si için");
  });

  it("repairs the double-encoded multiplication sign", () => {
    expect(localizeUnit("Ã—", "en")).toBe("×");
  });

  it("formats per-rank values with units", () => {
    expect(formatLeveling({ attribute: "Trap Duration", modifiers: [{ values: [30, 35, 40], units: ["seconds", "seconds", "seconds"] }] }, "tr")).toBe(
      "30 / 35 / 40 sn",
    );
  });
});
