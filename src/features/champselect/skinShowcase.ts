// Which picture stands behind a teammate's row, and where: the client's own rules and numbers (rcp-fe-lol-champ-select).
import type { ChampSelectPlayer } from "@/lib/types";

/** The splash is 480px wide and moved up by this much, so the face is in the row. */
const USUAL_TOP = -35;

/** The skins the client moves by another amount: by how much, and which. */
const TOPS: [number, number[]][] = [
  [-40, [
    114002,
  ]],
  [-45, [
    1000, 5006, 9000, 19006, 41008, 45009, 56006, 57000, 58000, 58007, 60005, 63005, 96009, 121004,
  ]],
  [-50, [
    6001, 11001, 11009, 12000, 13001, 13010, 16007, 17005, 18000, 18002, 20002, 31006, 34007, 41002, 44000, 57001, 58005, 58006, 58008, 61006, 63006,
    68002, 68003, 69004, 74001, 80008, 83000, 86001, 89000, 89003, 89004, 90006, 96007, 98000, 102003, 103005, 105001, 111003, 115001, 121000, 121001,
    122001, 131011, 133001, 161001, 201003, 222002, 222004, 223000, 223001, 236006, 238002, 245011, 267003, 267007, 412000, 429000, 429001,
  ]],
  [-55, [
    3003, 5000, 11010, 13000, 17004, 17008, 17015, 17016, 17017, 18001, 18005, 18011, 19000, 29001, 29003, 29006, 29007, 29008, 32007, 34002, 37007,
    51011, 54006, 57004, 57007, 60004, 72002, 74005, 78002, 86000, 89009, 92006, 96010, 98003, 103004, 103007, 104007, 105008, 106005, 110006, 115000,
    161000, 161002, 161003, 163001, 202001, 203000, 236007, 267008, 268001, 421002, 429002, 429003, 432000, 479001,
  ]],
  [-60, [
    12008, 12009, 13003, 19008, 28002, 34000, 57002, 57005, 57006, 78005, 80006, 86011, 91005, 92016, 96002, 96008, 105009, 107008, 111004, 112004,
    115005, 117006, 119006, 150000, 150003, 164000, 222012, 238003, 245002, 254005, 254011, 421001,
  ]],
  [-65, [
    24012, 24013, 54000, 54007, 58009, 96000, 96001, 126004, 131003, 133004, 157003, 157009, 203001,
  ]],
  [-70, [
    53020, 53021, 89008,
  ]],
  [-75, [
    76005, 85006, 121003,
  ]],
  [-80, [
    105010,
  ]],
];
/** The two it moves sideways as well. */
const ASIDE: Record<number, { left: number; top: number }> = { 33000: { left: -25, top: -50 }, 33007: { left: 20, top: -55 } };

const topOf = new Map(TOPS.flatMap(([top, ids]) => ids.map((id) => [id, top] as const)));

export const showcasePlace = (skinId: number) => ASIDE[skinId] ?? { left: 0, top: topOf.get(skinId) ?? USUAL_TOP };

/**
 * The skin behind a teammate's row: the one they wear, or the champion's own look while none is known. Only once the
 * champion is theirs, not while they only show it or still choose. A chroma has no splash of its own: its skin's.
 */
export function showcaseSkin(player: ChampSelectPlayer, choosing: boolean, parents: Map<number, number> | null): number {
  const champion = player.championId;
  if (champion <= 0 || choosing) return 0;
  const chosen = player.selectedSkinId ?? 0;
  if (Math.floor(chosen / 1000) !== champion) return champion * 1000;
  return parents?.get(chosen) ?? chosen;
}
