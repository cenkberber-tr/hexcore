// Which matches a player's numbers are made of. Custom lobbies and the Practice Tool stay in the
// match history, but 135,000 gold against bots is no record and a bot is nobody to play with.
import type { MatchGame } from "./types";

/** The client's own custom queues (3140 Practice Tool, 3270 ARAM: Mayhem…); 0 is an old custom game. */
const isCustomQueue = (id: number) => id === 0 || (id >= 3100 && id < 3400);

export function isCustomMatch(g: Pick<MatchGame, "queueId" | "gameMode" | "gameType">): boolean {
  return g.gameType === "CUSTOM_GAME" || (g.gameMode || "").toUpperCase() === "PRACTICETOOL" || isCustomQueue(g.queueId);
}

/** A bot's place in a match: named after its champion, "Malphite #BOT". */
export function isBot(p: { puuid?: string; tagLine?: string }): boolean {
  return (p.tagLine || "").toUpperCase() === "BOT" || (p.puuid || "").toUpperCase() === "BOT" || /^0[0-]*$/.test(p.puuid || "");
}
