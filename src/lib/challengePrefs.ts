// Challenge display preferences: tokens, title and banner accent share one
// endpoint, and any field left out is reset by the client (seen on patch 16.23).
// So every update re-sends the current values for the fields it doesn't change.
import { announceChange } from "@/stores/connection";
import { lcu } from "./lcu";
import type { ChallengeSummary } from "./types";

export interface ChallengePrefs {
  challengeIds: number[];
  /** Title item id; -1 = no title. */
  titleId: number;
  /** "1" = plain banner, "2" = last season's rank, "3" and up = an event's. */
  bannerAccent: string;
  /** "1" = level border, "2" = ranked border. */
  crestBorder: string;
  /** The level whose border is shown; 0 = the one of your level. */
  borderLevel: number;
}

export function parseSelected(s: string | undefined): number[] {
  return (s ?? "")
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 3);
}

export async function updateChallengePrefs(change: Partial<ChallengePrefs>): Promise<void> {
  const summary = await lcu.get<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player");
  const extra = summary as ChallengeSummary & { crestId?: string; prestigeCrestBorderLevel?: number };
  const current: ChallengePrefs = {
    challengeIds: parseSelected(summary.selectedChallengesString),
    titleId: summary.title?.itemId ?? -1,
    bannerAccent: summary.bannerId || "1",
    crestBorder: extra.crestId ?? "",
    borderLevel: extra.prestigeCrestBorderLevel ?? 0,
  };
  const next = { ...current, ...change };
  await lcu.post("/lol-challenges/v1/update-player-preferences/", {
    challengeIds: next.challengeIds,
    // Verified: a title item id sets it, "" removes it.
    title: next.titleId === -1 ? "" : String(next.titleId),
    bannerAccent: next.bannerAccent,
    // Left out, these are cleared too (crestId went "2" → "" in a test).
    ...(next.crestBorder ? { crestBorder: next.crestBorder } : {}),
    prestigeCrestBorderLevel: next.borderLevel,
  });
  announceChange("/lol-challenges/v1/summary-player-data/local-player");
}
