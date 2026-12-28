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
    expect(localizeUnit("% of target's maximum health", "tr")).toBe("% hedefin azami canının");
    expect(localizeUnit("% per 100 of Sona's AP", "tr")).toBe("% her 100 Sona YG'si için");
  });

  it("repairs the double-encoded multiplication sign", () => {
    expect(localizeUnit("Ã—", "en")).toBe("×");
  });

  it("formats per-rank values with units", () => {
    expect(formatLeveling({ attribute: "Trap Duration", modifiers: [{ values: [30, 35, 40], units: ["seconds", "seconds", "seconds"] }] }, "tr")).toBe(
      "30 / 35 / 40 sn",
    );
  });

  it("writes Turkish values as the client does", () => {
    const tr = (values: number[], unit: string) => formatLeveling({ attribute: "", modifiers: [{ values, units: [unit] }] }, "tr");
    expect(tr([60], "% bonus AD")).toBe("%60 İlave SG");
    expect(tr([2.5, 3], "% AP")).toBe("%2,5 / 3 YG");
    expect(tr([30], "%")).toBe("%30");
    expect(tr([4], "% per 100 AP")).toBe("her 100 YG için %4");
    expect(tr([5], "% AP per 100 bonus health")).toBe("her 100 İlave Can için %5 YG");
    expect(tr([4, 5], "%  of target's maximum health")).toBe("hedefin azami canının %4 / 5");
    expect(tr([6], "% (+ 0.55% per 100 AP) of the target's maximum health")).toBe("hedefin azami canının %6 (her 100 YG için +%0,55)");
    expect(tr([3], "% (+ 1 / 1.5 / 2% per 100 AD) of target's maximum health")).toBe("hedefin azami canının %3 (her 100 SG için +%1 / 1,5 / 2)");
    expect(tr([3], "   per 4% critical strike chance")).toBe("her %4 kritik vuruş şansı için 3");
    expect(formatLeveling({ attribute: "", modifiers: [{ values: [60], units: ["% bonus AD"] }] }, "en")).toBe("60% bonus AD");
  });
});
