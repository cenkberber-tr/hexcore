import { beforeEach, expect, it, vi } from "vitest";
import { lookForSkinSales } from "@/hooks/useSkinSales";
import { lcu } from "@/lib/lcu";
import { percentOff, salesToLookAt, skinSales, stillTold } from "@/lib/skinSales";
import type { CatalogItem, Sale } from "@/lib/store";
import { useFavorites } from "@/stores/favorites";
import { useNotifications } from "@/stores/notifications";
import { useToldSales } from "@/stores/toldSales";

vi.mock("@/lib/lcu", () => ({ lcu: { get: vi.fn() }, isTauri: () => false, subscribe: vi.fn() }));

const END = "2099-01-05T20:00:00.000Z";
const sale = (itemId: number, cost: number, endDate = END, inventoryType = "CHAMPION_SKIN"): Sale => ({ item: { inventoryType, itemId }, sale: { endDate, prices: [{ cost, currency: "RP", discount: 0 }] } });
const skin = (itemId: number, rp: number, owned = false): CatalogItem => ({ itemId, inventoryType: "CHAMPION_SKIN", name: `Skin ${itemId}`, owned, active: true, prices: [{ cost: rp, currency: "RP" }] });
const now = Date.UTC(2026, 11, 31);

it("looks only at starred skins whose sale runs and wasn't told", () => {
  const sales = [sale(1001, 500), sale(1002, 500), sale(1003, 500, "2026-12-30T00:00:00Z"), sale(1004, 500), sale(1001, 90, END, "SUMMONER_ICON")];
  expect(salesToLookAt([1001, 1003, 1004], sales, [`1004:${END}`], now).map((s) => s.item.itemId)).toEqual([1001]);
});

it("tells of skins you don't own that cost less, the biggest discount first", () => {
  const found = skinSales([sale(1, 675), sale(2, 487), sale(3, 500), sale(4, 1350)], [skin(1, 1350), skin(2, 975), skin(3, 975, true), skin(4, 1350), skin(9, 100)]);
  expect(found.map((s) => [s.skinId, s.price, s.was, percentOff(s)])).toEqual([[2, 487, 975, 50], [1, 675, 1350, 50]]);
});

it("forgets sales that are over", () => {
  expect(stillTold(["1:2026-12-01T00:00:00Z", `2:${END}`, "3:"], now)).toEqual([`2:${END}`, "3:"]);
});

const answers = (phase: string) =>
  vi.mocked(lcu.get).mockImplementation((async (path: string) => (path.includes("gameflow") ? phase : path.includes("sales") ? [sale(1, 675)] : [skin(1, 1350)])) as never);
beforeEach(() => {
  vi.mocked(lcu.get).mockReset();
  useFavorites.setState({ skins: [1] });
  useToldSales.setState({ told: [] });
  useNotifications.setState({ items: [], toasts: [] });
});

it("tells each sale once, and asks for the big list only then", async () => {
  answers("None");
  expect(await lookForSkinSales()).toBe(true);
  expect(await lookForSkinSales()).toBe(true);
  expect(useNotifications.getState().items).toHaveLength(1);
  expect(useNotifications.getState().items[0]!.detail).toContain("Skin 1");
  expect(vi.mocked(lcu.get).mock.calls.filter(([p]) => p.includes("lol-catalog"))).toHaveLength(1);
});

it("waits while a game is on, and says nothing for an account that left", async () => {
  answers("InProgress");
  expect(await lookForSkinSales()).toBe(false);
  answers("Lobby");
  await lookForSkinSales(() => false);
  expect(useNotifications.getState().items).toHaveLength(0);
  expect(useToldSales.getState().told).toEqual([]);
});
