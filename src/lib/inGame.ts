import { tk } from "@/i18n";
import type { GameflowPhase } from "./types";

export type InGameMode =
  | "loading"
  | "in-progress"
  | "reconnect"
  | "failed-to-launch"
  | "waiting-stats"
  | "waiting-pre-eog";

/** Maps the current gameflow phase (and whether honor voting is visible) to the active screen mode. */
export function inGameModeOf(
  phase: GameflowPhase | undefined,
  opts?: { honorShowing?: boolean; sequenceName?: string },
): InGameMode | null {
  switch (phase) {
    case "GameStart":
      return "loading";
    case "InProgress":
      return "in-progress";
    case "Reconnect":
      return "reconnect";
    case "FailedToLaunch":
      return "failed-to-launch";
    case "WaitingForStats":
      return "waiting-stats";
    case "PreEndOfGame":
      return opts?.honorShowing ? null : "waiting-pre-eog";
    default:
      return null;
  }
}

const SHORT_WAIT_SEQUENCES = new Set([
  "challenge-level-up-celebration",
  "missions-celebration",
  "ranked-celebration",
]);

/** Delay (ms) before the client reveals the "Skip waiting" button. */
export function skipDelayMs(mode: InGameMode, sequenceName?: string): number {
  if (mode === "waiting-stats") return 5000;
  if (mode === "waiting-pre-eog") {
    return sequenceName && SHORT_WAIT_SEQUENCES.has(sequenceName) ? 2000 : 5000;
  }
  return 0;
}

/** Translation key for the Skip button matching the client's current waiting step. */
export function skipLabelKey(mode: InGameMode, sequenceName?: string): string {
  if (mode === "waiting-stats") return tk("Skip waiting for stats");
  if (mode === "waiting-pre-eog") {
    switch (sequenceName) {
      case "challenge-level-up-celebration":
        return tk("Skip waiting for challenges");
      case "missions-celebration":
        return tk("Skip waiting for missions");
      case "ranked-celebration":
        return tk("Skip waiting for ranked update");
      default:
        return tk("Skip waiting for honor");
    }
  }
  return tk("Skip waiting for stats");
}

export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
}
