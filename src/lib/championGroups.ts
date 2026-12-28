// The Collection's Champions: the client's groupings (position, role, ownership) and sorts, by its
// own keys, since the choice is kept on the account. No React here, so the rules can be tested.
import { fold } from "@/lib/searchText";
import type { ItemGroup } from "./collectionGroups";

/** The client's groups; "favorites" is Hexcore's own. */
export const CHAMPION_GROUPS = ["allChampions", "favorites", "position", "role", "ownership"] as const;
export type ChampionGroupBy = (typeof CHAMPION_GROUPS)[number];
/** The client's sorts; "purchase" is Hexcore's own. */
export const CHAMPION_SORTS = ["firstLetterAscending", "recentlyPlayed", "championMastery", "seasonalChampionMastery", "milestonesPassed", "purchase"] as const;
export type ChampionSort = (typeof CHAMPION_SORTS)[number];

export type Position = "top" | "jungle" | "middle" | "bottom" | "support";
export const POSITIONS: Position[] = ["top", "jungle", "middle", "bottom", "support"];
export const ROLES = ["assassin", "fighter", "mage", "marksman", "support", "tank"] as const;
export type Role = (typeof ROLES)[number];
export type OwnershipGroup = "free" | "rented" | "owned" | "unowned";
const OWNERSHIP: OwnershipGroup[] = ["free", "rented", "owned", "unowned"];

export interface EternalsSet {
  name: string;
  stonesOwned: number;
  milestonesPassed: number;
}

/** A grade the season milestone asks for, one entry per game needed. */
export interface GradeBox {
  grade: string;
  done: boolean;
}

export interface ChampionCard {
  id: number;
  name: string;
  owned: boolean;
  /** In this week's free rotation. */
  free: boolean;
  rental: { ends: number; wins: number } | null;
  /** Unlocked by a linked account (League Unlocked, Game Pass). */
  loyalty: boolean;
  gamePass: boolean;
  bought: number;
  roles: string[];
  positions: Position[];
  art: string | null;
  level: number;
  points: number;
  /** Points inside the level, and what the level takes. */
  levelPoints: number;
  levelGoal: number;
  marks: number;
  marksNeeded: number;
  lastPlayed: number;
  milestone: number;
  grades: GradeBox[];
  bestGrade: string;
  /** Eternals milestones passed, and Eternals owned. */
  milestones: number;
  stonesOwned: number;
  eternals: EternalsSet[];
}

const GRADES = ["D-", "D", "D+", "C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+", "S-", "S", "S+"];
const rank = (g: string) => GRADES.indexOf(g);

/** The boxes of the next season milestone: each grade earned fills the highest one it is good enough for. */
export function gradeBoxes(earned: string[], required: Record<string, number>): GradeBox[] {
  const need = Object.entries(required).sort((a, b) => rank(b[0]) - rank(a[0]));
  const done = need.map(() => 0);
  for (const g of earned) {
    const n = need.findIndex(([want, count], i) => done[i]! < count && rank(g) >= rank(want));
    if (n >= 0) done[n]!++;
  }
  return need.flatMap(([grade, count], i) => Array.from({ length: count }, (_, k) => ({ grade, done: k < done[i]! })));
}

/** The client's milestone numbers: 0, I to IV, then its bonus ones. */
export const roman = (n: number) => ["0", "I", "II", "III", "IV", "V"][Math.min(Math.max(n, 0), 5)]!;
export const BONUS_MILESTONE = 4;

/** What a champion can be played as right now. */
export const usable = (c: ChampionCard) => c.owned || c.free || !!c.rental;

export function sortChampions<T extends ChampionCard>(list: T[], sort: ChampionSort, locale: string): T[] {
  const name = (a: T, b: T) => a.name.localeCompare(b.name, locale, { ignorePunctuation: true });
  const mastery = (a: T, b: T) => b.level - a.level || b.points - a.points || name(a, b);
  const done = (c: T) => c.grades.filter((g) => g.done).length;
  const by: Record<ChampionSort, (a: T, b: T) => number> = {
    firstLetterAscending: name,
    recentlyPlayed: (a, b) => b.lastPlayed - a.lastPlayed || name(a, b),
    championMastery: mastery,
    seasonalChampionMastery: (a, b) => b.milestone - a.milestone || done(b) - done(a) || mastery(a, b),
    milestonesPassed: (a, b) => b.milestones - a.milestones || b.stonesOwned - a.stonesOwned || name(a, b),
    purchase: (a, b) => Number(b.owned) - Number(a.owned) || b.bought - a.bought || name(a, b),
  };
  return [...list].sort(by[sort]);
}

export interface ChampionLabels {
  position: Record<Position, string>;
  role: Record<Role, string>;
  ownership: Record<OwnershipGroup, string>;
  favorites: { starred: string; others: string };
}

/**
 * Headed groups; a champion stands under each position and role it has. "All champions" is one
 * group with no title. Ownership always shows the champions you don't have.
 */
export function groupChampions<T extends ChampionCard>(
  cards: T[],
  by: ChampionGroupBy,
  sort: ChampionSort,
  { query = "", unowned = false, locale, starred = new Set() }: { query?: string; unowned?: boolean; locale: string; /** Favorites, by id: under "Favorites" they show whether you have them or not. */ starred?: ReadonlySet<number> },
  labels: ChampionLabels,
): ItemGroup<T>[] {
  const q = fold(query.trim());
  const list = sortChampions(
    cards.filter((c) => (unowned || by === "ownership" || usable(c) || (by === "favorites" && starred.has(c.id))) && (!q || fold(c.name).includes(q))),
    sort,
    locale,
  );
  const group = (key: string, title: string, items: T[]): ItemGroup<T> => {
    const owned = items.filter((c) => c.owned).length;
    return { key, title, major: true, items, owned, available: items.length, total: items.length };
  };
  const groups =
    by === "position"
      ? POSITIONS.map((p) => group(p, labels.position[p], list.filter((c) => c.positions.includes(p))))
      : by === "role"
        ? ROLES.map((r) => group(r, labels.role[r], list.filter((c) => c.roles.includes(r))))
        : by === "ownership"
          ? OWNERSHIP.map((o) =>
              group(
                o,
                labels.ownership[o],
                list.filter((c) => (o === "free" ? c.free : o === "rented" ? !!c.rental : o === "owned" ? c.owned : !c.owned)),
              ),
            )
          : by === "favorites"
            ? [group("starred", labels.favorites.starred, list.filter((c) => starred.has(c.id))), group("others", labels.favorites.others, list.filter((c) => !starred.has(c.id)))]
            : [group("all", "", list)];
  return groups.filter((g) => g.items.length);
}

const POSITION_KEYS: Record<string, Position> = { TOP: "top", JUNGLE: "jungle", MIDDLE: "middle", BOTTOM: "bottom", SUPPORT: "support" };

/**
 * The positions champions are played in, from the client's own statistics script: it carries a
 * table of play rates per position ({"TOP":{"2":0.0158,…},…}).
 */
export function parsePositions(script: string): Map<number, Position[]> {
  const out = new Map<number, Position[]>();
  const table = script.match(/JSON\.parse\('(\{"(?:TOP|JUNGLE|MIDDLE|BOTTOM|SUPPORT)":\{[^']*\})'\)/)?.[1];
  if (!table) return out;
  const rates = JSON.parse(table) as Record<string, Record<string, number>>;
  for (const [key, of] of Object.entries(rates)) {
    const position = POSITION_KEYS[key];
    if (!position) continue;
    for (const id of Object.keys(of)) out.set(Number(id), [...(out.get(Number(id)) ?? []), position]);
  }
  return out;
}
