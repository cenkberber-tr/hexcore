// Chat presence as the client colours it: green online, blue in a game (or
// champion select, queue), red away or busy, grey on mobile or offline.

import { tk } from "@/i18n";
import type { Friend } from "@/lib/types";

export type Presence = "online" | "ingame" | "away" | "mobile" | "offline";

/** The fields of `/lol-chat/v1/me` the shell reads. */
export interface ChatMe {
  availability: string;
  statusMessage?: string;
  lol?: { gameStatus?: string };
}

export const PRESENCE_TEXT: Record<Presence, string> = {
  online: tk("Online"),
  ingame: tk("In game"),
  away: tk("Away"),
  mobile: tk("Riot Mobile"),
  offline: tk("Offline"),
};

export function presenceOf(p: Pick<Friend, "availability"> & { lol?: { gameStatus?: string } }): Presence {
  if (p.availability === "offline") return "offline";
  if (p.availability === "mobile") return "mobile";
  const s = p.lol?.gameStatus ?? "";
  if (s === "inGame" || s === "championSelect" || s === "inQueue" || p.availability === "dnd") return "ingame";
  if (p.availability === "away") return "away";
  return "online";
}

/** Sort order inside a friend folder, the client's: online (open lobbies first, see SocialPanel), playing, on mobile, away, offline. */
export const PRESENCE_ORDER: Record<Presence, number> = { online: 0, ingame: 1, mobile: 2, away: 3, offline: 4 };
