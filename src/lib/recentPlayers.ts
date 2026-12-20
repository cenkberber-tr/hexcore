// The players of your last few games, as the client lists them
// (/lol-match-history/v1/recently-played-summoners). Pure: who is shown, and in what order.

export interface RecentPlayer {
  puuid: string;
  summonerId: number;
  gameName: string;
  tagLine: string;
  /** The champion they played in that game. */
  championId: number;
  gameId: number;
  /** ISO time the game was made. */
  gameCreationDate: string;
}

export interface RecentPlayers {
  /** The ones you honored, which the client lists first. */
  honored: RecentPlayer[];
  played: RecentPlayer[];
}

/**
 * Newest game first, everyone once (by their newest game), without the players in `hidden` and
 * those the client has no name for.
 */
export function recentPlayers(list: RecentPlayer[] | undefined, hidden: ReadonlySet<string>, honoredPuuids: ReadonlySet<string>): RecentPlayers {
  const seen = new Set<string>();
  const shown = [...(list ?? [])]
    .sort((a, b) => Date.parse(b.gameCreationDate) - Date.parse(a.gameCreationDate))
    .filter((p) => {
      if (!p.puuid || !p.gameName || hidden.has(p.puuid) || seen.has(p.puuid)) return false;
      seen.add(p.puuid);
      return true;
    });
  return { honored: shown.filter((p) => honoredPuuids.has(p.puuid)), played: shown.filter((p) => !honoredPuuids.has(p.puuid)) };
}
