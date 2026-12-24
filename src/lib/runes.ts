// Rune pages. Pages are read and saved through the client (tested on patch
// 16.23); tree structure, names and icons come from CommunityDragon's
// perkstyles.json / perks.json in the app language.
//
// A page's selectedPerkIds has 9 entries:
//   [keystone, primary row 1, row 2, row 3, secondary A, secondary B, shard 1, shard 2, shard 3]
import { bestFirst, fetchBuild } from "./champBuild";
import { normalizeLane } from "./laneMeta";
import { lcu } from "./lcu";

export interface RunePage {
  id: number;
  name: string;
  current: boolean;
  isEditable: boolean;
  isDeletable: boolean;
  /** The client's one page for recommended runes: it takes no slot, and the next one replaces it. */
  isTemporary?: boolean;
  primaryStyleId: number;
  subStyleId: number;
  selectedPerkIds: number[];
  order?: number;
  /** What the client changed on the page because its runes changed. */
  autoModifiedSelections?: unknown[];
  isValid?: boolean;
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
  keystone?: { recommendationDescriptor?: string };
  primaryRecommendationAttribute?: string;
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

export const savePage = (page: Pick<RunePage, "name" | "primaryStyleId" | "subStyleId" | "selectedPerkIds" | "isTemporary"> & { id?: number }) =>
  page.id
    ? lcu.put(`/lol-perks/v1/pages/${page.id}`, { ...page, current: true })
    : lcu.post<RunePage>("/lol-perks/v1/pages", { ...page, current: true });

export const deletePage = (id: number) => lcu.del(`/lol-perks/v1/pages/${id}`);
/** Moves a page to where another one is: behind it when it moves back in the list, else before it. */
export const reorderPage = (page: number, to: number, forward: boolean) => lcu.post("/lol-perks/v1/update-page-order", { destinationPageId: to, offset: forward ? 1 : -1, targetPageId: page });
/** The client marks pages it had to change itself; opening one takes the mark off. */
export const clearAutoModified = (id: number) => lcu.del(`/lol-perks/v1/pages/${id}/auto-modified-selections`);
export const setCurrentPage = (id: number) => lcu.put("/lol-perks/v1/currentpage", id);

/** The page Hexcore writes runes to. */
export const APP_RUNE_PAGE = "Hexcore";

/** Runes that can be put on, and where they come from. */
export interface RuneOption {
  /** "opgg": this patch's games; "client": the client's own recommendation. */
  source: "opgg" | "client";
  primaryStyleId: number;
  subStyleId: number;
  perkIds: number[];
  /** OP.GG: games played with it, and the share of them won (0..1). */
  play?: number;
  winRate?: number;
  /** OP.GG: the lane opponent the page is for. */
  opponentId?: number;
  /** The client: what its keystone is for, what the page is built for, and the spells to take. */
  descriptor?: string;
  attribute?: string;
  spellIds?: number[];
}

export interface RuneTarget {
  position: string;
  mapId: number;
  opponentId?: number;
}

/** How long OP.GG may take before the client's own recommendation is used instead (ms). */
const OPGG_PATIENCE = 5000;

const within = <T,>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });

/** OP.GG's pages for the champion, best first: against the lane opponent when known, in ARAM modes ARAM's. */
async function opggOptions(championId: number, target: RuneTarget): Promise<RuneOption[]> {
  const mode = target.mapId === 12 ? "aram" : target.mapId === 11 ? "ranked" : null;
  if (!mode) return [];
  const build = await fetchBuild(championId, { lane: normalizeLane(target.position), opponentId: target.opponentId, mode });
  return bestFirst(build.runes).map((o) => ({
    source: "opgg",
    ...o.value,
    play: o.play,
    winRate: o.play > 0 ? o.win / o.play : undefined,
    opponentId: build.matchup?.opponentId,
  }));
}

/** The client's own recommended pages. Without a lane on Summoner's Rift, those of the champion's usual one, as the client does. */
async function clientOptions(championId: number, target: RuneTarget): Promise<RuneOption[]> {
  let position = target.position;
  if (!position && target.mapId === 11) position = (await lcu.get<string>(`/lol-perks/v1/recommended-pages-position/champion/${championId}`).catch(() => "")) || "";
  const ask = (p: string) => lcu.get<RecommendedPage[]>(`/lol-perks/v1/recommended-pages/champion/${championId}/position/${p}/map/${target.mapId}`);
  let recs = await ask(position || "NONE");
  // A champion the client has no page for in this lane: its page for any lane.
  if (!recs.length && position && position !== "NONE") recs = await ask("NONE");
  return recs.map((r) => ({ source: "client", primaryStyleId: r.primaryPerkStyleId, subStyleId: r.secondaryPerkStyleId, perkIds: r.perks.map((p) => p.id), descriptor: r.keystone?.recommendationDescriptor, attribute: r.primaryRecommendationAttribute, spellIds: r.summonerSpellIds }));
}

