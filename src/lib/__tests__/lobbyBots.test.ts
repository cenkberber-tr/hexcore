import { beforeEach, expect, it, vi } from "vitest";
import { addBots, type LobbyBot } from "@/lib/lobbyBots";
import { lcu } from "@/lib/lcu";
import { settleGame } from "@/lib/clientSettings";

const bot = (championId: number, teamId = "200"): LobbyBot => ({ championId, teamId, botDifficulty: "MEDIUM", position: "MIDDLE" });
beforeEach(() => void vi.restoreAllMocks());

it("adds a bot the client dropped once more, and no other", async () => {
  const there: LobbyBot[] = [];
  let calls = 0;
  vi.spyOn(lcu, "post").mockImplementation((async (_: string, b: LobbyBot) => {
    if (++calls !== 2) there.push(b);
  }) as typeof lcu.post);
  const team = (id: string) => there.filter((b) => b.teamId === id).map((b) => ({ isBot: true, botChampionId: b.championId }));
  vi.spyOn(lcu, "get").mockImplementation((async () => ({ gameConfig: { customTeam100: team("100"), customTeam200: team("200") } })) as unknown as typeof lcu.get);
  await addBots([bot(1), bot(22), bot(22), bot(1, "100")]);
  expect(calls).toBe(5);
  expect(there.map((b) => `${b.teamId}:${b.championId}`).sort()).toEqual(["100:1", "200:1", "200:22", "200:22"]);
});

it("lets go of a changed game setting once the client holds it", () => {
  const draft = { HUD: { Scale: 0.5, Names: true }, Volume: { Master: 0.2 } };
  expect(settleGame(draft, { HUD: { Scale: 0.5, Names: false }, Volume: { Master: 0.9 } })).toEqual({ HUD: { Names: true }, Volume: { Master: 0.2 } });
  expect(settleGame(draft, { HUD: { Scale: 1 } })).toBe(draft);
});
