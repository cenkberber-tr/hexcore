// ARAM and ARAM: Mayhem: which champion automation takes, of the cards dealt to you and of the bench.
// Pure; useAutomationEngine asks and acts.
import { baseChampionId } from "./champions";
import type { AutomationSettings } from "@/stores/automation";

export const MOST_PLAYED = [15, 20] as const;

type Wanted = Pick<AutomationSettings, "aramTake" | "aramChampions" | "aramMost" | "aramMostCount">;

/** The champions wanted, best first: your own list, then those you play most (`byPlay`, most played first). */
export function aramWishes(s: Wanted, byPlay: number[]): number[] {
  return [...new Set([...(s.aramTake ? s.aramChampions : []), ...(s.aramMost ? byPlay.slice(0, s.aramMostCount) : [])].map(baseChampionId))];
}

/** By mastery points: the client has no count of games over the years. */
export const byMostPlayed = (mastery: { championId: number; championPoints: number }[]): number[] => [...mastery].sort((a, b) => b.championPoints - a.championPoints).map((m) => m.championId);

const rank = (wishes: number[], id: number) => {
  const at = wishes.indexOf(baseChampionId(id));
  return at < 0 ? Infinity : at;
};

const best = (wishes: number[], ids: number[]): number | undefined => ids.filter((id) => id > 0 && rank(wishes, id) < Infinity).sort((a, b) => rank(wishes, a) - rank(wishes, b))[0];

/** The card to choose, if a wanted champion is among them. */
export const cardToTake = (wishes: number[], cards: number[]) => best(wishes, cards);

/** The bench champion to take: wanted more than the one you have. `open`: what can be had now. */
export function benchToTake(wishes: number[], mine: number, bench: number[], open: (id: number) => boolean): number | undefined {
  const id = best(wishes, bench.filter(open));
  return id !== undefined && rank(wishes, id) < rank(wishes, mine) ? id : undefined;
}

/** Whether you went from a wanted champion to one wanted less: your own choice, which stands. */
export const leftByHand = (wishes: number[], before: number, now: number) => before > 0 && now > 0 && rank(wishes, now) > rank(wishes, before);
