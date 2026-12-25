// Hexcore's own settings in one file. Only what a player set up: no accounts or passwords, no
// saved matches, chats or names of others. A file is read part by part and only for the parts listed here,
// so nothing else can be written with it.
import { tk } from "@/i18n";

export interface BackupPart {
  id: string;
  label: string;
  detail: string;
  /** The saved stores (localStorage) it is made of. */
  keys: string[];
}

export const BACKUP_PARTS: BackupPart[] = [
  { id: "settings", label: tk("Settings and look"), detail: tk("Everything in Settings under Hexcore, and the look, champion select and social parts of Hexcore Settings."), keys: ["hexcore.settings"] },
  { id: "automation", label: tk("Automation"), detail: tk("Switches, champion lists, chat lines and automation profiles."), keys: ["hexcore.automation", "hexcore.automation-profiles"] },
  { id: "accounts", label: tk("Settings for each account"), detail: tk("Themes and automation profiles of accounts. Not the accounts themselves: export those under Accounts."), keys: ["hexcore.account-settings"] },
  { id: "profile", label: tk("Profile presets"), detail: tk("Saved profiles, emote wheels and what is kept on your profile."), keys: ["hexcore.presets", "hexcore.profile-keep", "hexcore.emote-wheels"] },
  { id: "lists", label: tk("Lists and favorites"), detail: tk("Favorite champions, skins and players, saved lobbies, item builds, friend colours and alerts."), keys: ["hexcore.favorites", "hexcore.lookup-favorites", "hexcore.saved-lobbies", "hexcore.item-builds", "hexcore.friend-colors", "hexcore.friend-alerts", "hexcore.emoji-recent"] },
];

const KIND = "hexcore-backup";
const VERSION = 1;
/** Larger than any real one. */
export const BACKUP_MAX = 5 * 1024 * 1024;

interface BackupFile {
  kind: typeof KIND;
  version: number;
  at: number;
  data: Record<string, unknown>;
}

const isStore = (v: unknown): v is { state: object; version?: number } => !!v && typeof v === "object" && !!(v as { state?: unknown }).state && typeof (v as { state: unknown }).state === "object" && !Array.isArray((v as { state: unknown }).state);

/** A saved custom lobby keeps its password; a file that may be passed on must not. */
const withoutPasswords = (store: object): unknown => JSON.parse(JSON.stringify(store, (key, value: unknown) => (key === "password" ? "" : value)));

function parse(text: string | null): unknown {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

export function makeBackup(read: (key: string) => string | null, at = Date.now()): string {
  const data = Object.fromEntries(BACKUP_PARTS.flatMap((p) => p.keys).flatMap((key) => {
    const store = parse(read(key));
    return isStore(store) ? [[key, withoutPasswords(store)]] : [];
  }));
  return JSON.stringify({ kind: KIND, version: VERSION, at, data } satisfies BackupFile, null, 1);
}

/** What a file holds, by part; null when it isn't one of ours (or is a newer Hexcore's). */
export function readBackup(text: string): { at: number; parts: { part: BackupPart; stores: Record<string, string> }[] } | null {
  const file = parse(text) as Partial<BackupFile> | null;
  if (!file || file.kind !== KIND || typeof file.version !== "number" || file.version > VERSION || !file.data || typeof file.data !== "object") return null;
  const data = file.data;
  const parts = BACKUP_PARTS.map((part) => ({
    part,
    stores: Object.fromEntries(part.keys.filter((k) => Object.prototype.hasOwnProperty.call(data, k) && isStore(data[k])).map((k) => [k, JSON.stringify(data[k])])),
  })).filter((p) => Object.keys(p.stores).length > 0);
  return parts.length ? { at: typeof file.at === "number" ? file.at : 0, parts } : null;
}
