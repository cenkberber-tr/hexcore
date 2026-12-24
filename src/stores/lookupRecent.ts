// Players searched lately, from Profile Analysis and the profile's search box, newest first.
import { create } from "zustand";
import { persist } from "@/stores/persist";

const MAX_RECENT = 10;

export interface RecentMeta {
  puuid?: string;
  platformId?: string;
  profileIconId?: number;
}

export const useRecent = create<{
  items: string[];
  meta: Record<string, RecentMeta>;
  add: (id: string, info?: RecentMeta) => void;
  /** Newer details of one on the list; one taken off it stays off. */
  update: (id: string, info: RecentMeta) => void;
  remove: (id: string) => void;
  rename: (oldId: string, newId: string, info?: RecentMeta) => void;
  clear: () => void;
  platform: string;
  setPlatform: (p: string) => void;
}>()(
  persist(
    (set, get) => ({
      items: [],
      meta: {},
      // Server picked for searches while League is closed.
      platform: "TR1",
      setPlatform: (platform) => set({ platform }),
      add: (id, info) =>
        set((s) => {
          const items = [id, ...s.items.filter((x) => x.toLowerCase() !== id.toLowerCase())].slice(0, MAX_RECENT);
          const meta = { ...s.meta };
          if (info) {
            const key = id.toLowerCase();
            const prev = meta[key] ?? {};
            meta[key] = {
              puuid: info.puuid && !info.puuid.startsWith("ext:") ? info.puuid : prev.puuid,
              platformId: info.platformId || prev.platformId,
              profileIconId: info.profileIconId || prev.profileIconId,
            };
          }
          return { items, meta };
        }),
      update: (id, info) => {
        const s = get();
        if (s.items.some((x) => x.toLowerCase() === id.toLowerCase())) s.add(id, info);
      },
      remove: (id) =>
        set((s) => {
          const items = s.items.filter((x) => x !== id);
          const meta = { ...s.meta };
          delete meta[id.toLowerCase()];
          return { items, meta };
        }),
      rename: (oldId, newId, info) =>
        set((s) => {
          const oldLow = oldId.toLowerCase();
          const newLow = newId.toLowerCase();
          // Taken off the list meanwhile: it stays off.
          if (!s.items.some((x) => x.toLowerCase() === oldLow || x.toLowerCase() === newLow)) return s;
          const replaced = s.items.map((x) => (x.toLowerCase() === oldLow ? newId : x));
          const deduped: string[] = [];
          const seen = new Set<string>();
          for (const item of replaced) {
            const low = item.toLowerCase();
            if (seen.has(low)) continue;
            seen.add(low);
            deduped.push(item);
          }
          const meta = { ...s.meta };
          const prevOld = meta[oldLow];
          const prevNew = meta[newLow];
          delete meta[oldLow];
          meta[newLow] = {
            puuid:
              (info?.puuid && !info.puuid.startsWith("ext:") ? info.puuid : undefined) ??
              prevNew?.puuid ??
              prevOld?.puuid,
            platformId: info?.platformId || prevNew?.platformId || prevOld?.platformId,
            profileIconId: info?.profileIconId || prevNew?.profileIconId || prevOld?.profileIconId,
          };
          return { items: deduped.slice(0, MAX_RECENT), meta };
        }),
      clear: () => set({ items: [], meta: {} }),
    }),
    { name: "hexcore.lookup-recent", version: 1 },
  ),
);
