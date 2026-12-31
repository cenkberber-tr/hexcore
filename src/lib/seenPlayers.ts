// Persisted local memory of players seen in recent profiles and matches,
// giving instant 0 ms autocomplete suggestions without external autocomplete toggles.
import { create } from "zustand";
import { persist } from "@/stores/persist";

export interface SeenPlayer {
  /** "Name#TAG". */
  id: string;
  puuid?: string;
  /** Server label, e.g. "TR", "EUW". */
  region?: string;
  profileIconId?: number;
  level?: number;
  /** Previous Riot IDs observed for this same PUUID (case-preserving). */
  aliases?: string[];
  seenAt: number;
  /** When they went by `id`, as far as is known (epoch ms). */
  namedAt?: number;
}

/** `at`: when the name was theirs, for one out of an old match; now without it. */
export type Sighting = Omit<SeenPlayer, "seenAt" | "namedAt"> & { at?: number };

/** About your last sixty games' players. */
const MAX_SEEN = 600;

/**
 * Version 1 could attach other players' names as aliases (teammates matched by champion,
 * Riot IDs that changed hands): drop all aliases, they are learned again from real PUUIDs.
 */
export function migrateSeenPlayers(persisted: unknown, version: number): { players: SeenPlayer[] } {
  const state = (persisted ?? { players: [] }) as { players?: SeenPlayer[] };
  const players = state.players ?? [];
  return { players: version < 2 ? players.map(({ aliases: _aliases, ...rest }) => rest) : players };
}

export const useSeenPlayers = create<{
  players: SeenPlayer[];
  record: (entries: Sighting[]) => void;
}>()(
  persist(
    (set) => ({
      players: [],
      record: (entries) =>
        set((state) => {
          const valid = entries.filter((e) => e.id && e.id.includes("#"));
          if (!valid.length) return state;
          const byKey = new Map<string, SeenPlayer>();
          const byPuuid = new Map<string, string>();
          for (const existing of state.players) {
            const k = existing.id.toLowerCase();
            byKey.set(k, existing);
            if (existing.puuid && !existing.puuid.startsWith("ext:")) {
              byPuuid.set(existing.puuid, k);
            }
          }
          const now = Date.now();
          for (const e of valid) {
            const key = e.id.toLowerCase();
            const realPuuid = e.puuid && !e.puuid.startsWith("ext:") ? e.puuid : undefined;
            const prevByKey = byKey.get(key);
            const prevPuuidKey = realPuuid ? byPuuid.get(realPuuid) : undefined;
            const prevByPuuid = prevPuuidKey ? byKey.get(prevPuuidKey) : undefined;
            const at = e.at ?? now;
            // Matches are read from the newest back: an older one tells a name they had before.
            if (prevByPuuid && prevPuuidKey !== key && at < (prevByPuuid.namedAt ?? 0)) {
              const known = prevByPuuid.aliases ?? [];
              if (!known.some((a) => a.toLowerCase() === key)) byKey.set(prevPuuidKey!, { ...prevByPuuid, aliases: [...known, e.id].slice(0, 6) });
              continue;
            }
            // A Riot ID can pass to another account after a rename: the earlier holder's
            // aliases stay with the earlier holder (only the same PUUID carries them over).
            const sameHolder = !!prevByKey && (!realPuuid || !prevByKey.puuid || prevByKey.puuid === realPuuid);

            const rawAliases = [
              ...(sameHolder ? (prevByKey?.aliases ?? []) : []),
              ...(prevByPuuid?.aliases ?? []),
              ...(prevByPuuid && prevPuuidKey && prevPuuidKey !== key ? [prevByPuuid.id] : []),
            ];
            if (prevPuuidKey && prevPuuidKey !== key) {
              byKey.delete(prevPuuidKey);
            }

            const aliasMap = new Map<string, string>();
            for (const a of rawAliases) {
              const ak = a.trim().toLowerCase();
              if (ak && ak !== key && !aliasMap.has(ak)) aliasMap.set(ak, a.trim());
            }
            const aliases = [...aliasMap.values()].slice(0, 6);

            const prevSame = sameHolder ? prevByKey : undefined;
            const resolvedPuuid = realPuuid ?? prevSame?.puuid ?? prevByPuuid?.puuid;
            byKey.set(key, {
              id: e.id,
              puuid: resolvedPuuid,
              region: e.region || prevSame?.region || prevByPuuid?.region,
              profileIconId: e.profileIconId || prevSame?.profileIconId || prevByPuuid?.profileIconId,
              level: e.level || prevSame?.level || prevByPuuid?.level,
              aliases: aliases.length ? aliases : undefined,
              seenAt: now,
              namedAt: Math.max(at, prevSame?.namedAt ?? 0),
            });
            if (resolvedPuuid && !resolvedPuuid.startsWith("ext:")) {
              byPuuid.set(resolvedPuuid, key);
            }
          }
          const merged = [...byKey.values()]
            .sort((a, b) => b.seenAt - a.seenAt)
            .slice(0, MAX_SEEN);
          return { players: merged };
        }),
    }),
    {
      name: "hexcore.seen-players",
      version: 2,
      migrate: migrateSeenPlayers,
    },
  ),
);

let waiting: Sighting[] = [];

/** Notes players seen. A page of matches brings them one match at a time: they are saved together, a moment later. */
export function recordSeenPlayers(entries: Sighting[]): void {
  if (!entries.length) return;
  if (!waiting.length) setTimeout(flushSeenPlayers, 300);
  waiting.push(...entries);
}

/** Saves the ones still waiting now. */
export function flushSeenPlayers(): void {
  const all = waiting;
  waiting = [];
  if (all.length) useSeenPlayers.getState().record(all);
}

/** Resolve a real PUUID by current Riot ID or previously recorded alias. */
export function findSeenPuuid(riotId: string): string | undefined {
  const key = riotId.trim().toLowerCase();
  if (!key) return undefined;
  flushSeenPlayers();
  const hit = useSeenPlayers
    .getState()
    .players.find((p) => p.id.toLowerCase() === key || p.aliases?.some((a) => a.toLowerCase() === key));
  return hit?.puuid && !hit.puuid.startsWith("ext:") ? hit.puuid : undefined;
}
