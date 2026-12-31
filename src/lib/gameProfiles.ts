// Named sets of the game's settings and keys, kept by Hexcore: take what the account has now, put it
// back later or on another account, or have it put on by itself for a champion or a mode. Pure; the
// client is asked in hooks/useGameProfiles.ts.
import { tk } from "@/i18n";
import type { GameSettings } from "./clientSettings";

export type ProfilePart = "keys" | "sound" | "game";
export const PROFILE_PARTS: { id: ProfilePart; label: string; detail: string }[] = [
  { id: "keys", label: tk("Keys##keyboard"), detail: tk("Every key and quick cast.") },
  { id: "sound", label: tk("Sound"), detail: tk("All volumes and what is muted.") },
  { id: "game", label: tk("Interface and game"), detail: tk("Interface size, minimap, camera, mouse speed and the rest.") },
];

export type ProfileMode = "rift" | "aram" | "arena";
export const PROFILE_MODES: { id: ProfileMode; label: string }[] = [
  { id: "rift", label: tk("Summoner's Rift") },
  { id: "aram", label: tk("ARAM") },
  { id: "arena", label: tk("Arena") },
];

/** Keys and settings, as the client keeps them for the account. */
export interface GameValues {
  keys: GameSettings;
  game: GameSettings;
}

export interface GameProfile extends GameValues {
  id: string;
  name: string;
  /** When its values were taken. */
  at: number;
  /** Put on by itself for these; with both, both have to fit. */
  champions: number[];
  modes: ProfileMode[];
}

/** What belongs to this computer's screen, not to a way of playing. */
const OF_THE_COMPUTER = new Set(["General.WindowMode", "General.WaitForVerticalSync", "General.OSXMouseAcceleration"]);
const SOUND_KEYS = new Set(["General.EnableAudio", "General.ThemeMusic"]);
const partOf = (section: string, key: string): ProfilePart => (section === "Volume" || SOUND_KEYS.has(`${section}.${key}`) ? "sound" : "game");

function pick(all: GameSettings, wanted: (section: string, key: string, value: unknown) => boolean): GameSettings {
  const out: GameSettings = {};
  for (const [section, values] of Object.entries(all)) {
    const kept = Object.entries(values ?? {}).filter(([key, value]) => wanted(section, key, value));
    if (kept.length) out[section] = Object.fromEntries(kept);
  }
  return out;
}

export const isEmpty = (v: GameValues) => !Object.keys(v.keys).length && !Object.keys(v.game).length;

/** The chosen parts of what the account has now. */
export function takeValues(now: GameValues, parts: ProfilePart[]): GameValues {
  return {
    keys: parts.includes("keys") ? pick(now.keys, () => true) : {},
    game: pick(now.game, (section, key) => !OF_THE_COMPUTER.has(`${section}.${key}`) && parts.includes(partOf(section, key))),
  };
}

export function partsOf(p: GameValues): ProfilePart[] {
  const has = new Set<ProfilePart>(Object.keys(p.keys).length ? ["keys"] : []);
  for (const [section, values] of Object.entries(p.game)) for (const key of Object.keys(values ?? {})) has.add(partOf(section, key));
  return PROFILE_PARTS.map((x) => x.id).filter((id) => has.has(id));
}

/** The game writes numbers back a little rounded (0.35 for 0.3499999). */
export const sameValue = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.001 : JSON.stringify(a) === JSON.stringify(b));

/** What of `wanted` the account doesn't have yet. */
export function changesTo(wanted: GameValues, now: GameValues): GameValues {
  const differs = (part: "keys" | "game") => pick(wanted[part], (s, k, v) => !sameValue(now[part][s]?.[k], v));
  return { keys: differs("keys"), game: differs("game") };
}

/** What the account had where `change` writes; a value it had none for can't be put back. */
export function valuesBefore(change: GameValues, now: GameValues): GameValues {
  const old = (part: "keys" | "game") => {
    const out: GameSettings = {};
    for (const [s, values] of Object.entries(change[part]))
      for (const k of Object.keys(values ?? {})) if (now[part][s]?.[k] !== undefined) (out[s] ??= {})[k] = now[part][s]![k];
    return out;
  };
  return { keys: old("keys"), game: old("game") };
}

/** After the game: the old values, only where the profile's still stand. What was changed during the game stays. */
export function valuesToPutBack(before: GameValues, applied: GameValues, now: GameValues): GameValues {
  const back = (part: "keys" | "game") => pick(before[part], (s, k, v) => sameValue(now[part][s]?.[k], applied[part][s]?.[k]) && !sameValue(now[part][s]?.[k], v));
  return { keys: back("keys"), game: back("game") };
}

export function modeOf(gameMode: string | undefined): ProfileMode | null {
  if (gameMode === "CLASSIC" || gameMode === "PRACTICETOOL") return "rift";
  if (gameMode === "ARAM" || gameMode?.startsWith("KIWI")) return "aram";
  return gameMode === "CHERRY" ? "arena" : null;
}

/** The profile for a champion in a mode: champion and mode, then the champion, then the mode; the first in the list wins. */
export function profileFor(profiles: GameProfile[], championId: number, mode: ProfileMode | null): GameProfile | null {
  const fits = profiles.filter((p) => (p.champions.length || p.modes.length) && (!p.champions.length || p.champions.includes(championId)) && (!p.modes.length || (!!mode && p.modes.includes(mode))));
  const weight = (p: GameProfile) => (p.champions.length ? 2 : 0) + (p.modes.length ? 1 : 0);
  return fits.reduce<GameProfile | null>((best, p) => (!best || weight(p) > weight(best) ? p : best), null);
}
