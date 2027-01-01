// What is in Settings and where: the three tabs with their sections, and every setting for the search
// box. `id` is the one its row carries, so a result can open its section and light up the row; a test
// checks each has its row. `words` are other ways to say it, matched together with the English and the
// shown name.
import {
  CAMERA_LOCK,
  CONTROL_CHECKS,
  CONTROL_SLIDERS,
  DISABLE_SOUND,
  GAME_VOLUMES,
  GAMEPLAY_CHECKS,
  INTERFACE_GROUPS,
  INTERFACE_SCALES,
  THEME_MUSIC,
  VOICE_CHAT_VOLUME,
  type GameKey,
} from "@/lib/clientSettings";
import type { SettingsSection } from "@/stores/settingsDialog";
import { t, tk } from "@/i18n";

export interface NavItem {
  id: SettingsSection;
  label: string;
  /** A line on what it is for, under its name. */
  about?: string;
  /** What has to be there for it: the client signed in, or only open. */
  needs?: "login" | "client";
  /** Nothing to restore on it. */
  noReset?: boolean;
}

export interface NavGroup {
  group: string;
  items: NavItem[];
}

/** Hexcore's own first, then the client's and the game's as the client has them. */
export const NAV: NavGroup[] = [
  {
    group: "Hexcore",
    items: [
      { id: "look", label: tk("Look"), about: tk("Colours, what stands behind the pages, and how Hexcore opens."), noReset: true },
      { id: "automation", label: tk("Automation"), about: tk("Choose what Hexcore does for you."), noReset: true },
      { id: "champselect", label: tk("Champion Select"), about: tk("How Hexcore helps while you draft."), noReset: true },
      { id: "social", label: tk("Social"), about: tk("Discord, invites, notifications and your privacy."), noReset: true },
      { id: "accounts", label: tk("Backup"), about: tk("Save your Hexcore settings to a file and bring them back."), noReset: true },
      { id: "rose", label: tk("Rose"), about: tk("Custom mods with Rose, the app that applies them."), noReset: true },
      { id: "app", label: tk("App and Data"), about: tk("Language, starting, window, memory and what is kept here.") },
      { id: "updates", label: tk("Updates"), noReset: true },
      { id: "report", label: tk("Report a problem"), about: tk("Tell what went wrong, so it can be fixed."), noReset: true },
    ],
  },
  {
    group: tk("Client"),
    items: [
      { id: "general", label: tk("General"), needs: "login" },
      { id: "notifications", label: tk("Notifications"), needs: "login" },
      { id: "chat", label: tk("Chat & Friends"), needs: "login" },
      { id: "sound", label: tk("Sound"), needs: "client" },
      { id: "voice", label: tk("Voice Chat"), needs: "client" },
      { id: "blocked", label: tk("Block List"), needs: "login", noReset: true },
    ],
  },
  {
    group: tk("In-game"),
    items: [
      { id: "hotkeys", label: tk("Hotkeys"), needs: "login", noReset: true },
      { id: "gameSound", label: tk("Sound"), needs: "login" },
      { id: "interface", label: tk("Interface"), needs: "login" },
      { id: "gameplay", label: tk("Game"), needs: "login" },
      { id: "replays", label: tk("Replays"), needs: "login" },
      { id: "gameProfiles", label: tk("Setting Profiles"), about: tk("Keep sets of your keys and in-game settings, and change between them."), needs: "login", noReset: true },
    ],
  },
];

/** Every section, with its tab's name. */
export const PLACES = NAV.flatMap((g) => g.items.map((item) => ({ ...item, group: g.group })));

export interface SettingEntry {
  id: string;
  section: SettingsSection;
  label: string;
  words?: string;
  /** Only in Hexcore's own window: the row isn't there inside the client. */
  ownWindow?: boolean;
}

/** The row of an in-game setting. */
export const gameRowId = (k: GameKey) => `${k.section}.${k.key}`;
const inGame = (section: SettingsSection, rows: (GameKey & { label: string })[]): SettingEntry[] => rows.map((r) => ({ id: gameRowId(r), section, label: r.label }));

/** Settings whose rows are drawn from the lists in lib/clientSettings.ts. */
export const GAME_SETTINGS: SettingEntry[] = [
  ...inGame("gameSound", [VOICE_CHAT_VOLUME, ...GAME_VOLUMES, THEME_MUSIC, DISABLE_SOUND]),
  ...inGame("interface", [...INTERFACE_SCALES, ...INTERFACE_GROUPS.flatMap((g) => [...(g.checks ?? []), ...(g.drops ?? [])])]),
  ...inGame("gameplay", [...CONTROL_SLIDERS, ...CONTROL_CHECKS, CAMERA_LOCK, ...GAMEPLAY_CHECKS]),
];

