// Local archive for Riot SGP special game modes (e.g. ARAM: Mayhem / queueId 2400)
// that Riot's public third-party APIs do not expose while offline. Opening a player
// while League is running caches their special-mode games and scoreboards locally.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getCachedMatchDetail, primeMatchDetailCache } from "./matchAnalytics";
import type { MatchDetail, MatchGame } from "./types";

interface ArchivedEntry {
  game: MatchGame;
  detail?: MatchDetail;
}

const MAX_GAMES_PER_PLAYER = 40;
const MAX_PLAYERS = 10;

export const isSpecialArchiveMode = (g: MatchGame): boolean =>
  g.queueId === 2400 || g.gameMode === "KIWI";

export const useSpecialMatchCache = create<{
  byPuuid: Record<string, ArchivedEntry[]>;
  record: (puuid: string, entries: ArchivedEntry[]) => void;
}>()(
  persist(
    (set) => ({
      byPuuid: {},
      record: (puuid, entries) =>
        set((state) => {
          if (!puuid || !entries.length) return state;
          const next = { ...state.byPuuid };
          const existing = next[puuid] ?? [];
          const byId = new Map<number, ArchivedEntry>();
          for (const e of existing) byId.set(e.game.gameId, e);
          for (const e of entries) {
            const prev = byId.get(e.game.gameId);
            byId.set(e.game.gameId, {
              game: e.game,
              detail: e.detail ?? prev?.detail,
            });
          }
          next[puuid] = [...byId.values()]
            .sort((a, b) => b.game.gameCreation - a.game.gameCreation)
            .slice(0, MAX_GAMES_PER_PLAYER);
          const keys = Object.keys(next);
          if (keys.length > MAX_PLAYERS) {
            for (const oldKey of keys.slice(0, keys.length - MAX_PLAYERS)) {
              if (oldKey !== puuid) delete next[oldKey];
            }
          }
          return { byPuuid: next };
        }),
    }),
    { name: "hexcore.special-matches", version: 1 },
  ),
);

export function archiveSpecialMatches(puuid: string, games: MatchGame[]): void {
  if (!puuid || puuid.startsWith("ext:") || !games.length) return;
  const special = games.filter(isSpecialArchiveMode);
  if (!special.length) return;
  const entries: ArchivedEntry[] = special.map((game) => ({
    game,
    detail: getCachedMatchDetail(game.gameId) ?? undefined,
  }));
  useSpecialMatchCache.getState().record(puuid, entries);
}

export function getArchivedSpecialMatches(puuid: string): MatchGame[] {
  if (!puuid || puuid.startsWith("ext:")) return [];
  const entries = useSpecialMatchCache.getState().byPuuid[puuid] ?? [];
  for (const e of entries) {
    if (e.detail) primeMatchDetailCache(e.detail);
  }
  return entries.map((e) => e.game);
}
