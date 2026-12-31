// What automation does now: the lists of the lane you got, and which automation profile a mode and an
// account ask for. Pure; useAutomationEngine and
// usePersonalEngine act on it.
import { normalizeLane, type Lane } from "./laneMeta";
import type { AutomationSettings } from "@/stores/automation";
import { tk } from "@/i18n";

/** The settings with the pick and ban lists of your lane in place of the general ones, where it has its own. */
export function forLane<T extends AutomationSettings>(s: T, position: string | undefined): T {
  const lane = s.laneLists ? normalizeLane(position) : null;
  if (!lane) return s;
  const [picks, bans] = [s.lanePicks[lane], s.laneBans[lane]];
  return { ...s, pickChampions: picks?.length ? picks : s.pickChampions, banChampions: bans?.length ? bans : s.banChampions };
}

/** The list that counts on a lane, and whether it is the lane's own. */
export function listInUse(s: AutomationSettings, kind: "pick" | "ban", lane: Lane | null): { ids: number[]; own: boolean } {
  const [general, lanes] = kind === "pick" ? [s.pickChampions, s.lanePicks] : [s.banChampions, s.laneBans];
  const ids = s.laneLists && lane ? lanes[lane] : undefined;
  return ids?.length ? { ids, own: true } : { ids: general, own: false };
}

/** Puts a champion in a place of the list in use (0 takes out what is there). One already in it moves. */
export function putInList(s: AutomationSettings, kind: "pick" | "ban", lane: Lane | null, slot: number, id: number): Partial<AutomationSettings> {
  const { ids, own } = listInUse(s, kind, lane);
  const next = ids.map((x) => (x === id ? 0 : x));
  next[slot] = id;
  const list = next.filter((x) => x > 0);
  if (own && lane) return kind === "pick" ? { lanePicks: { ...s.lanePicks, [lane]: list } } : { laneBans: { ...s.laneBans, [lane]: list } };
  return kind === "pick" ? { pickChampions: list } : { banChampions: list };
}

/** Whether an invite may be accepted by itself: never out of a queue, champion select or a game, nor when the client doesn't say where you are. */
export const mayJoin = (phase: string | null | undefined): boolean => !!phase && ["None", "Lobby", "EndOfGame", "WaitingForStats", "PreEndOfGame"].includes(phase);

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
