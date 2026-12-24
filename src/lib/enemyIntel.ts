// What the champions of a team add up to in a draft: how much of their damage is physical or
// magic, and how tough, controlling and mobile they are. From the game's own champion data
// (tacticalInfo and playstyleInfo, rated 1 to 3), so it works for every mode and champion.

import { tk } from "@/i18n";

export interface ChampionTraits {
  title?: string;
  roles?: string[];
  tacticalInfo?: { difficulty?: number; attackType?: string; damageType?: string };
  playstyleInfo?: { damage?: number; durability?: number; crowdControl?: number; mobility?: number; utility?: number };
}

export interface TeamProfile {
  /** Champions counted. */
  count: number;
  /** Share of physical damage, 0..100 (the rest is magic). */
  physical: number;
  /** Averages, 1..3. */
  durability: number;
  crowdControl: number;
  mobility: number;
  /** Champions who can stand in front: the tanks, and whoever is as tough as one. */
  front: number;
}

/** How much of a champion's damage is physical: 1, 0, or half for a mix. */
const physicalShare = (type?: string) => (type === "kPhysical" ? 1 : type === "kMagic" ? 0 : 0.5);

export function teamProfile(list: (ChampionTraits | undefined)[]): TeamProfile | null {
  const known = list.filter((c): c is ChampionTraits => !!c?.tacticalInfo && !!c.playstyleInfo);
  if (!known.length) return null;
  let total = 0;
  let physical = 0;
  for (const c of known) {
    // Who deals more counts for more: a tank's damage type says little about the team.
    const weight = (c.playstyleInfo!.damage || 1) ** 2;
    total += weight;
    physical += weight * physicalShare(c.tacticalInfo!.damageType);
  }
  const average = (of: "durability" | "crowdControl" | "mobility") => known.reduce((s, c) => s + (c.playstyleInfo![of] || 1), 0) / known.length;
  const front = known.filter((c) => c.roles?.includes("tank") || c.playstyleInfo!.durability === 3).length;
  return { count: known.length, physical: Math.round((physical / total) * 100), durability: average("durability"), crowdControl: average("crowdControl"), mobility: average("mobility"), front };
}

/** What stands out in a team of at least three: what the enemy is weak to, or what yours lacks. */
export type TeamTrait = "armor" | "magicResist" | "noFront" | "onlyPhysical" | "onlyMagic" | "littleControl";
export function standsOut(p: TeamProfile, side: "ally" | "enemy"): TeamTrait | null {
  if (p.count < 3) return null;
  if (side === "enemy") return p.physical >= 70 ? "armor" : p.physical <= 30 ? "magicResist" : null;
  if (!p.front) return "noFront";
  if (p.physical >= 75) return "onlyPhysical";
  if (p.physical <= 25) return "onlyMagic";
  return levelOf(p.crowdControl) === 0 ? "littleControl" : null;
}

/** The one line under a team: for the enemy what to do about it, for yours what it lacks. */
export const TEAM_NOTES: Record<TeamTrait, string> = {
  armor: tk("Mostly physical damage: armor goes a long way"),
  magicResist: tk("Mostly magic damage: magic resist goes a long way"),
  noFront: tk("Nobody to stand in front yet"),
  onlyPhysical: tk("Little magic damage: they only need armor"),
  onlyMagic: tk("Little physical damage: they only need magic resist"),
  littleControl: tk("Little crowd control"),
};

/** 0 low, 1 medium, 2 high, for an average of 1..3. */
export const levelOf = (average: number): 0 | 1 | 2 => (average < 1.65 ? 0 : average < 2.25 ? 1 : 2);

/** Below this many games a win rate says nothing: it is shown without a colour. */
export const ENOUGH_GAMES = 3;
export const recordTone = (games: number, winRate: number): "good" | "bad" | "none" => (games < ENOUGH_GAMES ? "none" : winRate >= 50 ? "good" : "bad");

interface Pairing {
  championId: number;
  winRate: number;
  games: number;
}
/** Your champion's win rate (0..100) against the enemy whose head-to-head lists these are; null when it isn't listed. */
export function headToHead(mine: number, counters: { beatenBy: Pairing[]; beats: Pairing[] } | undefined): { winRate: number; games: number } | null {
  if (!mine || !counters) return null;
  const good = counters.beatenBy.find((m) => m.championId === mine);
  if (good) return { winRate: good.winRate * 100, games: good.games };
  const bad = counters.beats.find((m) => m.championId === mine);
  return bad ? { winRate: (1 - bad.winRate) * 100, games: bad.games } : null;
}
