import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
const findHdSplash = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@/lib/hdSplash", () => ({ findHdSplash }));
import { fileName, saveSplash } from "@/lib/savePicture";

describe("saving a splash", () => {
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue(true);
    findHdSplash.mockReset();
  });

  it("gives the file a name Windows takes", () => {
    expect(fileName("PROJECT: Ashe")).toBe("PROJECT Ashe");
    expect(fileName("K/DA ALL OUT Ahri")).toBe("K DA ALL OUT Ahri");
    expect(fileName("Dr. Mundo.")).toBe("Dr. Mundo");
    expect(fileName("???")).toBe("Hexcore");
  });

  it("takes the 4K picture when there is one", async () => {
    findHdSplash.mockResolvedValue("https://hd");
    expect(await saveSplash(1, "Annie", "https://riot")).toBe("4K");
    expect(invoke.mock.calls[0]).toEqual(["picture_save", expect.objectContaining({ url: "https://hd", name: "Annie 4K" })]);
  });

  it("takes Riot's when there is none or Nerfplz doesn't answer", async () => {
    findHdSplash.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("offline"));
    for (let i = 0; i < 2; i++) expect(await saveSplash(1, "Annie", "https://riot")).toBe("riot");
    expect(invoke.mock.calls[1]).toEqual(["picture_save", expect.objectContaining({ url: "https://riot", name: "Annie" })]);
  });

  it("says nothing was saved when the window is closed", async () => {
    findHdSplash.mockResolvedValue(null);
    invoke.mockResolvedValue(false);
    expect(await saveSplash(1, "Annie", "https://riot")).toBeNull();
  });
});
