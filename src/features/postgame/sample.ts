// Dev app only: your last Summoner's Rift or Howling Abyss match, shown as the end-of-game screen
// would show it. Nothing is sent to the client from a sample.
import { lcu } from "@/lib/lcu";
import { getMatchDetail } from "@/lib/matchAnalytics";
import { fromHistory } from "@/lib/postGame";
import type { MatchHistory } from "@/lib/types";
import { usePostGame } from "@/stores/postGame";

interface ClientMap {
  id: number;
  gameMode: string;
  gameMutator?: string;
  name: string;
  assets: Record<string, string>;
}

export async function startPostGameSample() {
  const me = await lcu.get<{ puuid: string }>("/lol-summoner/v1/current-summoner");
  const history = await lcu.get<MatchHistory>("/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19");
  const last = history.games.games.find((g) => g.gameMode !== "TFT" && g.gameMode !== "PRACTICETOOL");
  const detail = last ? await getMatchDetail(last.gameId) : null;
  if (!detail) throw new Error("No recent match to show");
  const game = fromHistory(detail, me.puuid);
  const maps = await lcu.get<ClientMap[]>("/lol-maps/v2/maps").catch(() => []);
  const map = maps.find((m) => m.gameMode === detail.gameMode && !m.gameMutator) ?? maps.find((m) => m.gameMode === detail.gameMode);
  const won = game.result === "victory";
  usePostGame.getState().setLeft(null);
  usePostGame.getState().setSample({
    game,
    // Made up: the client only tells the change of a game that has just ended.
    lp: { gameId: game.gameId, notifyReason: "NONE", tier: "EMERALD", division: "III", leaguePoints: won ? 61 : 22, leaguePointsDelta: won ? 23 : -17 },
    place: { mapName: map?.name, mapIcon: won ? map?.assets["icon-victory"] : (map?.assets["icon-defeat-v2"] ?? map?.assets["icon-defeat"]), queueId: detail.queueId },
  });
}
