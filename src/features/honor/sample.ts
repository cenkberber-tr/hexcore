// Dev app only: builds a 4-ally + 5-opponent sample honor ballot from your last match,
// or falls back to a static roster if the client isn't open.
import type { HonorBallot, HonorCandidate } from "@/lib/honor";
import { isTauri, lcu } from "@/lib/lcu";
import { getMatchDetail } from "@/lib/matchAnalytics";
import type { MatchHistory } from "@/lib/types";
import { useHonor } from "@/stores/honor";

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;

const FALLBACK_BALLOT: HonorBallot = {
  gameId: 9001,
  totalVotes: 3,
  honoredPuuids: [],
  allies: [
    { puuid: "sample-a1", riotIdGameName: "Kuzey", championId: 64, role: "JUNGLE" },
    { puuid: "sample-a2", riotIdGameName: "Lumina", championId: 103, role: "MIDDLE" },
    { puuid: "sample-a3", riotIdGameName: "Vesper", championId: 222, role: "BOTTOM" },
    { puuid: "sample-a4", riotIdGameName: "Soren", championId: 412, role: "UTILITY" },
  ],
  opponents: [
    { puuid: "sample-e1", riotIdGameName: "Bora", championId: 157, role: "TOP" },
    { puuid: "sample-e2", riotIdGameName: "Kael", championId: 234, role: "JUNGLE" },
    { puuid: "sample-e3", riotIdGameName: "Mirei", championId: 99, role: "MIDDLE" },
    { puuid: "sample-e4", riotIdGameName: "Rivenge", championId: 145, role: "BOTTOM" },
    { puuid: "sample-e5", riotIdGameName: "Nox", championId: 111, role: "UTILITY" },
  ],
};

export async function startHonorSample() {
  if (!isTauri()) {
    useHonor.getState().setSample(FALLBACK_BALLOT);
    return;
  }
  try {
    const me = await lcu.get<{ puuid: string }>("/lol-summoner/v1/current-summoner");
    const history = await lcu.get<MatchHistory>(
      "/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19",
    );
    const last = history.games.games.find((g) => g.gameMode !== "TFT" && g.gameMode !== "PRACTICETOOL");
    const detail = last ? await getMatchDetail(last.gameId) : null;
    if (!detail) {
      useHonor.getState().setSample(FALLBACK_BALLOT);
      return;
    }
    const idByPid = new Map(detail.participantIdentities.map((p) => [p.participantId, p.player]));
    const mePart = detail.participants.find((p) => idByPid.get(p.participantId)?.puuid === me.puuid);
    const myTeamId = mePart?.teamId ?? 100;

    const toCandidate = (p: (typeof detail.participants)[number], idx: number): HonorCandidate => {
      const player = idByPid.get(p.participantId);
      return {
        puuid: player?.puuid || `sample-${p.participantId}`,
        riotIdGameName: player?.gameName || `Player ${idx + 1}`,
        championId: p.championId,
        role: p.stats.teamPosition || ROLES[idx % ROLES.length],
      };
    };

    const allies = detail.participants
      .filter((p) => p.teamId === myTeamId && idByPid.get(p.participantId)?.puuid !== me.puuid)
      .slice(0, 4)
      .map(toCandidate);
    const opponents = detail.participants
      .filter((p) => p.teamId !== myTeamId)
      .slice(0, 5)
      .map(toCandidate);

    if (allies.length === 0 && opponents.length === 0) {
      useHonor.getState().setSample(FALLBACK_BALLOT);
      return;
    }

    useHonor.getState().setSample({
      gameId: detail.gameId,
      totalVotes: 3,
      honoredPuuids: [],
      allies,
      opponents,
    });
  } catch {
    useHonor.getState().setSample(FALLBACK_BALLOT);
  }
}
