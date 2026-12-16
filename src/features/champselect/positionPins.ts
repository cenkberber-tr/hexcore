// Which pin stands where in the draft's opening, and when each one drops (PositionIntro.tsx).
import type { ChampSelectPlayer } from "@/lib/types";

export type MapSide = "blue" | "red";

export interface Pin {
  /** Place in the team's order, from 0: the pins drop in it. */
  slot: number;
  /** top | jungle | middle | bottom | utility */
  position: string;
  /** Supports stand in the bottom lane. */
  lane: string;
  /** 1 for the lane's first player, 2 for its second. */
  lanePosition: number;
  me: boolean;
}

const LANE_OF: Record<string, string> = { top: "top", jungle: "jungle", middle: "middle", bottom: "bottom", utility: "bottom" };

export function pinsOf(team: ChampSelectPlayer[], local: number): Pin[] {
  const inLane = new Map<string, number>();
  return team.flatMap((p, slot) => {
    const position = (p.assignedPosition ?? "").toLowerCase();
    const lane = LANE_OF[position];
    if (!lane) return [];
    const lanePosition = (inLane.get(lane) ?? 0) + 1;
    inLane.set(lane, lanePosition);
    return [{ slot, position, lane, lanePosition, me: p.cellId === local }];
  });
}

/** When a pin's path starts, from the start of the opening; the pin follows 130 ms later. */
export const pinDelay = (slot: number) => (slot + 1) * 630;

/** The last pin has landed (its video runs 2 s at most). The client waits about 3 s more. */
const FULL_MS = pinDelay(4) + 130 + 2000;
const STILL_MS = 2000;
/** The client drops the videos when planning is this short. */
const SHORT_PLANNING_MS = 12_000;
/** The client starts its opening this long into planning; its pins' sounds run from there. */
const CLIENT_START_MS = 390;
/** Arriving later than this into planning, there is no opening. */
const LATE_MS = 2500;

export function introLength(o: { hasPosition: boolean; phase: string; timeLeft: number; total: number; reduce: boolean }): { animate: boolean; length: number; behind: number } {
  const into = o.total - o.timeLeft;
  if (!o.hasPosition || o.phase !== "PLANNING" || into > LATE_MS) return { animate: false, length: 0, behind: 0 };
  if (o.reduce || o.total <= SHORT_PLANNING_MS) return { animate: false, length: STILL_MS, behind: 0 };
  // Hexcore's screen comes a little after the client's: the pins drop when the client's do.
  const behind = Math.max(0, into - CLIENT_START_MS);
  return { animate: true, length: FULL_MS - behind, behind };
}
