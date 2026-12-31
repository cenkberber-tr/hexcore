// Rune pages. Pages are read and saved through the client (tested on patch
// 16.23); tree structure, names and icons come from CommunityDragon's
// perkstyles.json / perks.json in the app language.
//
// A page's selectedPerkIds has 9 entries:
//   [keystone, primary row 1, row 2, row 3, secondary A, secondary B, shard 1, shard 2, shard 3]
import { fetchChampionBuild, fetchMatchupBuild } from "./champBuild";
import { getChampions, resolveContext } from "./ddragon";
import { fetchCounters } from "./draftMeta";
import { loadGameData } from "./gameData";
import { normalizeLane, type Lane } from "./laneMeta";
import { buildScenarios, readTeams, type Scenario } from "./runeScenarios";
import { lcu } from "./lcu";
import { currentLang } from "@/i18n";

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

/**
 * The two secondary runes after `id` is picked, the older pick first: two different rows, one rune each.
 * One in the same row makes way for it, else the older of the two does. Either way `id` is the newest.
 */
export function pickSecondary(rows: number[][], [older, newer]: [number, number], id: number): [number, number] {
  if (id === older || id === newer) return [older, newer];
  const row = rows.find((r) => r.includes(id));
  return row?.includes(newer) ? [older, id] : [newer, id];
}

/** The runes of a page as one text. The two secondary ones count the same in either order. */
export const perksKey = (ids: number[]) => [...ids.slice(0, 4), ...ids.slice(4, 6).sort((a, b) => a - b), ...ids.slice(6)].join();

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
  /** OP.GG: what the page is for in this draft, and why (lib/runeScenarios.ts). */
  scenario?: Pick<Scenario, "kinds" | "reasons" | "likely" | "best">;
  /** The client: what its keystone is for, what the page is built for, and the spells to take. */
  descriptor?: string;
  attribute?: string;
  spellIds?: number[];
}

export interface RuneTarget {
  position: string;
  mapId: number;
  opponentId?: number;
  /** Champions seen so far, for the scenario of both teams. */
  allies?: number[];
  enemies?: number[];
  /** Also be ready for the opponent that usually goes worst, while yours isn't known (one more question to OP.GG). */
  prepare?: boolean;
}

/** How long OP.GG may take before the client's own recommendation is used instead (ms). */
const OPGG_PATIENCE = 5000;

const within = <T,>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });

/** Whether two runes stand in the same row of a path (or of the shards). */
async function rowsOf(): Promise<(a: number, b: number) => boolean> {
  const { styles } = await loadGameData<{ styles: PerkStyle[] }>("perkstyles.json", currentLang());
  const rows = styles.flatMap((s) => s.slots.map((x) => x.perks));
  return (a, b) => rows.some((r) => r.includes(a) && r.includes(b));
}

/** The opponent that usually beats this champion most in the lane, among those met often enough. */
async function hardestOpponent(championId: number, lane: Lane): Promise<number | undefined> {
  const { beatenBy } = await fetchCounters(championId, lane);
  const games = beatenBy.reduce((s, m) => s + m.games, 0);
  return beatenBy.filter((m) => m.games >= games * 0.05).sort((a, b) => b.winRate - a.winRate)[0]?.championId;
}

