import { expect, it } from "vitest";
import { OFFER_MS, tradesClosed, tradeStep } from "@/features/champselect/tradeQueue";

it("closes trades only while a team picks from cards", () => {
  const at = (phase: string, cards: boolean) => tradesClosed({ allowSubsetChampionPicks: cards, timer: { phase } } as Parameters<typeof tradesClosed>[0]);
  expect([at("BAN_PICK", true), at("FINALIZATION", true), at("BAN_PICK", false)]).toEqual([true, false, false]);
});

it("asks for the waited trade the moment it can be had", () => {
  const s = { closed: false, phase: "FINALIZATION", swapOpen: false, offered: true, openFor: 0 };
  expect(tradeStep(s)).toBe("send");
  expect(tradeStep({ ...s, closed: true, phase: "BAN_PICK" })).toBe("wait");
  // Somebody else's request is open.
  expect(tradeStep({ ...s, swapOpen: true, openFor: OFFER_MS + 1 })).toBe("wait");
  // The client's list comes a moment later, or never has it.
  expect(tradeStep({ ...s, offered: false, openFor: 200 })).toBe("wait");
  expect(tradeStep({ ...s, offered: false, openFor: OFFER_MS + 1 })).toBe("drop");
  expect(tradeStep({ ...s, phase: "GAME_STARTING" })).toBe("drop");
});
