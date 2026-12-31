// The lists automation goes by on the lane you got. Pure; useAutomationEngine acts on them.
import { normalizeLane, type Lane } from "./laneMeta";
import type { AutomationSettings } from "@/stores/automation";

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