/** OP.GG's pages for this draft: this patch's best, against the lane opponent, and for both teams (ARAM: without a lane). */
async function opggOptions(championId: number, target: RuneTarget): Promise<RuneOption[]> {
  const mode = target.mapId === 12 ? "aram" : target.mapId === 11 ? "ranked" : null;
  if (!mode) return [];
  const lane = mode === "ranked" ? normalizeLane(target.position) : null;
  const matchup = async () => {
    if (!lane) return undefined;
    const opponentId = target.opponentId ?? (target.prepare ? await hardestOpponent(championId, lane) : undefined);
    if (!opponentId) return undefined;
    const { runes } = await fetchMatchupBuild(championId, opponentId, lane);
    return { opponentId, likely: !target.opponentId, runes };
  };
  const [general, against, champions, sameRow] = await Promise.all([
    fetchChampionBuild(championId, lane, mode).then((b) => b.runes, () => []),
    matchup().catch(() => undefined),
    resolveContext(undefined, undefined).then(getChampions).catch(() => []),
    rowsOf().catch(() => () => false),
  ]);
  const traits = readTeams(target.enemies ?? [], target.allies ?? [], new Map(champions.map((c) => [Number(c.key), c])));
  return buildScenarios({ general, matchup: against, traits, sameRow }).map(({ kinds, reasons, likely, best, ...page }) => ({ source: "opgg", ...page, scenario: { kinds, reasons, likely, best } }));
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

/** Every page to choose from: OP.GG's for this draft (three at most), then the client's, none twice within one of them. Either source may be missing. */
export async function runeOptions(championId: number, target: RuneTarget): Promise<RuneOption[]> {
  const [opgg, client] = await Promise.all([
    within(opggOptions(championId, target), OPGG_PATIENCE * 2).catch(() => [] as RuneOption[]),
    clientOptions(championId, target).catch(() => [] as RuneOption[]),
  ]);
  const seen = new Set<string>();
  return [...opgg, ...client].filter((o) => {
    const key = `${o.source}:${o.perkIds.join()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The runes written last by this window, and the page they are on. */
export const lastRunes: { pageId: number | null; perkIds: string | null; championId: number | null } = { pageId: null, perkIds: null, championId: null };

const HAND_KEY = "hexcore.runes-by-hand";
/** Longer than any champion select: a mark left behind by a crash doesn't count in the next one. */
const HAND_MS = 20 * 60_000;
/**
 * The champion whose runes the player chose or edited: auto runes leave it alone. In the saved state, not
 * in a variable: the choice is made in the UI inside the client, auto runes run in Hexcore's own window.
 */
export function runesByHand(now = Date.now()): number | null {
  try {
    const mark = JSON.parse(localStorage.getItem(HAND_KEY) ?? "null") as { championId?: number; at?: number } | null;
    return mark?.championId && now - (mark.at ?? 0) < HAND_MS ? mark.championId : null;
  } catch {
    return null;
  }
}
/** Marked before the runes are written, so auto runes can't come in between. The time makes every mark a change, which is what the other window hears of. */
export function markRunesByHand(championId: number | null) {
  try {
    localStorage.setItem(HAND_KEY, JSON.stringify({ championId, at: Date.now() }));
  } catch {
    /* storage unavailable: chosenByHand still looks at the page itself */
  }
}

type PageNow = Pick<RunePage, "id" | "name" | "selectedPerkIds">;
const samePerks = (a: number[] | undefined, b: number[]) => a?.length === b.length && b.every((p) => a.includes(p));

/**
 * Whether the page in use is the player's own doing, which auto runes never write over: another page
 * than the one Hexcore wrote, or that page with its runes changed since (for this champion). Before
 * Hexcore wrote any in this champion select: another page than at its start, or that one changed.
 */
export function chosenByHand(now: PageNow | null, championId: number, wrote: boolean, start: PageNow | null, pageIds: number[]): boolean {
  if (!now) return false;
  if (wrote) {
    if (now.id !== lastRunes.pageId && now.name !== APP_RUNE_PAGE) return true;
    return lastRunes.championId === championId && lastRunes.perkIds !== null && !samePerks(now.selectedPerkIds, lastRunes.perkIds.split(",").map(Number));
  }
  // The client drops a temporary page by itself and goes to another: only a page still there was left on purpose.
  if (!start || !pageIds.includes(start.id)) return false;
  return now.id !== start.id || !samePerks(now.selectedPerkIds, start.selectedPerkIds);
}

/**
 * The best runes for a champion in this draft, put on: the scenario Hexcore would take (both teams,
 * else the lane opponent, else this patch's best). If OP.GG has nothing, is slow, or in Arena, the
 * client's recommendation. `wrote` is false when the page in use has these runes already.
 */
export async function applyBestRunes(championId: number, target: RuneTarget, stillWanted: () => Promise<boolean> = async () => true): Promise<RuneOption & { wrote: boolean }> {
  // OP.GG being unavailable is no reason to go without runes.
  const options = await within(opggOptions(championId, target), OPGG_PATIENCE).catch(() => [] as RuneOption[]);
  const best = options.find((o) => o.scenario?.best) ?? options[0];
  const option = best ?? (await clientOptions(championId, target))[0];
  if (!option) throw new Error("no recommendation");
  const now = lastRunes.pageId === null ? null : await lcu.get<RunePage>("/lol-perks/v1/currentpage").catch(() => null);
  if (now && now.id === lastRunes.pageId && lastRunes.perkIds === option.perkIds.join() && now.selectedPerkIds?.join() === lastRunes.perkIds) return { ...option, wrote: false };
  // Finding them took a while: what the player did meanwhile counts.
  if (!(await stillWanted())) return { ...option, wrote: false };
  await writeRunes(option, championId);
  return { ...option, wrote: true };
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

const PUT_KEY = "hexcore.runes-put";
type Runes = Pick<RuneOption, "primaryStyleId" | "subStyleId" | "perkIds">;
interface PutRunes extends Runes {
  pageId: number;
  at: number;
}
/** The runes put on last, by whichever window did it: in the saved state, as the mark above. */
function runesPut(now = Date.now()): PutRunes | null {
  try {
    const put = JSON.parse(localStorage.getItem(PUT_KEY) ?? "null") as PutRunes | null;
    return put?.pageId && now - put.at < HAND_MS ? put : null;
  } catch {
    return null;
  }
}

/**
 * The runes to put back when the client wrote over them. It takes a temporary page for one of its own
 * recommendations and, some 6 s before champion select ends, turns it into its own pick for the champion,
 * under its own name (seen in the log of 2026-12-26). Null when the page is as it was left.
 */
export function takenByClient(page: Pick<RunePage, "id" | "name" | "isTemporary" | "selectedPerkIds"> | null): PutRunes | null {
  if (!page?.isTemporary || page.name === APP_RUNE_PAGE) return null;
  const put = runesPut();
  return put && put.pageId === page.id && !samePerks(page.selectedPerkIds, put.perkIds) ? put : null;
}
export const putBack = (put: PutRunes) =>
  savePage({ id: put.pageId, name: APP_RUNE_PAGE, isTemporary: true, primaryStyleId: put.primaryStyleId, subStyleId: put.subStyleId, selectedPerkIds: put.perkIds });

/**
 * Put runes on: on the page named after the app, which is made when a page slot is free and written over
 * from then on. Without a free slot they go on a temporary page, the client's own way for recommended runes;
 * the client may write over that one (`takenByClient`), so it comes second. Your own pages are never written
 * over. Each way counts only once the client says the page in use has these runes; when none does, it
 * throws (NO_FREE_PAGE when that is why).
 */
export async function writeRunes(runes: Runes, championId?: number): Promise<number> {
  const body = { name: APP_RUNE_PAGE, primaryStyleId: runes.primaryStyleId, subStyleId: runes.subStyleId, selectedPerkIds: runes.perkIds };
  const [pages, inventory] = await Promise.all([lcu.get<RunePage[]>("/lol-perks/v1/pages"), lcu.get<RuneInventory>("/lol-perks/v1/inventory").catch(() => null)]);
  const kept = pages.find((p) => p.isEditable && !p.isTemporary && p.name === APP_RUNE_PAGE);
  const ways: (() => Promise<number | null>)[] = [];
  if (kept) {
    ways.push(async () => {
      await savePage({ ...body, id: kept.id });
      return kept.id;
    });
  } else if (inventory?.canAddCustomPage) ways.push(async () => ((await savePage(body)) as RunePage)?.id ?? null);
  ways.push(async () => {
    const made = await lcu.post<RunePage>("/lol-perks/v1/pages", { ...body, isTemporary: true, order: pages.length, ...(championId ? { recommendationChampionId: championId } : {}) });
    return made?.id ?? null;
  });
  let failure: unknown = null;
  for (const way of ways) {
    try {
      const id = await way();
      if (id === null) continue;
      await setCurrentPage(id);
      if (await inUse(id, runes.perkIds)) {
        lastRunes.pageId = id;
        lastRunes.perkIds = runes.perkIds.join();
        lastRunes.championId = championId ?? null;
        try {
          localStorage.setItem(PUT_KEY, JSON.stringify({ pageId: id, primaryStyleId: runes.primaryStyleId, subStyleId: runes.subStyleId, perkIds: runes.perkIds, at: Date.now() } satisfies PutRunes));
        } catch {
          /* storage unavailable: nothing is put back then */
        }
        return id;
      }
    } catch (e) {
      failure = e;
    }
  }
  if (!kept && inventory && !inventory.canAddCustomPage) throw new Error("NO_FREE_PAGE");
  throw failure ?? new Error("The client did not take the runes");
}
