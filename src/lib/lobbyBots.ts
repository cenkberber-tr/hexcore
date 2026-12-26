// Putting bots into a custom lobby. The client sometimes drops one of a quick series of calls (seen
// with "fill with bots"), so what isn't there afterwards is added again, at most twice more.
import { lcu } from "./lcu";
import type { Lobby } from "./types";

export interface LobbyBot {
  championId: number;
  botDifficulty: string;
  teamId: string;
  position: string;
}

/** Those of `wanted` that aren't in the lobby, each counted once. */
export function missingBots(wanted: LobbyBot[], lobby: Pick<Lobby, "gameConfig">): LobbyBot[] {
  const there = new Map<string, number>();
  for (const [team, members] of [["100", lobby.gameConfig.customTeam100], ["200", lobby.gameConfig.customTeam200]] as const)
    for (const m of members ?? []) if (m.isBot && m.botChampionId) there.set(`${team}:${m.botChampionId}`, (there.get(`${team}:${m.botChampionId}`) ?? 0) + 1);
  return wanted.filter((b) => {
    const key = `${b.teamId}:${b.championId}`;
    const n = there.get(key) ?? 0;
    if (n > 0) there.set(key, n - 1);
    return n === 0;
  });
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function addBots(wanted: LobbyBot[]): Promise<void> {
  let left = wanted;
  for (let pass = 0; pass < 3 && left.length > 0; pass++) {
    for (let i = 0; i < left.length; i++) {
      if (i > 0) await pause(pass === 0 ? 50 : 150);
      await lcu.post("/lol-lobby/v1/lobby/custom/bots", { ...left[i]!, botUuid: crypto.randomUUID() }).catch(() => undefined);
    }
    await pause(300);
    const now = await lcu.get<Lobby>("/lol-lobby/v2/lobby").catch(() => null);
    if (!now) return;
    left = missingBots(wanted, now);
  }
}
