import { isBrowserKey } from "@/lib/shortcut";
import { create } from "zustand";
import type { AutoReplay } from "@/lib/autoReplay";
import { persist } from "@/stores/persist";

export type LanguagePref = "auto" | "en" | "tr";

/** The client's three window sizes. */
export const WINDOW_SIZES = ["1024x576", "1280x720", "1600x900"] as const;
export type WindowSize = (typeof WINDOW_SIZES)[number];

export interface Settings {
  language: LanguagePref;
  notifyOnConnection: boolean;
  notifyOnPhase: boolean;
  /** Your Clash team's lock in: a quarter of an hour before, and as it opens. */
  notifyOnClash: boolean;
  /** A friend's message or game invite, while neither Hexcore nor the client is in front. */
  notifyOnSocial: boolean;
  reduceMotion: boolean;
  backgroundVideo: boolean;
  /** The client's own backgrounds on the pages that have one; off: Hexcore's stands behind them too. */
  clientBackgrounds: boolean;
  /** Behind the pages: one of the player's own photos and videos (its id in lib/ownMedia.ts); null: the Hextech smoke. */
  pageBackground: string | null;
  /** How dark that one is made, in percent (0 to PAGE_DIM_MAX). */
  pageBackgroundDim: number;
  /** Hexcore's colours: a theme's id or the player's own "#rrggbb" (lib/themes.ts). */
  theme: string;
  /** The opening is this one of the player's own videos (its id in lib/ownMedia.ts); null: Hexcore's. */
  openingVideo: string | null;
  /** The opening and closing animation's own sounds. */
  openingSound: boolean;
  /** Closing the window hides it to the system tray instead of quitting. */
  closeToTray: boolean;
  /** The shortcut that takes Hexcore out of the client and back in, as lib/shortcut.ts writes it. */
  attachKeys: string;
  /** The shortcut that puts Hexcore's view aside, or back over the client (host/peek.ts). */
  peekKeys: string;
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
  /** Champion card: load 4K splash art from Nerfplz (off by default; a third-party site). */
  hdSplash: boolean;
  /** Your Shop's cards turn over without the client's smoke and reveal videos. */
  stillShopCards: boolean;
  /** ARAM: Mayhem's champion cards are simply there, without the client's dealing and turning. */
  stillMayhemCards: boolean;
  /** Champion select's champion grid stays flat, not bent like the inside of a ball. */
  flatChampionGrid: boolean;
  /** Window size, of Hexcore's own window (Settings › App and data); the client's three. */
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
  /** Rose (lib/roseStart.ts) is started when Hexcore starts. */
  roseWithHexcore: boolean;
  /** The players of the running game on the game screen (features/livegame). */
  liveGame: boolean;
  /** Which games have their replay downloaded by itself as they end. */
  autoReplay: AutoReplay;
  /** Caching mode: pages you left stay loaded (their data, place and scroll) until memory runs short. */
  cacheMode: boolean;
  /** Caching mode's memory limit for the whole app, in GB. */
  cacheLimitGb: CacheLimitGb;
  /** Profile Analysis: how many of the last profiles are kept on this computer. */
  savedProfiles: number;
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
  /** Sign-in screen: its videos play; off, their pictures stand still. The pages' background (backgroundVideo) is apart. */
  loginVideo: boolean;
  /** Sign-in screen: the videos' sound, and how loud (0 to 100). */
  loginSound: boolean;
  loginVolume: number;
  /** Sign-in screen: YouTube's videos in the best quality they have, not the one that fits the window. */
  loginBestQuality: boolean;
}

/** "own": the player's photos and videos (lib/ownMedia.ts). */
export const BACKDROP_KINDS = ["own", "logins", "worlds", "champions", "cinematics", "skins"] as const;
export type BackdropKind = (typeof BACKDROP_KINDS)[number];

export const PAGE_DIM_MAX = 90;

