import { create } from "zustand";
import { persist } from "@/stores/persist";
import { baseChampionId, isRealChampionId } from "@/lib/champions";
import type { Lane } from "@/lib/laneMeta";

/**
 * Opt-in champion-select automation (KBotExt-style). Everything is off by
 * default; the UI warns that Riot may treat automation as a rules violation.
 */
export interface AutomationSettings {
  autoAccept: boolean;
  /** Seconds to wait before accepting, so it looks less instant. */
  acceptDelay: number;
  autoBan: boolean;
  banChampions: number[]; // first available wins
  /** Lists of their own for each lane; a lane without one uses the general list. */
  laneLists: boolean;
  lanePicks: Partial<Record<Lane, number[]>>;
  laneBans: Partial<Record<Lane, number[]>>;
  autoPick: boolean;
  pickChampions: number[];
  /** Lock in, or only hover the champion. */
  lockIn: boolean;
  autoSpells: boolean;
  spell1: number;
  spell2: number;
  /** After locking in, write this patch's best runes (against the lane opponent) to the app's own page. */
  autoRunes: boolean;
  /** After locking in, write the suggested items as the app's own item set (shown in the in-game shop). */
  autoItemSet: boolean;
  /** Dodge when the first champion of the pick list gets banned (KBotExt's "dodge on ban"). */
  dodgeIfPickBanned: boolean;
  /** Champion-select chat: send these lines when champion select starts. */
  autoChat: boolean;
  /** One message per line. */
  chatLines: string;
  /** Wait before the first message, in ms. */
  chatDelay: number;
  /** How many times the whole set of lines is sent. */
  chatRepeat: number;
  /** Wait between messages, in ms. */
  chatInterval: number;
  /** Typing speed in characters per second (0 = instant): each message waits as long as typing it would take. */
  chatCps: number;
  /** ARAM: take a champion of this list as soon as it is dealt or lies on the bench; first wins. */
  aramTake: boolean;
  aramChampions: number[];
  /** ARAM: the same with the champions you play most, after the list. */
  aramMost: boolean;
  aramMostCount: number;
  /** Game (lobby) invites from others: leave them, accept them, or decline them automatically. */
  inviteAction: "off" | "accept" | "decline";
}

interface AutomationStore extends AutomationSettings {
  set: (p: Partial<AutomationSettings>) => void;
}

export const automationDefaults: AutomationSettings = {
  autoAccept: false,
  acceptDelay: 2,
  autoBan: false,
  banChampions: [],
  laneLists: false,
  lanePicks: {},
  laneBans: {},
  autoPick: false,
  pickChampions: [],
  lockIn: true,
  autoSpells: false,
  spell1: 4, // Flash
  spell2: 14, // Ignite
  autoRunes: false,
  autoItemSet: false,
  dodgeIfPickBanned: false,
  autoChat: false,
  chatLines: "",
  chatDelay: 1500,
  chatRepeat: 1,
  chatInterval: 800,
  chatCps: 0,
  aramTake: false,
  aramChampions: [],
  aramMost: false,
  aramMostCount: 15,
  inviteAction: "off",
};

/**
 * v5: automation profiles are gone. Where a mode or an account had changed to another profile, what the
 * player had chosen by hand is taken over, not what happened to be in use.
 */
function chosenProfile(): Partial<AutomationSettings> {
  try {
    const { state } = JSON.parse(localStorage.getItem("hexcore.automation-profiles") ?? "{}") as { state?: { active: string; chosen: string; profiles: { id: string; settings: Partial<AutomationSettings> }[] } };
    return state && state.active !== state.chosen ? (state.profiles.find((p) => p.id === state.chosen)?.settings ?? {}) : {};
  } catch {
    return {};
  }
}

export const useAutomation = create<AutomationStore>()(
  persist(
    (set) => ({
      ...automationDefaults,
      set: (p) => set(p),
    }),
    {
      name: "hexcore.automation",
      version: 5,
      migrate: (old, version) => {
        const o = { ...automationDefaults, ...(old as Partial<AutomationSettings>), ...(version === 4 ? chosenProfile() : {}) };
        // v3: lists could hold a champion's "Classic" variant (60001 for Annie), which
        // draft never offers, so ban/pick silently did nothing. Map them to the champion.
        const fix = (ids: number[]) => [...new Set(ids.map(baseChampionId))].filter(isRealChampionId);
        // v4: "lock in immediately" is on by default again for everyone.
        return { ...o, banChampions: fix(o.banChampions), pickChampions: fix(o.pickChampions), lockIn: version < 4 || o.lockIn } as unknown as AutomationStore;
      },
    },
  ),
);
