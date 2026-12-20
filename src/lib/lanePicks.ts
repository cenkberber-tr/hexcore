// The two lanes asked for in a lobby.

/**
 * Both lanes after `picked` is chosen for one of them. Choosing the lane the other slot holds
 * swaps the two, as in the client; with nothing to swap in, they stay as they are.
 */
export function pickLane(slot: "first" | "second", picked: string, first: string, second: string): [string, string] {
  const empty = (p: string) => !p || p === "UNSELECTED";
  if (slot === "first") return picked === second ? [picked, first || "UNSELECTED"] : [picked, second || "UNSELECTED"];
  if (picked !== first) return [first || "UNSELECTED", picked];
  return empty(second) ? [first, "UNSELECTED"] : [second, first];
}
