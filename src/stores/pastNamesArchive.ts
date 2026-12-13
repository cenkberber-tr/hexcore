// Local archive of every Riot ID / legacy summoner name ever discovered for a player.
// Match-history sources forget old games over time (the client keeps ~2 years, OP.GG and
// U.GG less), so names found once are kept here and keep showing up after the sources
// have dropped them. Each record is ~100 bytes and the archive is capped at
// MAX_ARCHIVED_PLAYERS players (oldest-updated dropped first), so it stays well under 1 MB.
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { isEvidencedPastName, mergePastNameSources, type PastNameRecord } from "@/lib/matchAnalytics";

export interface ArchivedPlayerNames {
  names: PastNameRecord[];
  updatedAt: number;
}

export const MAX_ARCHIVED_PLAYERS = 2000;
const MAX_NAMES_PER_PLAYER = 50;

/**
 * Archive keys for a player. Riot issues different PUUIDs per API key (client vs OP.GG/U.GG),
 * so every known PUUID is a key. Names are never keys: a Riot ID can pass to another account,
 * which would inherit the earlier holder's names.
 */
export function pastNameArchiveKeys(opts: {
  puuids: (string | undefined)[];
  platformId: string;
  gameName: string;
  tagLine: string;
}): string[] {
  const keys = opts.puuids
    .filter((p): p is string => !!p && !p.startsWith("ext:"))
    .map((p) => `puuid:${p}`);
  return [...new Set(keys)];
}

/** Merge name records case-insensitively, keeping the widest date range and the largest match count. */
export function mergeArchivedNames(...lists: PastNameRecord[][]): PastNameRecord[] {
  const acc = new Map<string, PastNameRecord>();
  for (const list of lists) {
    for (const rec of list) {
      const clean = rec.name.trim();
      if (!clean) continue;
      const k = clean.toLowerCase();
      const prev = acc.get(k);
      if (!prev) {
        acc.set(k, { ...rec, name: clean, ...(rec.sources ? { sources: [...rec.sources] } : {}) });
        continue;
      }
      const sources = mergePastNameSources(prev.sources, rec.sources);
      acc.set(k, {
        name: (rec.lastSeen ?? 0) >= (prev.lastSeen ?? 0) ? clean : prev.name,
        games: Math.max(prev.games, rec.games),
        firstSeen:
          prev.firstSeen && rec.firstSeen ? Math.min(prev.firstSeen, rec.firstSeen) : (prev.firstSeen ?? rec.firstSeen),
        lastSeen:
          prev.lastSeen && rec.lastSeen ? Math.max(prev.lastSeen, rec.lastSeen) : (prev.lastSeen ?? rec.lastSeen),
        ...(sources ? { sources } : {}),
      });
    }
  }
  return [...acc.values()]
    .sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0) || b.games - a.games)
    .slice(0, MAX_NAMES_PER_PLAYER);
}

/**
 * Version 1 kept name-keyed entries and names without evidence (OP.GG's internal summoner
 * name after Riot IDs, teammates matched by champion): keep only PUUID entries and evidenced names.
 */
export function migratePastNamesArchive(persisted: unknown, version: number): { players: Record<string, ArchivedPlayerNames> } {
  const state = (persisted ?? { players: {} }) as { players?: Record<string, ArchivedPlayerNames> };
  if (version >= 2) return { players: state.players ?? {} };
  const players: Record<string, ArchivedPlayerNames> = {};
  for (const [key, entry] of Object.entries(state.players ?? {})) {
    if (!key.startsWith("puuid:")) continue;
    const names = (entry?.names ?? []).filter(isEvidencedPastName);
    if (names.length) players[key] = { names, updatedAt: entry.updatedAt };
  }
  return { players };
}

interface PastNamesArchiveStore {
  players: Record<string, ArchivedPlayerNames>;
  /** Merge `names` into every key's archive entry. */
  record: (keys: string[], names: PastNameRecord[]) => void;
  /** All archived names stored under any of `keys`. */
  lookup: (keys: string[]) => PastNameRecord[];
  clear: () => void;
}

export const usePastNamesArchive = create<PastNamesArchiveStore>()(
  persist(
    (set, get) => ({
      players: {},
      record: (keys, names) => {
        names = names.filter(isEvidencedPastName);
        if (!keys.length || !names.length) return;
        set((s) => {
          const players = { ...s.players };
          const now = Date.now();
          const merged = mergeArchivedNames(...keys.map((k) => players[k]?.names ?? []), names);
          for (const k of keys) players[k] = { names: merged, updatedAt: now };
          const entries = Object.entries(players);
          if (entries.length > MAX_ARCHIVED_PLAYERS) {
            entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
            return { players: Object.fromEntries(entries.slice(0, MAX_ARCHIVED_PLAYERS)) };
          }
          return { players };
        });
      },
      lookup: (keys) => mergeArchivedNames(...keys.map((k) => get().players[k]?.names ?? [])),
      clear: () => set({ players: {} }),
    }),
    {
      name: "hexcore.past-names-archive",
      version: 2,
      migrate: (persisted, version) => migratePastNamesArchive(persisted, version) as PastNamesArchiveStore,
    },
  ),
);
