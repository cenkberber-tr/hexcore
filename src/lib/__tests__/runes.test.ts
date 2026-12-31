import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lcu } from "@/lib/lcu";
import { myChampion } from "@/lib/champSelectLogic";
import { chosenByHand, lastRunes, markRunesByHand, perksKey, pickSecondary, runesByHand, takenByClient, writeRunes, type RunePage } from "@/lib/runes";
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
  it("goes on a page of its own when a slot is free: the client writes over temporary ones", async () => {
    const c = client({ pages: [{ name: "Mine" }], free: true });
    const id = await writeRunes(RUNES, 238);
    expect(c.current()).toMatchObject({ id, name: "Hexcore", selectedPerkIds: RUNES.perkIds });
    expect(c.current().isTemporary).toBeFalsy();
    await writeRunes({ ...RUNES, perkIds: [9, 8, 7, 6, 5, 4, 3, 2, 1] }, 86);
    expect(c.pages).toHaveLength(2);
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

describe("the mark on runes chosen by hand", () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is in the saved state, where Hexcore's own window sees what was chosen inside the client", () => {
    markRunesByHand(238);
    expect(runesByHand()).toBe(238);
    expect([...saved.keys()]).toEqual(["hexcore.runes-by-hand"]);
    markRunesByHand(null);
    expect(runesByHand()).toBeNull();
  });
  it("counts where the page alone says nothing: Hexcore's page replaced by another of its own", () => {
    // The last game's temporary page was in use at the start; choosing runes put a new one in its place.
    const start = { id: 7, name: "Hexcore", selectedPerkIds: [1] };
    expect(chosenByHand({ id: 8, name: "Hexcore", selectedPerkIds: [2] }, 238, false, start, [2, 8])).toBe(false);
    markRunesByHand(238);
    expect(runesByHand()).toBe(238);
  });
  it("knows a temporary page the client turned into its own pick, and nothing else", async () => {
    vi.restoreAllMocks();
    client({ pages: [{ name: "Mine" }], free: false });
    const id = await writeRunes(RUNES, 238);
    const page = { id, name: "Zed - First Strike", isTemporary: true, selectedPerkIds: [8369, 2, 3, 4, 5, 6, 7, 8, 9] };
    expect(takenByClient(page)).toMatchObject({ pageId: id, perkIds: RUNES.perkIds });
    expect(takenByClient({ ...page, name: "Hexcore" })).toBeNull();
    expect(takenByClient({ ...page, id: id + 1 })).toBeNull();
    expect(takenByClient({ ...page, isTemporary: false })).toBeNull();
    expect(takenByClient({ ...page, selectedPerkIds: RUNES.perkIds })).toBeNull();
  });
  it("ends by itself", () => {
    markRunesByHand(238);
    expect(runesByHand(Date.now() + 21 * 60_000)).toBeNull();
  });
});

describe("picking the secondary runes", () => {
  const rows = [
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ];
  const pick = (start: [number, number], ...ids: number[]) => ids.reduce((now, id) => pickSecondary(rows, now, id), start);
  it("lets go of the older pick, whatever was there before and in whichever order", () => {
    for (const start of [[4, 2], [2, 4], [2, 7], [7, 2], [4, 7], [7, 4]] as [number, number][]) expect(pick(start, 1, 6, 9), start.join()).toEqual([6, 9]);
  });
  it("counts a rune changed within its row as the newest", () => {
    expect(pick([1, 4], 2)).toEqual([4, 2]);
    expect(pick([1, 4], 2, 9)).toEqual([2, 9]);
    expect(pick([1, 4], 5)).toEqual([1, 5]);
  });
  it("changes nothing for one already picked, and fills an empty page", () => {
    expect(pick([1, 4], 1)).toEqual([1, 4]);
    expect(pick([0, 0], 1, 6)).toEqual([1, 6]);
  });
  it("doesn't call a page changed for the order of the two", () => {
    expect(perksKey([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(perksKey([1, 2, 3, 4, 6, 5, 7, 8, 9]));
    expect(perksKey([1, 2, 3, 4, 5, 6, 7, 8, 9])).not.toBe(perksKey([1, 2, 4, 3, 5, 6, 7, 8, 9]));
  });
});

describe("runes made by hand", () => {
  const page = (id: number, name: string, selectedPerkIds: number[]) => ({ id, name, selectedPerkIds });
  const app = [1, 2, 3];
  beforeEach(() => Object.assign(lastRunes, { pageId: 7, perkIds: app.join(), championId: 103 }));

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
