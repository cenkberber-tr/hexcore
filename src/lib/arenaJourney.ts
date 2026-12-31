// Arena's season journey: the rules of the client's own window (rcp-fe-lol-parties, cherryLobby).
import { fold } from "./searchText";
import type { ChampionSummary } from "./types";

export interface ArenaTask {
  status: string;
}

const MEDALS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/cherry-rated-medallions";

/** The medal of a level: three levels a colour, the gladiator's at the end. */
export function medallion(level: number): string {
  const name = level >= 12 ? "gladiator" : level >= 9 ? "gold" : level >= 6 ? "silver" : level >= 3 ? "bronze" : "wood";
  return `${MEDALS}/${name}-medallion.png`;
}

/** Eighteen champions a page: three rows of six. */
export const PER_PAGE = 18;
export const pageOf = <T>(list: T[], page: number) => list.slice((page - 1) * PER_PAGE, page * PER_PAGE);

/** Five page numbers around the open one. */
export function pageNumbers(page: number, pages: number): number[] {
  const last = Math.min(pages, Math.max(1, page - 2) + 4);
  const first = Math.max(1, last - 4);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Which mission series belongs to which champion: this season's list, else the store's ids, as in the client. */
export function seriesIds(known: Record<string, Record<string, string>>, track: string | undefined, catalog: { itemId: number; itemInstanceId: string }[] | undefined): Record<string, string> | null {
  if (track && known[track]) return known[track]!;
  return catalog ? Object.fromEntries(catalog.map((c) => [c.itemId, c.itemInstanceId])) : null;
}

export function missionsPath(ids: (string | undefined)[]): string | null {
  const wanted = ids.filter(Boolean);
  return wanted.length ? `/lol-cap-missions/v1/getmissions?Ids=${encodeURIComponent(JSON.stringify(wanted))}` : null;
}

/** By mastery the ones never played come last, by name; then the search and the class. */
export function sortChampions(champions: ChampionSummary[], mastery: { championId: number; championPoints: number }[], by: { search: string; sort: "mastery" | "name"; role: string }): ChampionSummary[] {
  const points = new Map(mastery.map((m) => [m.championId, m.championPoints]));
  const wanted = fold(by.search.trim());
  return champions
    .filter((c) => c.id > 0 && c.id < 60000 && (!by.role || c.roles.includes(by.role)) && fold(c.name).includes(wanted))
    .sort((a, b) => (by.sort === "mastery" ? (points.get(b.id) ?? -1) - (points.get(a.id) ?? -1) : 0) || a.name.localeCompare(b.name));
}
