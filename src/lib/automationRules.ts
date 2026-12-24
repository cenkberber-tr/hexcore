// What automation does now: the settings without the parts that aren't open, the lists of the lane
// you got, and which automation profile a mode and an account ask for. Pure; useAutomationEngine and
// usePersonalEngine act on it.
import type { FeatureId } from "./features";
import { normalizeLane } from "./laneMeta";
import type { AutomationSettings } from "@/stores/automation";
import { tk } from "@/i18n";

/** The switches a feature can close, by the feature. */
const SWITCHES = {
  autoAccept: "autoAccept",
  autoBan: "autoBan",
  autoPick: "autoPick",
  autoSpells: "autoSpells",
  autoRunes: "autoRunes",
  autoItemSet: "autoItemSet",
  autoChat: "autoChat",
  laneLists: "laneLists",
} as const satisfies Partial<Record<FeatureId, keyof AutomationSettings>>;

/** The settings as they count: a switch whose feature isn't open is off, its choices kept. */
export function openAutomation<T extends AutomationSettings>(s: T, open: (id: FeatureId) => boolean): T {
  const off = (Object.keys(SWITCHES) as (keyof typeof SWITCHES)[]).filter((id) => s[SWITCHES[id]] && !open(id));
  return off.length ? { ...s, ...Object.fromEntries(off.map((id) => [SWITCHES[id], false])) } : s;
}

/** The settings with the pick and ban lists of your lane in place of the general ones, where it has its own. */
export function forLane<T extends AutomationSettings>(s: T, position: string | undefined): T {
  const lane = s.laneLists ? normalizeLane(position) : null;
  if (!lane) return s;
  const [picks, bans] = [s.lanePicks[lane], s.laneBans[lane]];
  return { ...s, pickChampions: picks?.length ? picks : s.pickChampions, banChampions: bans?.length ? bans : s.banChampions };
}

/* ---- Profiles ---- */

/** The kinds of game a profile can be for. */
export const MODE_KINDS = ["ranked", "normal", "aram", "arena", "custom"] as const;
export type ModeKind = (typeof MODE_KINDS)[number];
export const MODE_LABEL: Record<ModeKind, string> = { ranked: tk("Ranked"), normal: tk("Normal"), aram: tk("ARAM"), arena: tk("Arena"), custom: tk("Custom") };

export function modeKind(queue: { id?: number; gameMode?: string } | null | undefined): ModeKind | null {
  if (!queue) return null;
  const { id = 0, gameMode = "" } = queue;
  if ([420, 440, 700].includes(id)) return "ranked";
  if (gameMode === "CHERRY") return "arena";
  if (gameMode === "ARAM" || gameMode === "KIWI") return "aram";
  if (id > 0 && ["CLASSIC", "SWIFTPLAY"].includes(gameMode)) return "normal";
  return id <= 0 && gameMode ? "custom" : null;
}

export const STANDARD = "standard";

/** Everything a profile keeps: automation without what isn't about a game (invites). */
export type ProfileSettings = Omit<AutomationSettings, "inviteAction">;

export interface AutomationProfile {
  id: string;
  name: string;
  modes: ModeKind[];
  /** As it was when it was left; the one in use lives in the automation store. */
  settings: ProfileSettings;
}

/**
 * The profile that should be in use: the first one made for this mode, else the account's, else the one
 * chosen by hand. Null: the one in use is right.
 */
export function wantedProfile(state: { profiles: AutomationProfile[]; active: string; chosen: string }, mode: ModeKind | null, account: string | null): string | null {
  const has = (id: string | null | undefined) => !!id && state.profiles.some((p) => p.id === id);
  const forMode = mode && state.profiles.find((p) => p.modes.includes(mode))?.id;
  const want = forMode || (has(account) ? account! : has(state.chosen) ? state.chosen : STANDARD);
  return want === state.active || !has(want) ? null : want;
}
