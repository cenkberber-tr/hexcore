// Ban suggestions for champion select: the champions you lose to most when they
// are on the other team, from your own season matches.
import type { MatchDetail } from "./types";

export interface BanThreat {
  championId: number;
  /** Your games with this champion on the enemy team. */
  games: number;
  /** Your wins in those games. */
  wins: number;
  /** Your win rate against it, 0..100. */
  winRate: number;
}

const RIFT_QUEUES = new Set([400, 420, 430, 440, 480, 490]);

/**
 * Enemy champions ranked by how badly you do against them: lowest win rate first,
 * more games first on a tie. Only Summoner's Rift games count (the only map with
 * bans), remakes are skipped, and a champion needs `minGames` games against you.
 */
export function banThreats(details: MatchDetail[], myPuuids: (string | undefined)[], minGames = 3): BanThreat[] {
  const mine = new Set(myPuuids.filter((p): p is string => !!p));
  if (mine.size === 0) return [];
  const per = new Map<number, { games: number; wins: number }>();
  for (const d of details) {
    if (d.gameDuration < 300 || !RIFT_QUEUES.has(d.queueId)) continue;
    const me = d.participantIdentities.find((i) => mine.has(i.player.puuid));
    if (!me) continue;
    const myPart = d.participants.find((p) => p.participantId === me.participantId);
    if (!myPart) continue;
    const won = !!myPart.stats.win;
    for (const p of d.participants) {
      if (p.teamId === myPart.teamId || p.championId <= 0) continue;
      const cur = per.get(p.championId) ?? { games: 0, wins: 0 };
      cur.games++;
      if (won) cur.wins++;
      per.set(p.championId, cur);
    }
  }
  return [...per.entries()]
    .filter(([, v]) => v.games >= minGames)
    .map(([championId, v]) => ({ championId, ...v, winRate: (v.wins / v.games) * 100 }))
    .sort((a, b) => a.winRate - b.winRate || b.games - a.games);
}

export interface ChampionRecord {
  games: number;
  wins: number;
}

/** Your own games and wins with each champion, remakes left out. */
export function championRecords(details: MatchDetail[], myPuuids: (string | undefined)[]): Map<number, ChampionRecord> {
  const mine = new Set(myPuuids.filter((p): p is string => !!p));
  const out = new Map<number, ChampionRecord>();
  for (const d of details) {
    if (d.gameDuration < 300) continue;
    const id = d.participantIdentities.find((i) => mine.has(i.player.puuid))?.participantId;
    const me = d.participants.find((p) => p.participantId === id);
    if (!me || me.championId <= 0) continue;
    const cur = out.get(me.championId) ?? { games: 0, wins: 0 };
    cur.games++;
    if (me.stats.win) cur.wins++;
    out.set(me.championId, cur);
  }
  return out;
}
