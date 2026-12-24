import { create } from "zustand";
import { persist } from "@/stores/persist";
import { isLayout, type ProfileLayout } from "@/lib/profileLayout";

export interface Preset {
  id: string;
  name: string;
  iconId: number;
  backgroundSkinId: number;
  /** Only applied when set. */
  statusMessage?: string;
  /** Border, banner, title and tokens, when they were kept too. */
  layout?: ProfileLayout;
  createdAt: number;
}

interface PresetStore {
  presets: Preset[];
  save: (p: Omit<Preset, "id" | "createdAt"> & { id?: string }) => void;
  remove: (id: string) => void;
  importMany: (list: Preset[]) => number;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function isPreset(v: unknown): v is Preset {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.name === "string" &&
    Number.isInteger(p.iconId) &&
    Number.isInteger(p.backgroundSkinId) &&
    (p.statusMessage === undefined || typeof p.statusMessage === "string") &&
    (p.layout === undefined || isLayout(p.layout))
  );
}

export const usePresets = create<PresetStore>()(
  persist(
    (set) => ({
      presets: [],
      save: (p) =>
        set((s) => {
          if (p.id && s.presets.some((x) => x.id === p.id)) {
            return { presets: s.presets.map((x) => (x.id === p.id ? { ...x, ...p, id: x.id } : x)) };
          }
          return { presets: [{ ...p, id: newId(), createdAt: Date.now() }, ...s.presets] };
        }),
      remove: (id) => set((s) => ({ presets: s.presets.filter((p) => p.id !== id) })),
      importMany: (list) => {
        const valid = list.filter(isPreset).map((p) => ({
          name: p.name.slice(0, 60),
          iconId: p.iconId,
          backgroundSkinId: p.backgroundSkinId,
          statusMessage: p.statusMessage,
          layout: p.layout,
          id: newId(),
          createdAt: Date.now(),
        }));
        set((s) => ({ presets: [...valid, ...s.presets] }));
        return valid.length;
      },
    }),
    { name: "hexcore.presets", version: 1 },
  ),
);
