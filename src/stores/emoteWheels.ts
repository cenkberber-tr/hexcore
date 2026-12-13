// Saved emote wheels: the nine wheel slots under a name, to switch between
// them later from Collection › Emotes. Kept on this computer (like the Profile
// Studio presets).
import { create } from "zustand";
import { persist } from "@/stores/persist";

export interface EmoteWheel {
  id: string;
  name: string;
  /** Loadout slot ("EMOTES_WHEEL_UPPER"…) → emote id. */
  slots: Record<string, number>;
  createdAt: number;
}

interface EmoteWheelStore {
  wheels: EmoteWheel[];
  save: (name: string, slots: Record<string, number>) => void;
  /** Puts the given slots under an existing wheel (the wheel as it is now). */
  update: (id: string, slots: Record<string, number>) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const useEmoteWheels = create<EmoteWheelStore>()(
  persist(
    (set) => ({
      wheels: [],
      save: (name, slots) =>
        set((s) => {
          // Same name: replace it, so saving again updates that wheel.
          const existing = s.wheels.find((w) => w.name.toLocaleLowerCase() === name.toLocaleLowerCase());
          if (existing) return { wheels: s.wheels.map((w) => (w.id === existing.id ? { ...w, slots } : w)) };
          return { wheels: [...s.wheels, { id: newId(), name, slots, createdAt: Date.now() }] };
        }),
      update: (id, slots) => set((s) => ({ wheels: s.wheels.map((w) => (w.id === id ? { ...w, slots } : w)) })),
      rename: (id, name) => set((s) => ({ wheels: s.wheels.map((w) => (w.id === id ? { ...w, name } : w)) })),
      remove: (id) => set((s) => ({ wheels: s.wheels.filter((w) => w.id !== id) })),
    }),
    { name: "hexcore.emote-wheels", version: 1 },
  ),
);
