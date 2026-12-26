import { beforeEach, describe, expect, it, vi } from "vitest";
import { lcu } from "@/lib/lcu";
import { myChampion } from "@/lib/champSelectLogic";
import { chosenByHand, lastRunes, writeRunes, type RunePage } from "@/lib/runes";
import type { ChampSelectSession } from "@/lib/types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const RUNES = { primaryStyleId: 8000, subStyleId: 8100, perkIds: [1, 2, 3, 4, 5, 6, 7, 8, 9] };

/** A client with some rune pages: what it takes, and what is in use. */
function client(opts: { pages?: Partial<RunePage>[]; free?: boolean; temporary?: boolean }) {
  const pages = (opts.pages ?? []).map((p, i) => ({ id: i + 1, name: `Page ${i + 1}`, isEditable: true, selectedPerkIds: [], ...p })) as RunePage[];
  let current = pages[0]?.id ?? 0;
  let next = 100;
  vi.spyOn(lcu, "get").mockImplementation((async (path: string) => {
    if (path.endsWith("/pages")) return pages;
    if (path.endsWith("/inventory")) return { canAddCustomPage: !!opts.free };
    if (path.endsWith("/currentpage")) return pages.find((p) => p.id === current);
    throw new Error(path);
  }) as typeof lcu.get);
  vi.spyOn(lcu, "post").mockImplementation((async (_: string, body: RunePage) => {
    if (body.isTemporary ? opts.temporary === false : !opts.free) throw new Error("refused");
    const made = { ...body, id: next++, isEditable: true };
    pages.push(made);
    return made;
  }) as typeof lcu.post);
  vi.spyOn(lcu, "put").mockImplementation((async (path: string, body: unknown) => {
    if (path.endsWith("/currentpage")) current = body as number;
    else Object.assign(pages.find((p) => path.endsWith(`/${p.id}`))!, body);
  }) as typeof lcu.put);
  return { pages, current: () => pages.find((p) => p.id === current)! };
}

describe("putting runes on", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("needs no free slot: a temporary page, and your own stay as they were", async () => {
    const c = client({ pages: [{ name: "Mine" }, { name: "Mine too" }], free: false });
    await writeRunes(RUNES, 103);
    expect(c.current()).toMatchObject({ isTemporary: true, name: "Hexcore", selectedPerkIds: RUNES.perkIds });
    expect(c.pages.slice(0, 2).map((p) => p.selectedPerkIds)).toEqual([[], []]);
  });
  it("writes over a kept page named after the app", async () => {
    const c = client({ pages: [{ name: "Mine" }, { name: "Hexcore" }], free: true });
    expect(await writeRunes(RUNES)).toBe(2);
    expect(c.pages).toHaveLength(2);
    expect(c.current().selectedPerkIds).toEqual(RUNES.perkIds);
  });
  it("makes a page of its own where temporary ones are refused", async () => {
    const c = client({ pages: [{ name: "Mine" }], free: true, temporary: false });
    await writeRunes(RUNES);
    expect(c.current().isTemporary).toBeFalsy();
    expect(c.current().selectedPerkIds).toEqual(RUNES.perkIds);
  });
  it("says so when there is no way", async () => {
    client({ pages: [{ name: "Mine" }], free: false, temporary: false });
    await expect(writeRunes(RUNES)).rejects.toThrow("NO_FREE_PAGE");
  });
});

describe("the champion you will play", () => {
  const session = (me: { championId?: number; championPickIntent?: number }, actions: { championId: number; completed: boolean }[] = []) =>
    ({
      localPlayerCellId: 0,
      myTeam: [{ cellId: 0, championId: 0, ...me }],
      theirTeam: [],
      actions: [actions.map((a, id) => ({ id, actorCellId: 0, type: "pick", isInProgress: false, ...a }))],
    }) as unknown as ChampSelectSession;
  it("follows a trade or bench swap after locking in", () => {
    expect(myChampion(session({ championId: 22 }, [{ championId: 103, completed: true }]))).toEqual({ id: 22, locked: true });
  });
  it("is the one given to you where nobody picks", () => {
    expect(myChampion(session({ championId: 22 }))).toEqual({ id: 22, locked: true });
  });
  it("is the hovered or declared one before that", () => {
    expect(myChampion(session({ championPickIntent: 5 }, [{ championId: 0, completed: false }]))).toEqual({ id: 5, locked: false });
    expect(myChampion(session({}, [{ championId: 7, completed: false }]))).toEqual({ id: 7, locked: false });
  });
});

describe("runes made by hand", () => {
  const page = (id: number, name: string, selectedPerkIds: number[]) => ({ id, name, selectedPerkIds });
  const app = [1, 2, 3];
  beforeEach(() => Object.assign(lastRunes, { pageId: 7, perkIds: app.join(), championId: 103, byHand: null }));

  it("are kept when Hexcore's own page was edited", () => {
    expect(chosenByHand(page(7, "Hexcore", [1, 2, 4]), 103, true, null, [])).toBe(true);
    expect(chosenByHand(page(7, "Hexcore", [3, 2, 1]), 103, true, null, [])).toBe(false);
  });
  it("are kept when another page was put on, but Hexcore's follows another champion", () => {
    expect(chosenByHand(page(2, "Mine", app), 103, true, null, [])).toBe(true);
    expect(chosenByHand(page(7, "Hexcore", [1, 2, 4]), 86, true, null, [])).toBe(false);
  });
  it("count before the first write too, unless the client only dropped its page", () => {
    const start = page(2, "Mine", [5, 6]);
    expect(chosenByHand(page(2, "Mine", [5, 6]), 103, false, start, [2, 3])).toBe(false);
    expect(chosenByHand(page(2, "Mine", [5, 9]), 103, false, start, [2, 3])).toBe(true);
    expect(chosenByHand(page(3, "Other", [1]), 103, false, start, [2, 3])).toBe(true);
    expect(chosenByHand(page(3, "Other", [1]), 103, false, start, [3])).toBe(false);
  });
});
