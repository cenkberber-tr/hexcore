// Persisted favorites list for Profile Analysis, synced with live PUUID/Riot ID updates.
import { create } from "zustand";
import { persist } from "@/stores/persist";

export interface FavoritePlayer {
  /** "Name#TAG". */
  id: string;
  puuid?: string;
  platformId?: string;
  profileIconId?: number;
  addedAt: number;
}

const sameRealPuuid = (a?: string, b?: string) =>
  !!a && !!b && !a.startsWith("ext:") && !b.startsWith("ext:") && a === b;

export const useFavorites = create<{
  items: FavoritePlayer[];
  toggle: (entry: Omit<FavoritePlayer, "addedAt">) => void;
  remove: (id: string) => void;
  clear: () => void;
  isFavorite: (id: string, puuid?: string) => boolean;
  syncIdentity: (oldId: string, newId: string, info?: { puuid?: string; platformId?: string; profileIconId?: number }) => void;
}>()(
  persist(
    (set, get) => ({
      items: [],
      isFavorite: (id, puuid) => {
        const key = id.trim().toLowerCase();
        return get().items.some(
          (x) => x.id.toLowerCase() === key || sameRealPuuid(x.puuid, puuid),
        );
      },
      toggle: (entry) =>
        set((state) => {
          const key = entry.id.trim().toLowerCase();
          if (!key) return state;
          const idx = state.items.findIndex(
            (x) => x.id.toLowerCase() === key || sameRealPuuid(x.puuid, entry.puuid),
          );
          if (idx >= 0) {
            return { items: state.items.filter((_, i) => i !== idx) };
          }
          const realPuuid = entry.puuid && !entry.puuid.startsWith("ext:") ? entry.puuid : undefined;
          return {
            items: [
              {
                id: entry.id,
                puuid: realPuuid,
                platformId: entry.platformId,
                profileIconId: entry.profileIconId,
                addedAt: Date.now(),
              },
              ...state.items,
            ],
          };
        }),
      remove: (id) =>
        set((state) => ({
          items: state.items.filter((x) => x.id.toLowerCase() !== id.trim().toLowerCase()),
        })),
      clear: () => set({ items: [] }),
      syncIdentity: (oldId, newId, info) =>
        set((state) => {
          const oldKey = oldId.trim().toLowerCase();
          const newKey = newId.trim().toLowerCase();
          let changed = false;
          const updated = state.items.map((x) => {
            if (
              x.id.toLowerCase() === oldKey ||
              x.id.toLowerCase() === newKey ||
              sameRealPuuid(x.puuid, info?.puuid)
            ) {
              changed = true;
              const realPuuid =
                info?.puuid && !info.puuid.startsWith("ext:") ? info.puuid : x.puuid;
              return {
                ...x,
                id: newId,
                puuid: realPuuid,
                platformId: info?.platformId || x.platformId,
                profileIconId: info?.profileIconId || x.profileIconId,
              };
            }
            return x;
          });
          if (!changed) return state;
          const deduped: FavoritePlayer[] = [];
          const seen = new Set<string>();
          for (const item of updated) {
            const k = item.id.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            deduped.push(item);
          }
          return { items: deduped };
        }),
    }),
    { name: "hexcore.lookup-favorites", version: 1 },
  ),
);
