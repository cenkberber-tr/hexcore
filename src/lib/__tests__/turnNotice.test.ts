import { expect, it } from "vitest";
import { myTurn } from "@/hooks/useTurnNotice";
import type { ChampSelectSession } from "@/lib/types";

const session = (phase: string, actor: number, more = {}) => ({ localPlayerCellId: 2, timer: { phase }, actions: [[{ id: 9, actorCellId: actor, type: "pick", isInProgress: true, completed: false, championId: 0, ...more }]] }) as unknown as ChampSelectSession;

it("knows your turn from the others', and from planning", () => {
  expect(myTurn(session("BAN_PICK", 2))).toEqual({ id: 9, type: "pick" });
  expect(myTurn(session("BAN_PICK", 3))).toBeNull();
  expect(myTurn(session("PLANNING", 2))).toBeNull();
  expect(myTurn(session("BAN_PICK", 2, { completed: true }))).toBeNull();
  expect(myTurn(null)).toBeNull();
});
