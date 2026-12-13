import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

import { candidates } from "../hdSplash";

const file = (url: string) => url.split("/").slice(-2).join("/");

describe("4K splash file names", () => {
  // These names were found on skins.nerfplz.com on 2026-11-29.
  it("builds the names Nerfplz uses", () => {
    expect(file(candidates(120001, "Blood Knight Hecarim")[0]!)).toBe("120001/blood-knight-hecarim-3840x2160.jpg");
    expect(file(candidates(2035, "Pentakill III: Lost Chapter Olaf")[0]!)).toBe("2035/pentakill-iii-lost-chapter-olaf-3840x2160.jpg");
    expect(file(candidates(15072, "PROJECT: Sivir")[0]!)).toBe("15072/project-sivir-3840x2160.jpg");
  });
  it("tries the other spellings of & and apostrophes, without repeats", () => {
    expect(candidates(20000, "Nunu & Willump").map(file)).toEqual(["20000/nunu-and-willump-3840x2160.jpg", "20000/nunu-willump-3840x2160.jpg"]);
    expect(candidates(145000, "Kai'Sa").map(file)).toEqual(["145000/kaisa-3840x2160.jpg", "145000/kai-sa-3840x2160.jpg"]);
    expect(candidates(120000, "Hecarim")).toHaveLength(1);
  });
});
