// What is in Settings and where: the groups and sections on the left, and every setting for the
// search box. `id` is the one its row carries (Item in parts.tsx), so a result can open its
// section and light up the row; a test checks each has its row. `words` are other ways to say it,
// matched together with the English and the shown name.
import type { SettingsSection } from "@/stores/settingsDialog";
import { t, tk } from "@/i18n";

export const NAV: { group: string; items: { id: SettingsSection; label: string }[] }[] = [
  {
    group: tk("Application"),
    items: [
      { id: "general", label: tk("General") },
      { id: "look", label: tk("Appearance") },
      { id: "window", label: tk("Window and connection") },
      { id: "data", label: tk("Performance and data") },
    ],
  },
  {
    group: tk("Game"),
    items: [
      { id: "champselect", label: tk("Champion select") },
      { id: "invites", label: tk("Game invites") },
      { id: "voice", label: tk("Voice chat") },
      { id: "notifications", label: tk("Notifications") },
    ],
  },
  { group: tk("Account"), items: [{ id: "privacy", label: tk("Privacy and Discord") }] },
  { group: tk("About"), items: [{ id: "about", label: tk("About") }] },
];

export interface SettingEntry {
  id: string;
  section: SettingsSection;
  label: string;
  words?: string;
  /** Only in Hexcore's own window: the row isn't there inside the client. */
  ownWindow?: boolean;
}

export const SETTINGS: SettingEntry[] = [
  { id: "language", section: "general", label: tk("Language"), words: tk("Turkish English translation") },
  { id: "autostart", section: "general", label: tk("Start with Windows"), words: tk("startup boot launch") },
  { id: "tray", section: "general", label: tk("Minimize to tray when closed"), words: tk("close button background quit") },
  { id: "updates", section: "general", label: tk("Updates"), words: tk("new version download") },
  { id: "reduceMotion", section: "look", label: tk("Reduce motion"), words: tk("animations effects") },
  { id: "backgroundVideo", section: "look", label: tk("Animated background"), words: tk("smoke video") },
  { id: "openingSound", section: "look", label: tk("Opening sounds"), words: tk("splash intro animation volume mute") },
  { id: "hdSplash", section: "look", label: tk("4K splash art"), words: tk("skin picture quality") },
  { id: "attach", section: "window", label: tk("Hexcore in the client"), words: tk("attach detach Pengu plugin") },
  { id: "autoDetect", section: "window", label: tk("Detect the client automatically"), words: tk("connection find") },
  { id: "windowSize", section: "window", label: tk("Window size"), words: tk("resolution screen") },
  { id: "alwaysOnTop", section: "window", label: tk("Always on top"), words: tk("window front") },
  { id: "cacheMode", section: "data", label: tk("Caching mode"), words: tk("memory RAM speed performance") },
  { id: "championCache", section: "data", label: tk("Champion data cache"), words: tk("clear delete storage") },
  { id: "savedMatches", section: "data", label: tk("Saved matches"), words: tk("clear delete storage") },
  { id: "pastNames", section: "data", label: tk("Past names archive"), words: tk("clear delete storage") },
  { id: "folders", section: "data", label: tk("Data folders"), words: tk("logs files") },
  { id: "followChampSelect", section: "champselect", label: tk("Open Champion Select when it starts"), words: tk("page switch automatic") },
  { id: "raise", section: "champselect", label: tk("Bring Hexcore forward in champion select"), words: tk("window front over the client"), ownWindow: true },
  { id: "benchQueue", section: "champselect", label: tk("Take bench cards early"), words: tk("ARAM Mayhem bench swap") },
  { id: "hiddenTeam", section: "champselect", label: tk("Show hidden teammates"), words: tk("names Riot ID") },
  { id: "multiSearch", section: "champselect", label: tk("Search the team automatically"), words: tk("multi-search") },
  { id: "multiSearchSite", section: "champselect", label: tk("Multi-search site"), words: "OP.GG U.GG" },
  { id: "automation", section: "champselect", label: tk("Automation"), words: tk("auto accept ban pick runes spells") },
  { id: "invites", section: "invites", label: tk("Incoming game invites"), words: tk("friends lobby accept decline") },
  { id: "voice", section: "voice", label: tk("Voice chat"), words: tk("microphone input device volume push to talk") },
  { id: "notifyConnection", section: "notifications", label: tk("Client connection"), words: tk("notify") },
  { id: "notifyPhase", section: "notifications", label: tk("Game phase changes"), words: tk("notify queue") },
  { id: "hideAccount", section: "privacy", label: tk("Hide account info"), words: tk("stream blur") },
  { id: "discord", section: "privacy", label: tk("Show your client status on Discord"), words: tk("presence rank") },
  { id: "version", section: "about", label: tk("Version notes"), words: tk("what's new") },
  { id: "licenses", section: "about", label: tk("Open-source licenses") },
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
  const sections = NAV.flatMap((g) => g.items);
  return list
    .map((e) => {
      const name = plain(`${t(e.label)} ${e.label}`);
      const section = sections.find((s) => s.id === e.section)!.label;
      const all = `${name} ${plain(`${t(section)} ${section} ${e.words ? `${t(e.words)} ${e.words}` : ""}`)}`;
      return { e, hit: typed.every((w) => all.includes(w)), named: typed.every((w) => name.includes(w)) };
    })
    .filter((x) => x.hit)
    .sort((a, b) => Number(b.named) - Number(a.named))
    .map((x) => x.e);
}
