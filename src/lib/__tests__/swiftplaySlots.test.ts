import { beforeEach, expect, it, vi } from "vitest";
import type { QuickPlaySlot } from "@/lib/types";

const OLD = [8008, 8009, 9103, 8017, 8233, 8236, 5005, 5008, 5011];
const FLEET = [8021, 8009, 9103, 8014, 8233, 8236, 5005, 5008, 5001];
const perks = (perkIds: number[]) => JSON.stringify({ perkIds, perkStyle: 8000, perkSubStyle: 8200 });
const page = (id: number, ids: number[], isTemporary = true) => ({ id, name: `p${id}`, isTemporary, primaryStyleId: 8000, subStyleId: 8200, selectedPerkIds: ids });
const slot = (championId: number, ids: number[]): QuickPlaySlot => ({ championId, positionPreference: "BOTTOM", skinId: 0, spell1: 4, spell2: 21, perks: perks(ids) });

/** The client as measured: a pick whose runes are on no page falls back to the old ones. */
const client = vi.hoisted(() => ({ slots: [] as unknown[], pages: [] as { selectedPerkIds: number[] }[], calls: [] as string[], saved: null as unknown }));
vi.mock("@/lib/lcu", () => ({
  lcu: {
    get: vi.fn(async (u: string) => {
      if (u === "/lol-perks/v1/pages") return client.pages;
      if (u === "/lol-lobby/v2/lobby") return { gameConfig: { queueId: 480 }, localMember: { playerSlots: client.slots } };
      if (u.includes("lol-quick-play")) return { data: { slotsByQueueId: { 2300: ["brawl"] } } };
      throw new Error(u);
    }),
    post: vi.fn(async (_: string, body: { selectedPerkIds: number[] }) => (client.calls.push("page"), client.pages.push(body))),
    put: vi.fn(async (u: string, body: unknown) => {
      if (u.includes("lol-quick-play")) return void (client.saved = body);
      client.calls.push("slots");
      client.slots = (body as QuickPlaySlot[]).map((s) => (client.pages.some((p) => p.selectedPerkIds.join() === JSON.parse(s.perks).perkIds.join()) ? s : { ...s, perks: "reverted" }));
    }),
  },
}));
vi.mock("@/lib/gameData", () => ({ loadGameData: async (f: string) => (f === "perks.json" ? [{ id: 8021, name: "Fleet Footwork" }] : [{ id: 222, name: "Jinx" }]) }));
const { fitSmite, readRunes, writeSlots } = await import("@/lib/swiftplaySlots");

beforeEach(() => {
  client.slots = [slot(555, OLD), slot(222, OLD)];
  client.pages = [page(1, OLD)];
  client.calls = [];
});
const put = (i: number, ids: number[]) => writeSlots((now) => now.map((s, j) => (j === i ? { ...s, perks: perks(ids) } : s)));

it("makes a page with the runes before it writes the pick", async () => {
  await put(1, FLEET);
  expect(client.calls).toEqual(["page", "slots"]);
  expect(client.pages[1]).toMatchObject({ name: "Jinx - Fleet Footwork", isTemporary: true, selectedPerkIds: FLEET, recommendationChampionId: 222 });
  expect((client.slots as QuickPlaySlot[]).map((s) => readRunes(s.perks)?.perkIds[0])).toEqual([8008, 8021]);
  expect(client.saved).toMatchObject({ data: { slotsByQueueId: { 2300: ["brawl"], 480: client.slots } }, schemaVersion: 1 });
});

it("makes none when a page has them already, your own too", async () => {
  client.pages = [page(1, OLD), page(2, FLEET, false)];
  await put(0, FLEET);
  expect(client.calls).toEqual(["slots"]);
});

it("starts each write from what the one before it left", async () => {
  await Promise.all([put(0, FLEET), put(1, FLEET)]);
  expect((client.slots as QuickPlaySlot[]).map((s) => readRunes(s.perks)?.perkIds[0])).toEqual([8021, 8021]);
});

it("puts Smite on in the jungle and takes it off elsewhere", () => {
  const spells = (positionPreference: string, spell1: number, spell2: number) => {
    const s = { ...slot(222, OLD), positionPreference, spell1, spell2 };
    fitSmite(s);
    return [s.spell1, s.spell2];
  };
  expect([spells("JUNGLE", 4, 14), spells("JUNGLE", 14, 4), spells("JUNGLE", 11, 4)]).toEqual([[4, 11], [11, 4], [11, 4]]);
  expect([spells("TOP", 4, 11), spells("TOP", 11, 14), spells("TOP", 12, 4)]).toEqual([[4, 14], [4, 14], [12, 4]]);
});

it("reads runes only when they are whole", () => {
  expect([readRunes(""), readRunes("{}"), readRunes("x"), readRunes(perks([1, 2]))]).toEqual([null, null, null, null]);
});
