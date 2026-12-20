// Dev app only: your last Summoner's Rift or Howling Abyss match, shown as the end-of-game screen
// would show it. Nothing is sent to the client from a sample.
import { lcu } from "@/lib/lcu";
import { getMatchDetail } from "@/lib/matchAnalytics";
import { fromHistory } from "@/lib/postGame";
import type { MatchHistory } from "@/lib/types";
import { gameChallenges, type GameChallenge, type MasteryUpdate, type PassBanner } from "@/lib/progression";
import { usePostGame, type SampleProgress } from "@/stores/postGame";

interface ClientMap {
  id: number;
  gameMode: string;
  gameMutator?: string;
  name: string;
  assets: Record<string, string>;
}

/** The Progression tab of that match: what the client still has of it, and the pass as it stands. */
async function progressOf(gameId: number, me: string, party: string[]): Promise<SampleProgress> {
  const maybe = <T,>(path: string) => lcu.get<T>(path).catch(() => undefined);
  const [challenges, notices, events] = await Promise.all([
    maybe<Record<string, GameChallenge>>(`/lol-challenges/v1/my-updated-challenges/${gameId}`),
    maybe<MasteryUpdate & { gameId: number }>("/lol-champion-mastery/v1/notifications"),
    maybe<{ eventId: string; eventInfo?: { eventType?: string; seasonPassSubType?: string } }[]>("/lol-event-hub/v1/events"),
  ]);
  const pass = events?.find((e) => e.eventInfo?.eventType === "kSeasonPass" && e.eventInfo.seasonPassSubType === "Default");
  const banner = pass && (await maybe<PassBanner>(`/lol-event-hub/v1/events/${encodeURIComponent(pass.eventId)}/objectives-banner`));
  return {
    challenges: gameChallenges(challenges),
    mastery: notices?.gameId === gameId ? notices : undefined,
    // Made up: 834, to see a level gained.
    pass: banner ? { banner, before: (banner.rewardTrackProgress?.passProgress ?? 0) - 834 } : undefined,
    xp: { currentLevel: 664, experienceEarned: 620, experienceTotal: 1840, nextLevelXp: 2880, boostXpEarned: 180 },
    party: { readyPlayers: party.slice(0, 2), eogPlayers: [me], leftPlayers: party.slice(2, 3), partySize: 4 },
    honors: party.slice(0, 2).map((senderPuuid) => ({ senderPuuid })),
  };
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
  const mates = game.teams.find((x) => x.mine)?.players.filter((p) => !p.local).map((p) => p.puuid) ?? [];
  const progress = await progressOf(game.gameId, me.puuid, mates);
  usePostGame.getState().setLeft(null);
  usePostGame.getState().setSample({
    game,
    progress,
    // Made up: the client only tells the change of a game that has just ended.
    lp: ["ARAM", "KIWI"].includes(game.gameMode) ? undefined : { gameId: game.gameId, notifyReason: "NONE", tier: "EMERALD", division: "III", leaguePoints: won ? 61 : 22, leaguePointsDelta: won ? 23 : -17 },
    place: { mapId: map?.id, mapName: map?.name, mapArt: map?.assets["gameflow-background-dark"] || map?.assets["gameflow-background"], mapIcon: won ? map?.assets["icon-victory"] : (map?.assets["icon-defeat-v2"] ?? map?.assets["icon-defeat"]), queueId: detail.queueId },
  });
}
