// Dev app only: your last Summoner's Rift or Howling Abyss match, shown as the end-of-game screen
// would show it. Nothing is sent to the client from a sample.
import { lcu } from "@/lib/lcu";
import { getMatchDetail } from "@/lib/matchAnalytics";
import { arenaTeams, fromHistory } from "@/lib/postGame";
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
  // A real match before a custom one: only that one has its progression.
  const played = history.games.games.filter((g) => g.gameMode !== "TFT" && g.gameMode !== "PRACTICETOOL");
  const last = played.find((g) => g.queueId > 0 && g.gameDuration >= 300) ?? played[0];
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

/** A made-up Arena 3x6 game: six teams of three, you third. */
export async function startArenaPostGameSample() {
  const augments = await lcu.get<{ id: number; rarity?: string }[]>("/lol-game-data/assets/v1/cherry-augments.json").catch(() => []);
  const real = augments.filter((a) => a.id > 0 && a.rarity);
  const names = ["Lumina", "Kuzey", "Vesper", "Soren", "Bora", "Uzun Bir Oyuncu Adı", "Mirei", "Rivenge", "Nox", "Atlas", "Deniz", "Poyraz", "Lodos", "Çınar", "Yakamoz", "Yaman", "Rüzgar", "Pelin"];
  const champions = [103, 64, 412, 266, 222, 234, 99, 145, 111, 122, 157, 238, 86, 54, 555, 201, 777, 233];
  // Each team's place, the first one yours.
  const places = [3, 1, 5, 2, 6, 4];
  const player = (i: number) => {
    const team = Math.floor(i / 3);
    const left = 7 - places[team]!;
    return {
      puuid: "", summonerId: 0, name: names[i]!, tag: "HEX", bot: false, local: i === 0, leaver: i === 14, championId: champions[i]!, level: 12 + left, spells: [4, 14] as [number, number],
      items: [3006, 3031, 3036, 3072, left > 2 ? 3085 : 0, left > 4 ? 3094 : 0, 0], augments: real.length ? Array.from({ length: Math.min(6, 2 + left) }, (_, k) => real[(i * 17 + k * 31) % real.length]!.id) : [],
      stats: { kills: 2 + ((i * 5) % 9) + left, deaths: 3 + ((i * 3) % 6), assists: 1 + ((i * 7) % 11), totalDamageDealtToChampions: 9_000 + ((i * 7919) % 14_000) + left * 3_000, goldEarned: 9_500 + left * 1_400 + i * 35, playerSubteamId: team + 1, subteamPlacement: places[team]! },
    };
  };
  const players = names.map((_, i) => player(i));
  const store = usePostGame.getState();
  store.setLeft(null);
  store.setSample({
    game: {
      gameId: -30, seconds: 1384, endedAt: Date.now(), gameMode: "CHERRY", gameType: "MATCHED_GAME", ranked: false, queueType: "CHERRY", result: "place", place: 3, record: null,
      teams: arenaTeams(players),
    },
    place: { mapId: 30, mapName: "Rings of Wrath", queueId: 1750 },
  });
}
