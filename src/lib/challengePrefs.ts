// Challenge display preferences: tokens, title and banner accent share one
// endpoint, and any field left out is reset by the client (seen on patch 16.23).
// So every update re-sends the current values for the fields it doesn't change.
import { lcu } from "./lcu";
import type { ChallengeSummary } from "./types";

export interface ChallengePrefs {
  challengeIds: number[];
  /** Title item id; -1 = no title. */
  titleId: number;
  /** "1" = normal banner, "2" = hidden banner (KBotExt method). */
  bannerAccent: string;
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
  const current: ChallengePrefs = {
    challengeIds: parseSelected(summary.selectedChallengesString),
    titleId: summary.title?.itemId ?? -1,
    bannerAccent: summary.bannerId || "1",
  };
  const next = { ...current, ...change };
  const extra = summary as ChallengeSummary & { crestId?: string; prestigeCrestBorderLevel?: number };
  await lcu.post("/lol-challenges/v1/update-player-preferences/", {
    challengeIds: next.challengeIds,
    // Verified: a title item id sets it, "" removes it.
    title: next.titleId === -1 ? "" : String(next.titleId),
    bannerAccent: next.bannerAccent,
    // Left out, these are cleared too (crestId went "2" → "" in a test).
    ...(extra.crestId ? { crestBorder: extra.crestId } : {}),
    prestigeCrestBorderLevel: extra.prestigeCrestBorderLevel ?? 0,
  });
}
