// What the "Customize Your Identity" window (features/profile/identity) lists and saves. The groups,
// orders and rules are the client's own (rcp-fe-lol-shared-components, "identity-customizer").
import { updateChallengePrefs, type ChallengePrefs } from "./challengePrefs";
import { levelRank, sections, type CollectionChallenge, type Section } from "./challengeCollection";
import { lcu } from "./lcu";
import { applyIcon } from "./profileActions";
import { setRegalia, type CrestType } from "./regalia";
import type { ChallengeTitle } from "./types";

/** The client writes some dates without separators: "20261009T174252.000Z". 0 when there is none. */
export function inventoryDate(s: string | null | undefined): number {
  if (!s) return 0;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(.*)$/.exec(s);
  const ms = Date.parse(m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7] || "Z"}` : s);
  return Number.isNaN(ms) ? 0 : ms;
}

export interface Group<T, H> {
  key: string;
  heading: H;
  items: T[];
}

function collect<T, H>(items: T[], groupOf: (item: T) => [string, H] | null): Group<T, H>[] {
  const out = new Map<string, Group<T, H>>();
  for (const item of items) {
    const g = groupOf(item);
    if (!g) continue;
    const have = out.get(g[0]);
    if (have) have.items.push(item);
    else out.set(g[0], { key: g[0], heading: g[1], items: [item] });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------
// Icons

export interface IdentityIcon {
  id: number;
  title: string;
  description: string;
  /** 0 common … 5 ultimate. */
  rarity: number;
  legacy: boolean;
  /** When it was acquired (ms), 0 for the starting icons. */
  acquired: number;
  /** `esports`: a set the client keeps for esports teams. */
  set?: { name: string; esports: boolean };
}

export type IconGrouping = "all" | "set" | "esports" | "tier";
export type IconHeading = { by: "year"; year: number } | { by: "undated" } | { by: "set"; name: string } | { by: "tier"; tier: number };

/** A region's own value, else Riot's (used for icon rarities and descriptions). */
export function regional<T extends { region?: string }>(list: T[] | undefined, region: string | undefined): T | undefined {
  return list?.find((x) => x.region === region) ?? list?.find((x) => x.region?.toLowerCase() === "riot");
}

/** Newest first everywhere; those without a date come last. */
export function groupIcons(icons: IdentityIcon[], by: IconGrouping): Group<IdentityIcon, IconHeading>[] {
  const sorted = [...icons].sort((a, b) => b.acquired - a.acquired || a.title.localeCompare(b.title));
  const year = (i: IdentityIcon): [string, IconHeading] => {
    if (!i.acquired) return ["undated", { by: "undated" }];
    const y = new Date(i.acquired).getFullYear();
    return [`year-${y}`, { by: "year", year: y }];
  };
  switch (by) {
    case "set":
      return collect<IdentityIcon, IconHeading>(sorted, (i) => (i.set?.name && !i.set.esports ? [`set-${i.set.name}`, { by: "set", name: i.set.name }] : null));
    case "esports":
      return collect(sorted, (i) => (i.set?.esports ? year(i) : null));
    case "tier":
      return collect<IdentityIcon, IconHeading>(
        sorted.sort((a, b) => b.rarity - a.rarity),
        (i) => [`tier-${i.rarity}`, { by: "tier", tier: i.rarity }],
      );
    default:
      return collect(sorted, year);
  }
}

// ---------------------------------------------------------------------------
// Borders

/** The levels that give a new border; a border's theme number is its place here, from 1. */
export const BORDER_LEVELS = [1, 30, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450, 475, 500] as const;
export const earnedBorders = (level: number) => BORDER_LEVELS.filter((l) => l <= Math.max(level, 1));
export const borderTheme = (level: number) => Math.max(earnedBorders(level).length, 1);

// ---------------------------------------------------------------------------
// Tokens

export type TokenOrder = "RARITY" | "LEVEL" | "ACQUIRED";

/** Earned challenges under headings. `up`: the rarest, the highest or the oldest first, as the client's ▲ means. */
export function groupTokens(list: CollectionChallenge[], order: TokenOrder, up: boolean): Section[] {
  const groups = sections(
    list.filter((c) => levelRank(c.currentLevel) > 0),
    order,
  );
  // `sections` puts the rarest and the highest first, but the newest too.
  if (up !== (order === "ACQUIRED")) return groups;
  return groups.reverse().map((g) => ({ ...g, items: [...g.items].reverse() }));
}

export type Tokens = [number | null, number | null, number | null];

/** The three slots filled from the saved ids (the client packs them to the left). */
export const toSlots = (ids: number[]): Tokens => [ids[0] ?? null, ids[1] ?? null, ids[2] ?? null];

/** Puts a token in a slot; one that is already on the banner stays where it is. */
export function placeToken(tokens: Tokens, slot: number, id: number | null): Tokens {
  if (id !== null && tokens.includes(id)) return tokens;
  const next: Tokens = [...tokens];
  next[slot] = id;
  return next;
}

// ---------------------------------------------------------------------------
// Titles

export interface IdentityTitle extends ChallengeTitle {
  contentId: string;
  iconPath: string;
  purchaseDate: string;
  /** "CHALLENGE", "EVENT", "CHAMPION_MASTERY" or "DEFAULT". */
  titleAcquisitionType: string;
  titleAcquisitionName: string | null;
  titleRequirementDescription: string | null;
}

export interface TitleItem {
  title: IdentityTitle;
  name: string;
  owned: boolean;
  /** When it was acquired (ms), 0 when unknown. */
  acquired: number;
  /** The challenge it comes from, with your progress. */
  challenge?: CollectionChallenge;
}

export type TitleSource = "ALL" | "CHALLENGE" | "EVENT" | "CHAMPION_MASTERY";
export type TitleOrder = "RARITY" | "NAME" | "SOURCE" | "LEVEL" | "ACQUIRED";
export type TitleHeading =
  | { by: "top"; percent: number }
  | { by: "other" }
  | { by: "unowned" }
  | { by: "level"; level: string }
  | { by: "year"; year: number }
  | { by: "source"; source: string }
  | null;

const SOURCE_RANK: Record<string, number> = { CHALLENGE: 1, EVENT: 2, CHAMPION_MASTERY: 3 };
const sourceRank = (i: TitleItem) => SOURCE_RANK[i.title.titleAcquisitionType] ?? 4;
/** The title of the very first crystal comes from no challenge of its own (id 0). */
export const isStarterTitle = (title: ChallengeTitle) => title.challengeTitleData?.challengeId === 0;

/** Every title worth showing: those of challenges that exist, and those that say where they come from. */
export function titleItems(all: IdentityTitle[], owned: IdentityTitle[], challenges: Map<number, CollectionChallenge>, nameOf: (t: IdentityTitle) => string): TitleItem[] {
  const mine = new Map(owned.map((x) => [x.contentId, x]));
  return all.flatMap((title) => {
    const from = title.challengeTitleData;
    const challenge = from ? challenges.get(from.challengeId ?? 0) : undefined;
    const have = mine.get(title.contentId);
    if (from ? !challenge && !isStarterTitle(title) : !have && !title.titleAcquisitionName && !title.titleRequirementDescription) return [];
    const acquired = have ? inventoryDate(have.purchaseDate) || (challenge?.currentLevelAchievedTime ?? 0) : 0;
    return [{ title, name: nameOf(title), owned: !!have, acquired, challenge }];
  });
}

export function groupTitles(items: TitleItem[], order: TitleOrder): Group<TitleItem, TitleHeading>[] {
  const level = (i: TitleItem) => (isStarterTitle(i.title) ? 0 : levelRank(i.title.challengeTitleData?.level));
  const byName = (a: TitleItem, b: TitleItem) => a.name.localeCompare(b.name);
  const rarity = (i: TitleItem) => i.challenge?.percentile || Infinity;
  const byRarity = (a: TitleItem, b: TitleItem) => (rarity(a) === rarity(b) ? level(b) - level(a) || byName(a, b) : rarity(a) - rarity(b));
  const bySource = (a: TitleItem, b: TitleItem) => sourceRank(a) - sourceRank(b) || byRarity(a, b);
  const mineFirst = (a: TitleItem, b: TitleItem) => Number(b.owned) - Number(a.owned);
  const compare: Record<TitleOrder, (a: TitleItem, b: TitleItem) => number> = {
    // Those without a share of players (events, mastery) stand under "Other", after the rest.
    RARITY: (a, b) => mineFirst(a, b) || (rarity(a) <= 50 || rarity(b) <= 50 ? byRarity(a, b) : bySource(a, b)),
    NAME: byName,
    SOURCE: (a, b) => sourceRank(a) - sourceRank(b) || mineFirst(a, b) || byRarity(a, b),
    LEVEL: (a, b) => level(b) - level(a) || mineFirst(a, b) || bySource(a, b),
    ACQUIRED: (a, b) => mineFirst(a, b) || b.acquired - a.acquired || bySource(a, b),
  };
  return collect<TitleItem, TitleHeading>([...items].sort(compare[order]), (i) => {
    if (order === "NAME") return ["all", null];
    if (order === "SOURCE") return [`source-${sourceRank(i)}`, { by: "source", source: i.title.titleAcquisitionType }];
    if (order === "LEVEL") {
      const l = level(i) ? i.title.challengeTitleData!.level : null;
      return l ? [`level-${l}`, { by: "level", level: l }] : ["other", { by: "other" }];
    }
    if (!i.owned) return ["unowned", { by: "unowned" }];
    if (order === "ACQUIRED") {
      if (!i.acquired) return ["other", { by: "other" }];
      const year = new Date(i.acquired).getFullYear();
      return [`year-${year}`, { by: "year", year }];
    }
    const top = [1, 5, 10, 25, 50].find((n) => rarity(i) <= n);
    return top ? [`top-${top}`, { by: "top", percent: top }] : ["other", { by: "other" }];
  });
}

// ---------------------------------------------------------------------------
// Banners

export const BANNER_PLAIN = "1";
export const BANNER_PAST_RANK = "2";

export interface BannerEntry {
  isOwned: boolean;
  purchaseDate: string;
  items: { id: string; idSecondary: string; assetPath: string; isSelectable: boolean; isTencentOnly?: boolean; localizedName: string; localizedDescription?: string }[];
}

export interface EventBanner {
  id: string;
  name: string;
  description: string;
  assetPath: string;
  owned: boolean;
  acquired: number;
}

/** Banners beyond the two everyone has, yours first, then the newest ones. */
export function eventBanners(all: Record<string, BannerEntry> | undefined, region: string | undefined): EventBanner[] {
  return Object.values(all ?? {})
    .flatMap((e) => {
      const b = e.items.find((i) => i.isSelectable);
      if (!b || Number(b.id) <= Number(BANNER_PAST_RANK) || (b.isTencentOnly && region !== "TENCENT" && !e.isOwned)) return [];
      return [{ id: b.id, name: b.localizedName, description: b.localizedDescription ?? "", assetPath: b.assetPath, owned: e.isOwned, acquired: inventoryDate(e.purchaseDate) }];
    })
    .sort((a, b) => Number(b.owned) - Number(a.owned) || Number(b.id) - Number(a.id));
}

// ---------------------------------------------------------------------------
// Saving

/** What was chosen in the window; a field left out was not touched. */
export interface IdentityDraft {
  iconId?: number;
  /** `level`: the border's level, for a level border. */
  crest?: { type: CrestType; level?: number };
  bannerId?: string;
  tokens?: Tokens;
  /** -1: no title. */
  titleId?: number;
  /** The title friends see in chat, by its content id ("": none). One you don't own is set only here. */
  chatTitle?: string;
}

/** The challenge preferences a draft changes, or null when it changes none of them. */
export function draftPrefs(d: IdentityDraft): Partial<ChallengePrefs> | null {
  const p: Partial<ChallengePrefs> = {};
  if (d.tokens) p.challengeIds = d.tokens.filter((x): x is number => x !== null);
  if (d.titleId !== undefined) p.titleId = d.titleId;
  if (d.bannerId) p.bannerAccent = d.bannerId;
  if (d.crest && d.crest.type !== "none") {
    p.crestBorder = d.crest.type === "ranked" ? "2" : "1";
    if (d.crest.level) p.borderLevel = d.crest.level;
  }
  return Object.keys(p).length ? p : null;
}

/** Saves what was chosen, and only that. */
export async function saveIdentity(d: IdentityDraft): Promise<void> {
  if (d.iconId !== undefined) await applyIcon(d.iconId);
  if (d.crest || d.bannerId)
    await setRegalia({
      crest: d.crest?.type,
      theme: d.crest?.level ? borderTheme(d.crest.level) : undefined,
      banner: d.bannerId ? (d.bannerId === BANNER_PAST_RANK ? "lastSeasonHighestRank" : "blank") : undefined,
    });
  const prefs = draftPrefs(d);
  if (prefs) await updateChallengePrefs(prefs);
  if (d.chatTitle !== undefined) {
    const sent = lcu.put("/lol-chat/v1/me", { lol: { playerTitleSelected: d.chatTitle } });
    // With a title of your own the profile already has it: chat only follows.
    await (d.titleId === undefined ? sent : sent.catch(() => undefined));
  }
}
