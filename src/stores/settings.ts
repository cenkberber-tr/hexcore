import { create } from "zustand";
import { persist } from "@/stores/persist";
import { toMultiSearchSite, type MultiSearchSite } from "@/lib/external";

export type LanguagePref = "auto" | "en" | "tr";

/** The client's three window sizes. */
export const WINDOW_SIZES = ["1024x576", "1280x720", "1600x900"] as const;
export type WindowSize = (typeof WINDOW_SIZES)[number];

export interface Settings {
  language: LanguagePref;
  autoDetect: boolean;
  notifyOnConnection: boolean;
  notifyOnPhase: boolean;
  reduceMotion: boolean;
  backgroundVideo: boolean;
  /** Closing the window hides it to the system tray instead of quitting. */
  closeToTray: boolean;
  /** Look for a new version at startup (nothing is installed without asking). */
  /** Accounts page: blur names, Riot IDs, sign-in names and wallets (e.g. while streaming). */
  hideAccountInfo: boolean;
  /** Show the League status on the Discord profile (Rich Presence). */
  discordRpc: boolean;
  /** The Discord application the presence is shown under (its name is what Discord shows as "Playing …"). */
  discordClientId: string;
  /** Add the Solo/Duo rank emblem to the presence. */
  discordShowRank: boolean;
  /** Champion select: show teammates hidden by the client (read from the Riot Client's chat). Against Riot's rules; off by default. */
  revealTeamNames: boolean;
  /** Open the team on a stats site once per champion select. */
  autoMultiSearch: boolean;
  /** Which site the automatic search (and the main button) uses. */
  multiSearchSite: MultiSearchSite;
  /** Champion card: load 4K splash art from Nerfplz (off by default; a third-party site). */
  hdSplash: boolean;
  /** Window size, like the client's Settings › General › Window size; the client's three. */
  windowSize: WindowSize;
  /** Keep the window above other windows. */
  alwaysOnTop: boolean;
  /** Switch to the Champion Select page when champion select starts in the client, from any page. */
  followChampSelect: boolean;
  /** Bring Hexcore's window over the client's when champion select starts. */
  raiseOnChampSelect: boolean;
  /** When it comes forward, Hexcore also takes the client window's place (and its size, if it's one of the client's). */
  matchClientWindow: boolean;
  /** Caching mode: pages you left stay loaded (their data, place and scroll) until memory runs short. */
  cacheMode: boolean;
  /** Caching mode's memory limit for the whole app, in GB. */
  cacheLimitGb: CacheLimitGb;
  /** Sign-in screen: the quick sign-in list folded away. */
  quickSignInCollapsed: boolean;
}

export const CACHE_LIMITS = [1, 2, 4] as const;
export type CacheLimitGb = (typeof CACHE_LIMITS)[number];

interface SettingsStore extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  reset: () => void;
}

const defaults: Settings = {
  language: "auto",
  autoDetect: true,
  notifyOnConnection: true,
  notifyOnPhase: false,
  // Starts as Windows' own "Show animations" choice says.
  reduceMotion: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  backgroundVideo: true,
  closeToTray: true,
  hideAccountInfo: false,
  discordRpc: false,
  discordClientId: "",
  discordShowRank: true,
  revealTeamNames: false,
  autoMultiSearch: false,
  multiSearchSite: "opgg",
  hdSplash: false,
  windowSize: "1280x720",
  alwaysOnTop: false,
  followChampSelect: true,
  raiseOnChampSelect: true,
  matchClientWindow: false,
  cacheMode: false,
  cacheLimitGb: 2,
  quickSignInCollapsed: false,
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaults,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      reset: () => set(defaults),
    }),
    {
      name: "hexcore.settings",
      version: 3,
      // Keys added later are filled from the defaults; an unknown multi-search site falls back to OP.GG.
      migrate: (old, version) => {
        const s = { ...defaults, ...(old as object) } as Settings;
        // Version 2: "Sit over the client" starts off (it was saved as on while it defaulted on).
        if (version < 2) s.matchClientWindow = false;
        // Version 3: full screen is gone (Hexcore runs inside the client's window); the largest size instead.
        if (!(WINDOW_SIZES as readonly string[]).includes(s.windowSize)) s.windowSize = "1600x900";
        return { ...s, multiSearchSite: toMultiSearchSite(s.multiSearchSite) } as unknown as SettingsStore;
      },
    },
  ),
);