export const SETTINGS: SettingEntry[] = [
  { id: "lowSpec", section: "general", label: tk("Enable Low Spec Mode"), words: tk("performance slow lag") },
  { id: "motionEffects", section: "general", label: tk("Disable Interactive Background Effects"), words: tk("performance slow lag") },
  { id: "closeDuringGame", section: "general", label: tk("Close Client During Game"), words: tk("performance slow lag") },
  { id: "abilityTips", section: "general", label: tk("Disable Champion Ability Tooltips"), words: tk("champion select") },
  { id: "clientWindow", section: "general", label: tk("Window Size"), words: tk("resolution screen larger smaller shortcut key Ctrl") },
  { id: "conduct", section: "general", label: tk("League Code of Conduct") },
  { id: "crashReports", section: "general", label: tk("Automatically Send Crash Reports") },
  { id: "privateProfile", section: "general", label: tk("Make my profile private"), words: tk("hide match history") },
  { id: "verification", section: "general", label: tk("Account Verification"), words: tk("phone SMS Clash") },
  { id: "hideNames", section: "general", label: tk("Hide All Names (Only For Me)"), words: tk("streamer mode stream") },
  { id: "hideMyName", section: "general", label: tk("Hide My Name From Everyone"), words: tk("streamer mode stream") },
  { id: "hideMyInfo", section: "general", label: tk("Hide My Identifying Info From Everyone"), words: tk("streamer mode stream") },
  { id: "repair", section: "general", label: tk("Initiate Game Repair"), words: tk("broken files fix corrupt troubleshooting") },
  { id: "esportsNotices", section: "notifications", label: tk("Disable Esports notifications") },
  { id: "friendInvites", section: "notifications", label: tk("Allow game invites only from friends"), words: tk("friends lobby accept decline") },
  { id: "collectionPips", section: "notifications", label: tk("Disable the Collection's marks for newly acquired content") },
  { id: "chatFilter", section: "chat", label: tk("Enable Language Filter"), words: tk("swearing censor") },
  { id: "linkWarning", section: "chat", label: tk("Warn Me When I Click A Link In Chat") },
  { id: "moreUnread", section: "chat", label: tk("Display the More Unread Bar") },
  { id: "friendToasts", section: "chat", label: tk("Show Me New Friend Request Toasts") },
  { id: "clientSound", section: "sound", label: tk("Enable Sound"), words: tk("volume mute") },
  { id: "clientSfx", section: "sound", label: tk("Enable SFX"), words: tk("volume effects quotes ambient") },
  { id: "clientMusic", section: "sound", label: tk("Enable Music"), words: tk("volume lobby login champion select") },
  { id: "voice", section: "voice", label: tk("Voice chat"), words: tk("microphone input device volume push to talk") },
  { id: "blockList", section: "blocked", label: tk("Block List"), words: tk("blocked players unblock") },
  { id: "hotkeys", section: "hotkeys", label: tk("Hotkeys"), words: tk("keys keyboard shortcuts") },
  ...GAME_SETTINGS,
  { id: "gameProfiles", section: "gameProfiles", label: tk("Setting Profiles"), words: tk("keys hotkeys quick cast save champion ADC preset") },
  { id: "autoReplay", section: "replays", label: tk("Download my replays by themselves"), words: tk("automatic match recording") },
  { id: "replaysFolder", section: "replays", label: tk("Replays Location"), words: tk("folder path") },
  { id: "highlightsFolder", section: "replays", label: tk("Highlights Location"), words: tk("folder path") },
  { id: "theme", section: "look", label: tk("Theme"), words: tk("colour color accent gold") },
  { id: "openingVideo", section: "look", label: tk("Your own opening"), words: tk("splash intro animation video") },
  { id: "automation", section: "automation", label: tk("Automation"), words: tk("accept ban pick runes spells timer lane aram bench mastery") },
  { id: "friendColors", section: "social", label: tk("Friend row colours"), words: tk("friends list color") },
  { id: "backup", section: "accounts", label: tk("Backup"), words: tk("export import restore file") },
  { id: "language", section: "app", label: tk("Language"), words: tk("Turkish English translation") },
  { id: "autostart", section: "app", label: tk("Start with Windows"), words: tk("startup boot launch") },
  { id: "tray", section: "app", label: tk("Minimize to tray when closed"), words: tk("close button background quit") },
  { id: "reduceMotion", section: "look", label: tk("Reduce motion"), words: tk("animations effects") },
  { id: "backgroundVideo", section: "look", label: tk("Animated background"), words: tk("smoke video") },
  { id: "clientBackgrounds", section: "look", label: tk("The client's own backgrounds"), words: tk("original picture video loot smoke") },
  { id: "openingSound", section: "look", label: tk("Opening sounds"), words: tk("splash intro animation volume mute") },
  { id: "stillShopCards", section: "look", label: tk("Turn off Your Shop's card animations"), words: tk("video smoke reveal offer") },
  { id: "stillMayhemCards", section: "look", label: tk("Turn off ARAM: Mayhem's card animations"), words: tk("video pick flip deal") },
  { id: "flatChampionGrid", section: "look", label: tk("Turn off champion select's 3D champion grid"), words: tk("curve ball sphere flat effect") },
  { id: "hdSplash", section: "look", label: tk("4K splash art"), words: tk("skin picture quality") },
  { id: "pageBackground", section: "look", label: tk("Background behind the pages"), words: tk("own photo picture video wallpaper smoke darkness") },
  { id: "windowSize", section: "app", label: tk("Hexcore's window size"), words: tk("resolution screen larger smaller shortcut key Ctrl"), ownWindow: true },
  { id: "alwaysOnTop", section: "app", label: tk("Always on top"), words: tk("window front"), ownWindow: true },
  { id: "followChampSelect", section: "champselect", label: tk("Open Champion Select when it starts"), words: tk("page switch automatic") },
  { id: "raise", section: "champselect", label: tk("Bring Hexcore forward in champion select"), words: tk("window front over the client"), ownWindow: true },
  { id: "liveGame", section: "champselect", label: tk("Show the live game panel"), words: tk("ranks win rates players in game OP.GG Porofessor") },
  { id: "benchQueue", section: "champselect", label: tk("Queue cards and swaps"), words: tk("ARAM Mayhem bench swap trade take cards early") },
  { id: "hiddenTeam", section: "champselect", label: tk("Show hidden teammates"), words: tk("names Riot ID") },
  { id: "multiSearch", section: "champselect", label: tk("Search the team automatically"), words: tk("multi-search") },
  { id: "roseWithHexcore", section: "rose", label: tk("Start Rose with Hexcore"), words: tk("launch open automatically") },
  { id: "rose", section: "rose", label: tk("Rose"), words: tk("custom mods skins maps fonts announcers") },
  { id: "invites", section: "social", label: tk("Incoming game invites"), words: tk("friends lobby accept decline") },
  { id: "notifyConnection", section: "social", label: tk("When the client connects or disconnects"), words: tk("notify") },
  { id: "notifyPhase", section: "social", label: tk("On lobby, queue, champion select and game start"), words: tk("notify queue") },
  { id: "notifySocial", section: "social", label: tk("When a friend writes or invites you"), words: tk("notify message chat invite") },
  { id: "notifyClash", section: "social", label: tk("Before your Clash team can lock in"), words: tk("notify tournament reminder") },
  { id: "hideAccount", section: "social", label: tk("Hide account info"), words: tk("stream blur") },
  { id: "discord", section: "social", label: tk("Show your client status on Discord"), words: tk("presence rank") },
  { id: "attach", section: "app", label: tk("Hexcore in the client"), words: tk("attach detach show inside Pengu plugin") },
  { id: "attachKeys", section: "app", label: tk("Shortcut for the client"), words: tk("attach detach key keyboard F2") },
  { id: "peekKeys", section: "app", label: tk("Show the client at once"), words: tk("hide aside stuck frozen key keyboard F1") },
  { id: "restartClient", section: "app", label: tk("Restart the client's interface"), words: tk("reload glitch black screen UX") },
  { id: "closeClient", section: "app", label: tk("Close the client"), words: tk("quit exit") },
  { id: "cacheMode", section: "app", label: tk("Caching mode"), words: tk("memory RAM speed performance") },
  { id: "savedProfiles", section: "app", label: tk("Profiles kept"), words: tk("Profile Analysis players cache storage") },
  { id: "storedData", section: "app", label: tk("Stored game data"), words: tk("clear delete storage cache matches") },
  { id: "pastNames", section: "app", label: tk("Past names archive"), words: tk("clear delete storage") },
  { id: "folders", section: "app", label: tk("Data folders"), words: tk("logs files") },
  { id: "updates", section: "updates", label: tk("Updates"), words: tk("new version download") },
  { id: "about", section: "updates", label: tk("Version notes"), words: tk("what's new") },
  { id: "report", section: "report", label: tk("Report a problem"), words: tk("bug error problem log GitHub") },
  { id: "licenses", section: "app", label: tk("Open-source licenses") },
];

/** Case and accents aside, so "gorunum" finds "Görünüm" and "istemci" finds "İstemci". */
export const plain = (s: string) =>
  s
    .replace(/[ıIİ]/g, "i")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Settings with every typed word in their name, section or other words; those named so first. */
export function searchSettings(query: string, list: SettingEntry[] = SETTINGS): SettingEntry[] {
  const typed = plain(query).split(/\s+/).filter(Boolean);
  if (!typed.length) return [];
  const sections = PLACES.map((p) => ({ id: p.id, name: `${t(p.group)} ${p.group} ${t(p.label)} ${p.label}` }));
  return list
    .map((e) => {
      const name = plain(`${t(e.label)} ${e.label}`);
      const section = sections.find((s) => s.id === e.section)!.name;
      const all = `${name} ${plain(`${section} ${e.words ? `${t(e.words)} ${e.words}` : ""}`)}`;
      return { e, hit: typed.every((w) => all.includes(w)), named: typed.every((w) => name.includes(w)) };
    })
    .filter((x) => x.hit)
    .sort((a, b) => Number(b.named) - Number(a.named))
    .map((x) => x.e);
}
