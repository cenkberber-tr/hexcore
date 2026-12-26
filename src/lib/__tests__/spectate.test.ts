import { expect, it } from "vitest";
import { spectateRequest, whyNotSpectate } from "@/lib/spectate";

const config = { isEnabled: true, spectatableQueues: [420, 2400] };
const friend = (lol: Record<string, string>) => ({ gameName: "Yonkou", puuid: "p", lol });

it("lets the client's own queues be watched, from outside a lobby", () => {
  const f = friend({ gameStatus: "inGame", queueId: "2400", gameQueueType: "KIWI", isObservable: "ALL" });
  expect(whyNotSpectate(f, config, true)).toBe("");
  expect(whyNotSpectate(f, config, false)).toBeTruthy();
  expect(whyNotSpectate(friend({ gameStatus: "inGame", queueId: "1" }), config, true)).toBeTruthy();
  expect(whyNotSpectate(friend({ gameStatus: "inQueue" }), config, true)).toBeNull();
});
it("sends all the client sends", () => {
  expect(spectateRequest(friend({ gameStatus: "inGame", gameQueueType: "KIWI", isObservable: "ALL", spectatorKey: "k", puuid: "p" }))).toEqual({ dropInSpectateGameId: "Yonkou", gameQueueType: "KIWI", allowObserveMode: "ALL", puuid: "p", spectatorKey: "k" });
  expect(spectateRequest(friend({ gameStatus: "spectating", dropInSpectateGameId: "Ahri", spectatingTargetPuuid: "a" }))).toMatchObject({ dropInSpectateGameId: "Ahri", puuid: "a" });
});
