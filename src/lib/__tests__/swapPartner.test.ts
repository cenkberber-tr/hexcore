import { afterEach, expect, it, vi } from "vitest";
import { benchLocked, comes, waitsForTeam } from "@/features/champselect/benchQueue";
import { swapPartner } from "@/features/champselect/swaps";

const cells = (...ids: number[]) => ids.map((cellId) => ({ cellId }));

it("finds the row a swap request is with on either side, and in Arena", () => {
  expect(swapPartner(cells(0, 1, 2, 3, 4), { otherSummonerIndex: 3 })).toBe(3);
  expect(swapPartner(cells(5, 6, 7, 8, 9), { otherSummonerIndex: 3 })).toBe(3);
  // After places were swapped the rows are in pick order, not by cell.
  expect(swapPartner(cells(0, 3, 2, 1, 4), { otherSummonerIndex: 1 })).toBe(1);
  expect(swapPartner(cells(6, 7), { otherSummonerIndex: 7 })).toBe(1);
  expect(swapPartner(cells(0, 1), {})).toBe(-1);
});

afterEach(() => void vi.useRealTimers());

it("keeps others' cards closed until everyone has picked", () => {
  expect([waitsForTeam("BAN_PICK", 22, [22, 64]), waitsForTeam("BAN_PICK", 99, [22, 64]), waitsForTeam("BAN_PICK", 99, null), waitsForTeam("FINALIZATION", 99, [22])]).toEqual([false, true, true, false]);
});

it("counts a card as taken only once it is yours", async () => {
  vi.useFakeTimers();
  let mine = 1;
  setTimeout(() => (mine = 99), 200);
  const got = comes(() => mine === 99);
  const never = comes(() => mine === 5);
  await vi.runAllTimersAsync();
  expect([await got, await never]).toEqual([true, false]);
});

it("closes the bench as the client does", () => {
  expect([benchLocked("BAN_PICK", 0, false), benchLocked("FINALIZATION", 22, true), benchLocked("GAME_STARTING", 22, false), benchLocked("FINALIZATION", 22, false)]).toEqual([true, true, true, false]);
});
