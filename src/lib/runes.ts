// Rune pages. Pages are read and saved through the client (tested on patch
// 16.23); tree structure, names and icons come from CommunityDragon's
// perkstyles.json / perks.json in the app language.
//
// A page's selectedPerkIds has 9 entries:
//   [keystone, primary row 1, row 2, row 3, secondary A, secondary B, shard 1, shard 2, shard 3]
import { fetchBuild, pickBest } from "./champBuild";
import { normalizeLane } from "./laneMeta";
import { lcu } from "./lcu";

export interface RunePage {
  id: number;
  name: string;
  current: boolean;
  isEditable: boolean;
  isDeletable: boolean;
  primaryStyleId: number;
  subStyleId: number;
  selectedPerkIds: number[];
  order?: number;
}

export interface PerkSlot {
  type: string; // kKeyStone | kMixedRegularSplashable | kStatMod
  perks: number[];
}

export interface PerkStyle {
  id: number;
  name: string;
  iconPath: string;
  slots: PerkSlot[];
  /** The page card's art per secondary path and keystone ("p8000_s8200_k8008"; 0 for none). */
  assetMap?: Record<string, string>;
}

export interface Perk {
  id: number;
  name: string;
  iconPath: string;
  shortDesc?: string;
  longDesc?: string;
}

export interface RuneInventory {
  canAddCustomPage: boolean;
  ownedPageCount: number;
  customPageCount: number;
}

export interface RecommendedPage {
  primaryPerkStyleId: number;
  secondaryPerkStyleId: number;
  perks: { id: number }[];
  position: string;
  summonerSpellIds?: number[];
}

/** Rows of a style: keystone row, the three regular rows, and the shard rows. */
export function styleRows(style: PerkStyle | undefined) {
  const slots = style?.slots ?? [];
  return {
    keystones: slots.find((s) => s.type === "kKeyStone")?.perks ?? [],
    rows: slots.filter((s) => s.type === "kMixedRegularSplashable").map((s) => s.perks),
    shards: slots.filter((s) => s.type === "kStatMod").map((s) => s.perks),
  };
}

/** A complete, valid default page for a primary/secondary pair. */
export function defaultPerks(primary: PerkStyle, secondary: PerkStyle): number[] {
  const p = styleRows(primary);
  const s = styleRows(secondary);
  return [p.keystones[0]!, p.rows[0]![0]!, p.rows[1]![0]!, p.rows[2]![0]!, s.rows[0]![0]!, s.rows[1]![0]!, ...p.shards.map((r) => r[0]!)];
}

export const savePage = (page: Pick<RunePage, "name" | "primaryStyleId" | "subStyleId" | "selectedPerkIds"> & { id?: number }) =>
  page.id
    ? lcu.put(`/lol-perks/v1/pages/${page.id}`, { ...page, current: true })
    : lcu.post<RunePage>("/lol-perks/v1/pages", { ...page, current: true });

export const deletePage = (id: number) => lcu.del(`/lol-perks/v1/pages/${id}`);
export const setCurrentPage = (id: number) => lcu.put("/lol-perks/v1/currentpage", id);

/**
 * Apply the client's recommended runes for a champion: overwrite the page
 * named after the app if it exists, otherwise create one when there's room.
 * The user's own pages are never overwritten; with no free slot it throws
 * NO_FREE_PAGE so the caller can say so.
 */
export async function applyRecommended(championId: number, position: string, mapId: number, pageName: string): Promise<string> {
  const pos = position || "NONE";
  const recs = await lcu.get<RecommendedPage[]>(`/lol-perks/v1/recommended-pages/champion/${championId}/position/${pos}/map/${mapId}`);
  const rec = recs[0];
  if (!rec) throw new Error("no recommendation");
  return writeAppPage(pageName, rec.primaryPerkStyleId, rec.secondaryPerkStyleId, rec.perks.map((p) => p.id));
}

export interface BestRunesResult {
  /** "created" or "updated". */
  result: string;
  /** "opgg": this patch's blended page (against the lane opponent when known); "client": the client's own recommendation. */
  source: "opgg" | "client";
  /** The lane opponent the page was built against. */
  opponentId?: number;
}

/**
 * The best runes for a champion this patch, written to the app's page: on Summoner's Rift against
 * the lane opponent when it is known, in ARAM modes ARAM's; the page picked often enough with the
 * best win rate (see pickBest). If OP.GG has nothing (or in Arena), the client's recommendation.
 */
export async function applyBestRunes(
  championId: number,
  opts: { position: string; mapId: number; pageName: string; opponentId?: number },
): Promise<BestRunesResult> {
  const lane = normalizeLane(opts.position);
  const mode = opts.mapId === 12 ? "aram" : opts.mapId === 11 ? "ranked" : null;
  if (mode) {
    try {
      const build = await fetchBuild(championId, { lane, opponentId: opts.opponentId, mode });
      const best = pickBest(build.runes);
      if (best) {
        const result = await writeAppPage(opts.pageName, best.value.primaryStyleId, best.value.subStyleId, best.value.perkIds);
        return { result, source: "opgg", opponentId: build.matchup?.opponentId };
      }
    } catch (e) {
      if (e instanceof Error && e.message === "NO_FREE_PAGE") throw e;
      // OP.GG unavailable: the client's own recommendation below.
    }
  }
  const result = await applyRecommended(championId, opts.position, opts.mapId, opts.pageName);
  return { result, source: "client" };
}

/** Overwrite the page named after the app, or create it when there is room; never the user's own pages. */
async function writeAppPage(pageName: string, primaryStyleId: number, subStyleId: number, selectedPerkIds: number[]): Promise<string> {
  const body = { name: pageName, primaryStyleId, subStyleId, selectedPerkIds };
  const [pages, inv] = await Promise.all([lcu.get<RunePage[]>("/lol-perks/v1/pages"), lcu.get<RuneInventory>("/lol-perks/v1/inventory")]);
  const own = pages.find((p) => p.isEditable && p.name === pageName);
  if (own) {
    await savePage({ ...body, id: own.id });
    return "updated";
  }
  if (inv.canAddCustomPage) {
    await savePage(body);
    return "created";
  }
  throw new Error("NO_FREE_PAGE");
}
