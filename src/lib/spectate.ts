// Watching a friend's game, by the client's own rules and with everything its own menu sends
// (rcp-fe-lol-social: isSpectatable, spectateGame).
import { t } from "@/i18n";
import type { Friend } from "@/lib/types";

/** /lol-spectator/v1/spectate/config */
export interface SpectateConfig {
  isEnabled?: boolean;
  spectatableQueues?: number[];
}

const OPEN = ["ALL", "DROPINONLY"];

/** Why this friend's game can't be watched now; "" when it can, null when they are in none. `free`: you are in no lobby or game. */
export function whyNotSpectate(f: Pick<Friend, "lol">, config: SpectateConfig | undefined, free: boolean): string | null {
  const lol = f.lol;
  if (lol?.gameStatus !== "inGame" && !(lol?.gameStatus === "spectating" && lol.dropInSpectateGameId)) return null;
  if (!free) return t("Leave your lobby or game first to watch.");
  if (lol.gameStatus === "spectating") return !lol.isObservable || OPEN.includes(lol.isObservable) ? "" : t("This custom game can't be watched.");
  if (/custom|practice/i.test(lol.gameQueueType ?? "")) return OPEN.includes(lol.isObservable ?? "") ? "" : t("This custom game isn't open to spectators.");
  if (config && (config.isEnabled === false || (config.spectatableQueues && lol.queueId && !config.spectatableQueues.includes(Number(lol.queueId))))) return t("This mode can't be watched right now.");
  return "";
}

/** What the client is asked to start. A friend who is watching a game: that game. */
export function spectateRequest(f: Pick<Friend, "gameName" | "puuid" | "lol">) {
  const lol = f.lol ?? {};
  const watching = lol.gameStatus === "spectating";
  return {
    dropInSpectateGameId: (watching && lol.dropInSpectateGameId) || f.gameName,
    gameQueueType: lol.gameQueueType ?? "",
    allowObserveMode: lol.isObservable || "ALL",
    puuid: (watching ? lol.spectatingTargetPuuid : lol.puuid) || f.puuid,
    spectatorKey: lol.spectatorKey ?? "",
  };
}
