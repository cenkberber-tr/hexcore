// Automation profiles: several sets of the automation settings, one in use at a time. The one in use
// is the automation store itself; changing profiles puts its settings away and brings the other's in.
import { create } from "zustand";
import { persist } from "@/stores/persist";
import { automationDefaults, useAutomation, type AutomationSettings } from "@/stores/automation";
import { STANDARD, type AutomationProfile, type ModeKind, type ProfileSettings } from "@/lib/automationRules";

interface ProfilesStore {
  profiles: AutomationProfile[];
  /** In use now. */
  active: string;
  /** Chosen by hand: what it goes back to when no mode or account asks for another. */
  chosen: string;
  use: (id: string, byHand: boolean) => void;
  /** A new one with the settings in use, and in use from now on. */
  add: (name: string) => void;
  rename: (id: string, name: string) => void;
  /** A mode belongs to one profile: it leaves the one that had it. */
  setModes: (id: string, modes: ModeKind[]) => void;
  remove: (id: string) => void;
}

const settingsNow = (): ProfileSettings => {
  const s = useAutomation.getState();
  return Object.fromEntries((Object.keys(automationDefaults) as (keyof AutomationSettings)[]).filter((k) => k !== "inviteAction").map((k) => [k, s[k]])) as unknown as ProfileSettings;
};

const { inviteAction: _, ...fresh } = automationDefaults;

export const useAutomationProfiles = create<ProfilesStore>()(
  persist(
    (set, get) => {
      /** Puts the settings in use away in their profile. */
      const kept = () => get().profiles.map((p) => (p.id === get().active ? { ...p, settings: settingsNow() } : p));
      return {
        profiles: [{ id: STANDARD, name: "", modes: [], settings: fresh }],
        active: STANDARD,
        chosen: STANDARD,
        use: (id, byHand) => {
          const profiles = kept();
          const next = profiles.find((p) => p.id === id);
          if (!next) return;
          if (id !== get().active) useAutomation.getState().set({ ...fresh, ...next.settings });
          set({ profiles, active: id, ...(byHand ? { chosen: id } : {}) });
        },
        add: (name) => {
          const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
          set({ profiles: [...kept(), { id, name: name.trim().slice(0, 40), modes: [], settings: settingsNow() }], active: id, chosen: id });
        },
        rename: (id, name) => set((s) => ({ profiles: s.profiles.map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 40) } : p)) })),
        setModes: (id, modes) => set((s) => ({ profiles: s.profiles.map((p) => ({ ...p, modes: p.id === id ? modes : p.modes.filter((m) => !modes.includes(m)) })) })),
        remove: (id) => {
          if (id === STANDARD) return;
          if (get().active === id) get().use(STANDARD, true);
          set((s) => ({ profiles: s.profiles.filter((p) => p.id !== id), chosen: s.chosen === id ? STANDARD : s.chosen }));
        },
      };
    },
    { name: "hexcore.automation-profiles", version: 1 },
  ),
);