export const SAVED_PROFILES = [5, 10, 20, 30] as const;
export const CACHE_LIMITS = [0.5, 1, 2, 4] as const;
export type CacheLimitGb = (typeof CACHE_LIMITS)[number];

interface SettingsStore extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  reset: () => void;
}

// Function keys the browser underneath and the client leave alone: Ctrl+H and Ctrl+J, the first choice, are its history and downloads.
export const ATTACH_KEYS = "F2";
export const PEEK_KEYS = "F1";

/** Shortcuts saved while they could still be the browser's own keys go back to the usual ones. */
export function freeKeys<T extends Pick<Settings, "attachKeys" | "peekKeys">>(s: T): T {
  const attachKeys = isBrowserKey(s.attachKeys) ? ATTACH_KEYS : s.attachKeys;
  const peekKeys = isBrowserKey(s.peekKeys) ? PEEK_KEYS : s.peekKeys;
  return attachKeys === peekKeys ? { ...s, attachKeys: ATTACH_KEYS, peekKeys: PEEK_KEYS } : { ...s, attachKeys, peekKeys };
}

const defaults: Settings = {
  language: "auto",
  notifyOnConnection: true,
  notifyOnPhase: false,
  notifyOnClash: true,
  notifyOnSocial: true,
  // Starts as Windows' own "Show animations" choice says.
  reduceMotion: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  backgroundVideo: true,
  clientBackgrounds: false,
  pageBackground: null,
  pageBackgroundDim: 65,
  theme: "hextech",
  openingVideo: null,
  openingSound: true,
  closeToTray: true,
  attachKeys: ATTACH_KEYS,
  peekKeys: PEEK_KEYS,
  hideAccountInfo: false,
  discordRpc: false,
  discordClientId: "",
  discordShowRank: true,
  revealTeamNames: false,
  autoMultiSearch: false,
  hdSplash: false,
  stillShopCards: true,
  stillMayhemCards: true,
  flatChampionGrid: false,
  windowSize: "1280x720",
  alwaysOnTop: false,
  followChampSelect: true,
  raiseOnChampSelect: true,
  matchClientWindow: false,
  benchQueue: true,
  roseWithHexcore: false,
  liveGame: true,
  autoReplay: "off",
  cacheMode: true,
  cacheLimitGb: 1,
  savedProfiles: 10,
  quickSignInCollapsed: false,
  signInPanelHidden: false,
  signInPanelRight: false,
  loginKindsOff: [],
  loginRotate: true,
  loginChoice: null,
  loginVideo: true,
  // Sound only once asked for: nobody expects a sign-in screen to start singing.
  loginSound: false,
  loginVolume: 40,
  loginBestQuality: false,
};

/** Saved settings of an older version. Keys added later are filled from the defaults. */
export function migrateSettings(old: unknown, version: number): Settings {
  const s = { ...defaults, ...(old as object) } as Settings;
  // Version 2: "Sit over the client" starts off (it was saved as on while it defaulted on).
  if (version < 2) s.matchClientWindow = false;
  // Version 3: full screen is gone (Hexcore runs inside the client's window); the largest size instead.
  if (!(WINDOW_SIZES as readonly string[]).includes(s.windowSize)) s.windowSize = "1600x900";
  // Version 4: caching mode starts on, with 1 GB (it was saved as off while it defaulted off).
  if (version < 4 && !s.cacheMode) {
    s.cacheMode = true;
    s.cacheLimitGb = 1;
  }
  // Version 6: the usual shortcuts are F2 and F1 (F9 and F2 for a day, in no published version).
  if (version < 6 && s.attachKeys === "F9" && s.peekKeys === "F2") Object.assign(s, { attachKeys: ATTACH_KEYS, peekKeys: PEEK_KEYS });
  // Version 5: the shortcuts keep off the browser's own keys.
  return freeKeys(s);
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaults,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      reset: () => set(defaults),
    }),
    {
      name: "hexcore.settings",
      version: 6,
      migrate: (old, version) => migrateSettings(old, version) as unknown as SettingsStore,
    },
  ),
);
