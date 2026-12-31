// Which finished games have their replay downloaded by itself (Settings › Replays). Pure.
import { tk } from "@/i18n";

export type AutoReplay = "off" | "all" | "ranked" | "s";
export const AUTO_REPLAY: { value: AutoReplay; label: string }[] = [
  { value: "off", label: tk("Never") },
  { value: "all", label: tk("After every game") },
  { value: "ranked", label: tk("After ranked games") },
  { value: "s", label: tk("When I get an S grade") },
];

const RANKED = new Set([420, 440]);

export interface FinishedGame {
  gameType: string;
  queueId: number;
  remake: boolean;
}

/** Whether a game is one to download; "grade": its grade decides. */
export function wantsReplay(choice: AutoReplay, g: FinishedGame): "yes" | "no" | "grade" {
  if (choice === "off" || g.gameType === "CUSTOM_GAME" || g.remake) return "no";
  if (choice === "all") return "yes";
  if (choice === "ranked") return RANKED.has(g.queueId) ? "yes" : "no";
  return "grade";
}

export const isS = (grade: string | undefined) => !!grade?.startsWith("S");
