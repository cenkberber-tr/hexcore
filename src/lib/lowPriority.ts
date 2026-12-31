// The low priority queue: after leaving games Riot lets the search begin only once a wait is over.
// The client says who it is for and what is left in the search itself. Pure.

export interface LowPriorityData {
  penalizedSummonerIds?: number[];
  /** The whole wait and what is left of it, in seconds; both 0 without one. */
  penaltyTime?: number;
  penaltyTimeRemaining?: number;
  /** "LEAVER_BUSTED", or "QUEUE_DELAY" when Riot's servers are busy and nobody did anything. */
  reason?: string;
}

/** What is left of it, and whether it is yours (or a party member's); null without a wait. */
export function lowPriority(data: LowPriorityData | null | undefined, me: number | undefined): { left: number; mine: boolean } | null {
  const left = data?.penaltyTimeRemaining ?? 0;
  if (left <= 0) return null;
  return { left, mine: !!me && !!data?.penalizedSummonerIds?.includes(me) };
}
