import { expect, it } from "vitest";
import { benchLocked } from "@/features/champselect/benchQueue";
import { BRAVERY_ID, isChoice, myChampion } from "@/lib/champSelectLogic";
import type { ChampSelectSession } from "@/lib/types";

it("counts Bravery as chosen, and nothing else below zero", () => {
  expect([22, BRAVERY_ID, 0, -1, -2, undefined].map(isChoice)).toEqual([true, true, false, false, false, false]);
  expect([benchLocked("FINALIZATION", BRAVERY_ID, false), benchLocked("FINALIZATION", 0, false)]).toEqual([false, true]);
});

it("is locked in once its pick is done", () => {
  const session = {
    localPlayerCellId: 0,
    myTeam: [{ cellId: 0, championId: BRAVERY_ID }],
    theirTeam: [],
    actions: [[{ id: 1, actorCellId: 0, type: "pick", championId: BRAVERY_ID, completed: true, isInProgress: false }]],
  } as unknown as ChampSelectSession;
  expect(myChampion(session)).toEqual({ id: BRAVERY_ID, locked: true });
});
