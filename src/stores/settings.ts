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
  /** The opening and closing animation's own sounds. */
  openingSound: boolean;
  /** Closing the window hides it to the system tray instead of quitting. */
  closeToTray: boolean;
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
  /** Champion select: a bench card the client refuses for now is asked for again until it can be had. */
  benchQueue: boolean;
  /** Caching mode: pages you left stay loaded (their data, place and scroll) until memory runs short. */
  cacheMode: boolean;
  /** Caching mode's memory limit for the whole app, in GB. */
  cacheLimitGb: CacheLimitGb;
  /** Sign-in screen: the quick sign-in list folded away. */
  quickSignInCollapsed: boolean;
  /** Sign-in screen: the sign-in panel is slid off its edge, for the video. */
  signInPanelHidden: boolean;
  /** Sign-in screen: the panel stands on the right, where the old client had it. */
  signInPanelRight: boolean;
  /** Sign-in screen: which kinds of video do not play behind it. */
  loginKindsOff: BackdropKind[];
  /** Sign-in screen: a new video by itself when one is over; off, the chosen one (loginChoice) stays. */
  loginRotate: boolean;
  loginChoice: string | null;
  /** Sign-in screen: the videos' sound, and how loud (0 to 100). */
  loginSound: boolean;
  loginVolume: number;
  /** Sign-in screen: YouTube's videos in the best quality they have, not the one that fits the window. */
  loginBestQuality: boolean;
}

export const BACKDROP_KINDS = ["logins", "worlds", "champions", "cinematics", "skins"] as const;
export type BackdropKind = (typeof BACKDROP_KINDS)[number];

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
  openingSound: true,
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
  benchQueue: true,
  cacheMode: false,
  cacheLimitGb: 2,
  quickSignInCollapsed: false,
  signInPanelHidden: false,
  signInPanelRight: false,
  loginKindsOff: [],
  loginRotate: true,
  loginChoice: null,
  // Sound only once asked for: nobody expects a sign-in screen to start singing.
  loginSound: false,
  loginVolume: 40,
  loginBestQuality: false,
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
