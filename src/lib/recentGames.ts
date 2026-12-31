// A player's last 20 games: Profile › Match History, what you play, the most played champion's background. The client's own list can be short: after a
// new start it held only the games of that day (2026-12-27), whatever range was asked for. What it
// leaves out is found in Riot's match history service, and each of those games is then read from the
// client, so results, items and details are the client's for all of them.
import { useEffect, useMemo, useState } from "react";
import { fetchSgpPage, fetchSgpRows } from "./matchAnalytics";
import { isTauri, lcu } from "./lcu";
import type { CurrentSummoner, MatchDetail, MatchGame } from "./types";

export const RECENT = 20;

/** Both lists as one, newest first; a game both have is the client's. */
export function joinRecent<G extends { gameId: number; gameCreation: number }>(client: G[], more: G[]): G[] {
  const has = new Set(client.map((g) => g.gameId));
  return [...client, ...more.filter((g) => !has.has(g.gameId))].sort((a, b) => b.gameCreation - a.gameCreation).slice(0, RECENT);
}

/** The client's record of a game, with only this player in it as in its list; null where it has none of them. */
export function onlyPlayer(detail: MatchDetail | null, puuid: string): MatchGame | null {
  const id = detail?.participantIdentities?.find((x) => x.player?.puuid === puuid)?.participantId;
  const p = id === undefined ? undefined : detail!.participants.find((x) => x.participantId === id);
  return p ? ({ ...detail, participants: [p] } as unknown as MatchGame) : null;
}

/**
 * The champions of your last games, newest first; a short list of the client's is filled in from the
 * match history service (only the champions are read, not the games).
 */
export async function recentChampions(client: MatchGame[], puuid: string, more = (id: string) => fetchSgpRows(id, 0, RECENT)): Promise<{ championId: number }[]> {
  const own = client.map((g) => ({ gameId: g.gameId, gameCreation: g.gameCreation, championId: g.participants[0]?.championId ?? 0 }));
  if (own.length >= RECENT) return joinRecent(own, []);
  const rows = await more(puuid)
    .then((r) => r.rows)
    // The client's own list stands then.
    .catch(() => []);
  return joinRecent(own, rows.map((r) => ({ gameId: r.id, gameCreation: r.at, championId: r.championId })));
}

/** Games read before; they never change. */
const read = new Map<string, MatchGame>();

async function missingGames(puuid: string, have: Set<number>): Promise<MatchGame[]> {
  const { games } = await fetchSgpPage(puuid, 0, RECENT);
  return Promise.all(
    games
      .filter((g) => !have.has(g.gameId))
      .map(async (g) => {
        const key = `${puuid}:${g.gameId}`;
        const known = read.get(key);
        if (known) return known;
        const whole = onlyPlayer(await lcu.get<MatchDetail>(`/lol-match-history/v1/games/${g.gameId}`).catch(() => null), puuid);
        if (whole) read.set(key, whole);
        return whole ?? g;
      }),
  );
}

/**
 * `client`: the client's list, undefined while it loads. `puuid`: null for yourself.
 * `filling`: more may still come.
 */
export function useRecentGames(client: MatchGame[] | undefined, puuid: string | null): { games: MatchGame[]; filling: boolean } {
  const [more, setMore] = useState<{ of: string | null; games: MatchGame[] } | null>(null);
  const [asked, setAsked] = useState<MatchGame[] | null>(null);
  const short = !!client && client.length < RECENT && isTauri();
  useEffect(() => {
    if (!client || !short) return;
    let alive = true;
    void (async () => {
      const id = puuid ?? (await lcu.get<CurrentSummoner>("/lol-summoner/v1/current-summoner")).puuid;
      return missingGames(id, new Set(client.map((g) => g.gameId)));
    })()
      .then((games) => alive && setMore({ of: puuid, games }))
      // The client's own list stands then.
      .catch(() => undefined)
      .finally(() => alive && setAsked(client));
    return () => void (alive = false);
  }, [client, short, puuid]);
  const games = useMemo(() => joinRecent(client ?? [], client && more?.of === puuid ? more.games : []), [client, more, puuid]);
  return { games, filling: short && asked !== client };
}