/** Every page to choose from: OP.GG's best three, then the client's, none twice within one of them. Either source may be missing. */
export async function runeOptions(championId: number, target: RuneTarget): Promise<RuneOption[]> {
  const [opgg, client] = await Promise.all([
    within(opggOptions(championId, target), OPGG_PATIENCE * 2).catch(() => [] as RuneOption[]),
    clientOptions(championId, target).catch(() => [] as RuneOption[]),
  ]);
  const seen = new Set<string>();
  return [...opgg.slice(0, 3), ...client].filter((o) => {
    const key = `${o.source}:${o.perkIds.join()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The runes written last: the page they are on, and whether they were picked by hand (auto runes then leave that champion alone). */
export const lastRunes: { pageId: number | null; byHand: number | null } = { pageId: null, byHand: null };

/**
 * The best runes for a champion this patch, put on: OP.GG's page picked often enough with the best
 * win rate (see pickBest). If OP.GG has nothing, is slow, or in Arena, the client's recommendation.
 */
export async function applyBestRunes(championId: number, target: RuneTarget): Promise<RuneOption> {
  // OP.GG being unavailable is no reason to go without runes.
  const best = (await within(opggOptions(championId, target), OPGG_PATIENCE).catch(() => [] as RuneOption[]))[0];
  const option = best ?? (await clientOptions(championId, target))[0];
  if (!option) throw new Error("no recommendation");
  await writeRunes(option, championId);
  return option;
}

/** Whether the client says this page, with these runes, is the one in use (it may take a moment to). */
async function inUse(id: number, perkIds: number[]): Promise<boolean> {
  for (let i = 0; i < 5; i++) {
    if (i) await new Promise((r) => setTimeout(r, 150));
    const now = await lcu.get<RunePage>("/lol-perks/v1/currentpage").catch(() => null);
    if (now?.id === id && perkIds.every((p) => now.selectedPerkIds?.includes(p))) return true;
  }
  return false;
}

/**
 * Put runes on without needing a free page slot, the client's own way: its recommended runes go on
 * a temporary page, which takes no slot and which the next one replaces. A page named after the app
 * that you kept is written over instead, and a page of its own is made only if the client refuses a
 * temporary one. Your own pages are never written over. Each way counts only once the client says
 * the page in use has these runes; when none does, it throws (NO_FREE_PAGE when that is why).
 */
export async function writeRunes(runes: Pick<RuneOption, "primaryStyleId" | "subStyleId" | "perkIds">, championId?: number): Promise<number> {
  const body = { name: APP_RUNE_PAGE, primaryStyleId: runes.primaryStyleId, subStyleId: runes.subStyleId, selectedPerkIds: runes.perkIds };
  const pages = await lcu.get<RunePage[]>("/lol-perks/v1/pages");
  const kept = pages.find((p) => p.isEditable && !p.isTemporary && p.name === APP_RUNE_PAGE);
  const ways: (() => Promise<number | null>)[] = [];
  if (kept) {
    ways.push(async () => {
      await savePage({ ...body, id: kept.id });
      return kept.id;
    });
  }
  ways.push(async () => {
    const made = await lcu.post<RunePage>("/lol-perks/v1/pages", { ...body, isTemporary: true, order: pages.length, ...(championId ? { recommendationChampionId: championId } : {}) });
    return made?.id ?? null;
  });
  ways.push(async () => {
    const inv = await lcu.get<RuneInventory>("/lol-perks/v1/inventory");
    if (!inv.canAddCustomPage) throw new Error("NO_FREE_PAGE");
    return (await savePage(body) as RunePage)?.id ?? null;
  });
  let failure: unknown = null;
  for (const way of ways) {
    try {
      const id = await way();
      if (id === null) continue;
      await setCurrentPage(id);
      if (await inUse(id, runes.perkIds)) {
        lastRunes.pageId = id;
        return id;
      }
    } catch (e) {
      failure = e;
    }
  }
  throw failure ?? new Error("The client did not take the runes");
}
