import { beforeEach, describe, expect, it, vi } from "vitest";
import { liveCalls } from "@/features/champselect/model";
import { lcu } from "@/lib/lcu";

vi.mock("@/lib/lcu", () => ({ lcu: { get: vi.fn(), patch: vi.fn(), post: vi.fn() }, isTauri: () => false }));

const MINE = "/lol-champ-select/v1/session/my-selection";

describe("choosing a skin through the client", () => {
  beforeEach(() => vi.clearAllMocks());

  it("browsing on quickly is no failure", async () => {
    // The client already stands on the second skin when the first choice is answered.
    vi.mocked(lcu.get).mockResolvedValue({ localPlayerCellId: 0, myTeam: [{ cellId: 0, selectedSkinId: 63002 }], actions: [] });
    vi.mocked(lcu.patch).mockResolvedValue(null);
    await expect(Promise.all([liveCalls.skin(63001), liveCalls.skin(63002)])).resolves.toBeDefined();
    expect(vi.mocked(lcu.patch).mock.calls).toEqual([
      [MINE, { selectedSkinId: 63001 }],
      [MINE, { selectedSkinId: 63002 }],
    ]);
  });

  it("still says so when the client refuses", async () => {
    vi.mocked(lcu.patch).mockRejectedValue(new Error("refused"));
    await expect(liveCalls.skin(63001)).rejects.toThrow("refused");
  });
});
