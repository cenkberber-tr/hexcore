// How the client names your teammates in champion select (rcp-fe-lol-champ-select). Some queues,
// Ranked Solo/Duo and ARAM: Mayhem among them, hide the names of players you didn't queue with:
// each of them gets a stand-in by their place in the team, and your own party's names carry theirs
// in brackets, so everyone can tell whom a message means. A hidden name is never looked up here.
import type { ChampSelectPlayer } from "@/lib/types";
import { t, tk } from "@/i18n";

const STAND_INS = [
  tk("Gromp"),
  tk("Krug"),
  tk("Murk Wolf"),
  tk("Raptor"),
  tk("Scuttle Crab"),
  tk("Minion"),
  tk("Void Grub"),
  tk("Sentinel"),
  tk("Brambleback"),
  tk("Wraith"),
  tk("Poro"),
  tk("Spiderling"),
  tk("Meep"),
  tk("Stellacorn"),
  tk("Sprite"),
  tk("Silverwing"),
  tk("Drake-Hound"),
  tk("Basilisk"),
  tk("Tuskbeast"),
  tk("Wyvern"),
];

type Named = Pick<ChampSelectPlayer, "cellId" | "puuid" | "summonerId" | "gameName" | "nameVisibilityType" | "obfuscatedPuuid" | "obfuscatedSummonerId" | "playerAlias">;

/** Whether the client keeps this player's name from you. */
export const isNameHidden = (p: Named) => (p.nameVisibilityType ? p.nameVisibilityType === "HIDDEN" : !p.gameName && !!(p.obfuscatedPuuid || p.obfuscatedSummonerId));

/** The same player after a pick order swap, which moves them to another cell. */
const keyOf = (p: Named) => p.obfuscatedPuuid || p.puuid || `cell${p.cellId}`;

/** Remembers each player's first place in the team: their stand-in stays theirs when places are swapped. */
export function keepPlaces(places: Map<string, number>, team: Named[]) {
  team.forEach((p, i) => {
    if (!places.has(keyOf(p))) places.set(keyOf(p), i);
  });
}

export interface TeammateName {
  /** Their real name, or "" where the client hides it. */
  name: string;
  /** What the client shows for them: the name, the stand-in, or "name (stand-in)". */
  shown: string;
}

export function teammateName(p: Named, places: Map<string, number>, lookedUp?: string): TeammateName {
  const standIn = p.playerAlias || t(STAND_INS[(places.get(keyOf(p)) ?? 0) % STAND_INS.length]!);
  if (isNameHidden(p)) return { name: "", shown: standIn };
  const name = p.gameName || lookedUp || "";
  if (p.nameVisibilityType === "UNHIDDEN") return { name, shown: name ? `${name} (${standIn})` : standIn };
  return { name, shown: name };
}
