import { create } from "zustand";
import { persist } from "@/stores/persist";
import { baseChampionId, isRealChampionId } from "@/lib/champions";
import type { Lane } from "@/lib/laneMeta";
import type { SkinFrom } from "@/lib/ownSkin";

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
  /** Once a champion is yours, put on one of the skins you own for it (lib/ownSkin). */
  autoSkin: boolean;
  /** A starred one, or any. */
  autoSkinFrom: SkinFrom;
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
  autoSkin: false,
  autoSkinFrom: "favorites",
  dodgeIfPickBanned: false,
  autoChat: false,
  chatLines: "",
  chatDelay: 1500,
  chatRepeat: 1,
  chatInterval: 800,
  chatCps: 0,
  inviteAction: "off",
};

export const useAutomation = create<AutomationStore>()(
  persist(
    (set) => ({
      ...automationDefaults,
      set: (p) => set(p),
    }),
    {
      name: "hexcore.automation",
      version: 4,
      migrate: (old) => {
        const o = { ...automationDefaults, ...(old as Partial<AutomationSettings>) };
        // v3: lists could hold a champion's "Classic" variant (60001 for Annie), which
        // draft never offers, so ban/pick silently did nothing. Map them to the champion.
        const fix = (ids: number[]) => [...new Set(ids.map(baseChampionId))].filter(isRealChampionId);
        // v4: "lock in immediately" is on by default again for everyone.
        return { ...o, banChampions: fix(o.banChampions), pickChampions: fix(o.pickChampions), lockIn: true } as unknown as AutomationStore;
      },
    },
  ),
);
