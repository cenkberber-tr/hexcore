// Profile Analysis › Teammates: who the player plays with, how it goes with each of them against how it
// goes without, and which champions win together. Pure.
import { isBot, isCustomMatch } from "./countedGames";
import { findMyParticipantInDetail, matchDetailToSummary, type PlayerIdentity } from "./seasonMatchLoader";
import type { MatchDetail, MatchGame } from "./types";

export interface TogetherGame {
  game: MatchGame;
  win: boolean;
  mine: number;
  theirs: number;
  kills: number;
  deaths: number;
  assists: number;
}

export interface Teammate {
  /** Riot's id, or "ext:name#tag" where no source gives one. */
  key: string;
  gameName: string;
  tagLine: string;
  icon: number;
  games: number;
  wins: number;
  winRate: number;
  /** The player's win rate in the counted games without them; null when there is none. */
  without: number | null;
  /** Their own numbers in the games together. */
  kda: number;
  last: number;
  /** Newest first. */
  list: TogetherGame[];
  pairs: Pair[];
}

export interface Pair {
  mine: number;
  theirs: number;
  games: number;
  wins: number;
}

export interface Teams {
  /** Most games together first; one met by chance once isn't listed. */
  mates: Teammate[];
  /** Games with at least one of them, and those with none. */
  together: { games: number; wins: number };
  alone: { games: number; wins: number };
  total: { games: number; wins: number };
}

/** Met this often, somebody is a teammate and not a stranger the queue sent twice. */
export const TEAMMATE_MIN = 3;

const nameKey = (p: { gameName: string; tagLine: string }) => `${p.gameName.trim().toLowerCase()}#${p.tagLine.trim().toLowerCase()}`;
const rate = (wins: number, games: number) => (games ? (wins / games) * 100 : null);

export function teamsOf(details: MatchDetail[], identity: PlayerIdentity): Teams {
  // One source names a player by id, another only by name: the same person either way.
  const idOf = new Map<string, string>();
  for (const d of details) for (const { player: p } of d.participantIdentities) if (p.gameName && p.puuid && !p.puuid.startsWith("ext:")) idOf.set(nameKey(p), p.puuid);

  const by = new Map<string, { gameName: string; tagLine: string; icon: number; last: number; list: TogetherGame[] }>();
  const played: { win: boolean; with: string[] }[] = [];
  for (const d of details) {
    // Arena's own teams of two or three aren't told apart by every source.
    if (d.gameDuration < 300 || isCustomMatch(d) || d.gameMode === "CHERRY") continue;
    const me = findMyParticipantInDetail(d, identity);
    const game = me && matchDetailToSummary(d, identity);
    if (!me || !game || d.participants.length < 2) continue;
    const win = !!me.stats.win;
    const here: string[] = [];
    for (const { participantId, player } of d.participantIdentities) {
      if (participantId === me.participantId || !player.gameName || isBot(player)) continue;
      const p = d.participants.find((x) => x.participantId === participantId);
      if (!p || p.teamId !== me.teamId) continue;
      const key = player.puuid && !player.puuid.startsWith("ext:") ? player.puuid : (idOf.get(nameKey(player)) ?? `ext:${nameKey(player)}`);
      if (here.includes(key)) continue;
      here.push(key);
      const known = by.get(key) ?? { gameName: player.gameName, tagLine: player.tagLine, icon: player.profileIcon, last: 0, list: [] };
      if (d.gameCreation > known.last) Object.assign(known, { gameName: player.gameName, tagLine: player.tagLine || known.tagLine, icon: player.profileIcon || known.icon, last: d.gameCreation });
      known.list.push({ game, win, mine: me.championId, theirs: p.championId, kills: p.stats.kills, deaths: p.stats.deaths, assists: p.stats.assists });
      by.set(key, known);
    }
    played.push({ win, with: here });
  }

  const total = { games: played.length, wins: played.filter((g) => g.win).length };
  const mates = [...by]
    .filter(([, m]) => m.list.length >= TEAMMATE_MIN)
    .map(([key, m]): Teammate => {
      const list = m.list.sort((a, b) => b.game.gameCreation - a.game.gameCreation);
      const wins = list.filter((g) => g.win).length;
      const sum = (of: (g: TogetherGame) => number) => list.reduce((n, g) => n + of(g), 0);
      return {
        key,
        gameName: m.gameName,
        tagLine: m.tagLine,
        icon: m.icon,
        games: list.length,
        wins,
        winRate: rate(wins, list.length)!,
        without: rate(total.wins - wins, total.games - list.length),
        kda: (sum((g) => g.kills) + sum((g) => g.assists)) / Math.max(1, sum((g) => g.deaths)),
        last: m.last,
        list,
        pairs: pairsOf(list),
      };
    })
    .sort((a, b) => b.games - a.games || b.last - a.last);
  const keys = new Set(mates.map((m) => m.key));
  const withOne = played.filter((g) => g.with.some((k) => keys.has(k)));
  const together = { games: withOne.length, wins: withOne.filter((g) => g.win).length };
  return { mates, together, alone: { games: total.games - together.games, wins: total.wins - together.wins }, total };
}

/** The champions played together, most often first. */
export function pairsOf(list: TogetherGame[]): Pair[] {
  const by = new Map<string, Pair>();
  for (const g of list) {
    const key = `${g.mine}-${g.theirs}`;
    const p = by.get(key) ?? { mine: g.mine, theirs: g.theirs, games: 0, wins: 0 };
    p.games++;
    if (g.win) p.wins++;
    by.set(key, p);
  }
  return [...by.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
}

/** Games at the usual rate mixed in, so 3 of 3 doesn't beat 14 of 16 (as in Matchups). */
const PRIOR = 5;
/** Whom the player wins most with, past their usual rate; null when nobody stands out. */
export function bestMate(teams: Teams): Teammate | null {
  const usual = teams.total.games ? teams.total.wins / teams.total.games : 0;
  const sure = (m: Teammate) => (m.wins + PRIOR * usual) / (m.games + PRIOR);
  const best = [...teams.mates].sort((a, b) => sure(b) - sure(a))[0];
  return best && best.games >= 5 && sure(best) > usual + 0.01 ? best : null;
}
