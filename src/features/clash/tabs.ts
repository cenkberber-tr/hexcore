// Clash's tabs, in the client's order.
import { tk } from "@/i18n";

export type ClashTab = "hub" | "team" | "bracket" | "winners" | "awards";
export const CLASH_TABS: { id: ClashTab; label: string }[] = [
  { id: "hub", label: tk("Hub##clash") },
  { id: "team", label: tk("Team") },
  { id: "bracket", label: tk("Bracket##clash") },
  { id: "winners", label: tk("Winners##clash") },
  { id: "awards", label: tk("Awards##clash") },
];
interface Has { roster?: unknown; bracket?: unknown; tournament?: { lft: boolean } }

/** Team needs a team or teams to look for, Bracket a bracket: greyed out until then, as in the client. */
export const clashTabUsable = (id: ClashTab, c: Has): boolean => (id === "team" ? !!c.roster || !!c.tournament?.lft : id === "bracket" ? !!c.bracket : true);
export const clashTabOf = (wanted: ClashTab | undefined, c: Has): ClashTab => (wanted && clashTabUsable(wanted, c) ? wanted : "hub");
