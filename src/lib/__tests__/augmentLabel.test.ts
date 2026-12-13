import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { augmentLabel, type ClientAugment } from "../augments";

const aug = (augmentNameId: string, nameTRA: string): ClientAugment => ({
  id: 1,
  augmentNameId,
  nameTRA,
  augmentSmallIconPath: "",
  rarity: "kSilver",
});

describe("augmentLabel", () => {
  it("names the Pentakill event augments by song and ability, and fills the blank generic one", () => {
    expect(augmentLabel(aug("GoH_PentakillAug_Q", "HEAVY"), 3170, "Yetenek güçlendirme")).toBe("Pentakill · HEAVY (Q)");
    expect(augmentLabel(aug("GoH_PentakillAug_R", "DOOM"), 3173, "Yetenek güçlendirme")).toBe("Pentakill · DOOM (R)");
    expect(augmentLabel(aug("GoH_PentakillAug_Generic", "   "), 3176, "Yetenek güçlendirme")).toBe("Pentakill · Yetenek güçlendirme");
  });

  it("keeps real names and falls back to a readable id", () => {
    expect(augmentLabel(aug("ARAM_Escapade", "Kaçamak"), 1, "x")).toBe("Kaçamak");
    expect(augmentLabel(aug("ARAM_MissingPingAugment", "???"), 1424, "x")).toBe("Missing Ping Augment");
    expect(augmentLabel(undefined, 99, "x")).toBe("#99");
  });
});
