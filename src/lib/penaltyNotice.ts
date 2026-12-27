import type { SearchError } from "@/lib/lobbyRules";

/** The penalty told last: coming back to the lobby doesn't tell it again. */
let told = "";

/** Whether a penalty hasn't been told yet; it counts as told from here on. Once it is over, the same one is new again. */
export function newPenalty(p: SearchError | null): boolean {
  const key = p ? `${p.id ?? ""}:${p.errorType}:${p.penalizedSummonerId}` : "";
  const fresh = !!key && key !== told;
  told = key;
  return fresh;
}
