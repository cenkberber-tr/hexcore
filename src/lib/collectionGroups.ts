// How the client groups and sorts the Collection's Skins, Icons, Wards, Chromas and Finishers
// (its rcp-fe-lol-collections script): a "group by", the sorts each group allows, and headed
// groups with "owned / available" counts. No React here, so the rules can be tested.

import { fold } from "@/lib/searchText";

export type CollectibleTab = "skins" | "icons" | "wards" | "chromas" | "finishers";
/** "favorites" is Hexcore's own. */
export type GroupBy = "mine" | "favorites" | "all" | "champion" | "set" | "esports" | "tier";
export type GroupSort = "acquired" | "released" | "alpha" | "mastery" | "rarest" | "owned" | "complete" | "event" | "team" | "universe" | "tier";

/** The sorts each tab offers per group; the first group and the keys' order are the client's. */
export const GROUP_SORTS: Record<CollectibleTab, Partial<Record<GroupBy, GroupSort[]>>> = {
  skins: {
    mine: ["acquired", "released", "alpha"],
    favorites: ["acquired", "released", "alpha"],
    all: ["released", "alpha"],
    champion: ["mastery", "owned", "complete", "alpha"],
    set: ["owned", "complete", "alpha", "universe"],
    tier: ["tier"],
  },
  icons: {
    mine: ["acquired", "released", "alpha"],
    all: ["released", "alpha"],
    set: ["rarest", "owned", "complete", "alpha"],
    esports: ["event", "team", "released"],
    tier: ["tier"],
  },
  wards: { mine: ["acquired", "alpha"], all: ["alpha"], set: ["rarest", "owned", "complete", "alpha"], tier: ["tier"] },
  chromas: {
    mine: ["acquired", "released", "alpha"],
    all: ["released", "alpha"],
    champion: ["mastery", "owned", "complete", "alpha"],
    set: ["owned", "alpha"],
    tier: ["tier"],
  },
  finishers: { mine: ["acquired", "released", "alpha"], all: ["released", "alpha"], set: ["owned", "complete", "alpha"], tier: ["tier"] },
};

/** A sort the tab has for this group: the one asked for, else the group's first. */
export function sortFor(tab: CollectibleTab, group: GroupBy, sort: string): GroupSort {
  const list = GROUP_SORTS[tab][group] ?? GROUP_SORTS[tab].mine!;
  return list.includes(sort as GroupSort) ? (sort as GroupSort) : list[0]!;
}

export interface GroupItem {
  id: number;
  name: string;
  owned: boolean;
  /** When it was bought and released (ms), 0 when unknown. */
  bought: number;
  released: number;
  /** Release year, 0 when unknown. */
  year: number;
  /** Owned, sold, in a bundle, or craftable from loot. */
  available: boolean;
  /** 0 (none) to 7 (Transcendent). */
  rarity: number;
  set?: string | null;
  /** The set is the client's hidden list of esports icons. */
  esports?: boolean;
  event?: string;
  team?: string;
  champion?: { id: number; name: string };
  /** The skin a chroma belongs to. */
  parent?: string;
  /** The world a skin's set is part of (K/DA, Star Guardian…), and what the client says about it. */
  universe?: { name: string; description: string };
}

export interface ItemGroup<T> {
  key: string;
  title: string;
  /** A heading of its own with no items under it has sub-groups after it. */
  major: boolean;
  /** An esports event: its name stands in the middle between two ornaments. */
  event?: boolean;
  /** A line or two under a heading in the middle (a universe). */
  note?: string;
  /** Drawn without its heading. */
  bare?: boolean;
  /** The tier this group holds, for the rarity buttons. */
  tier?: number;
  items: T[];
  owned: number;
  available: number;
  total: number;
}

export interface GroupLabels {
  purchased: (year: number) => string;
  released: (year: number) => string;
  others: string;
  tier: (rarity: number) => string;
  favorites?: string;
  locale: string;
}

/** `always`: those that show in any case (favorites). What the filters let through: your own things, then what can still be had, then everything. */
export function filterItems<T extends GroupItem>(items: T[], query: string, unowned: boolean, unavailable: boolean, always?: ReadonlySet<number>): T[] {
  const q = fold(query.trim());
  return items.filter(
    (i) =>
      (i.owned || (unowned && (unavailable || i.available)) || !!always?.has(i.id)) &&
      (!q || fold(i.name).includes(q) || fold(i.champion?.name ?? "").includes(q)),
  );
}

export function groupItems<T extends GroupItem>(items: T[], by: GroupBy, sort: GroupSort, labels: GroupLabels, champions: number[] = [], starred: ReadonlySet<number> = new Set()): ItemGroup<T>[] {
  const name = (a: string, b: string) => a.localeCompare(b, labels.locale);
  const byName = (a: T, b: T) => name(a.name, b.name);
  const byOwned = (a: T, b: T) => Number(b.owned) - Number(a.owned) || byName(a, b);
  const count = (list: T[]) => ({ owned: list.filter((i) => i.owned).length, available: list.filter((i) => i.available).length, total: list.length });
  const group = (title: string, list: T[], extra: Partial<ItemGroup<T>> = {}): ItemGroup<T> => ({ key: title, title, major: true, items: list, ...count(list), ...extra });
  const split = (list: T[], keyOf: (i: T) => string) => {
    const m = new Map<string, T[]>();
    for (const i of list) {
      const k = keyOf(i);
      const g = m.get(k);
      if (g) g.push(i);
      else m.set(k, [i]);
    }
    return [...m];
  };
  /** Newest year first, "Others" (no date) last. */
  const years = (list: T[], yearOf: (i: T) => number, title: (y: number) => string) =>
    split(list, (i) => String(yearOf(i)))
      .sort((a, b) => Number(b[0]) - Number(a[0]))
      .map(([y, l]) => [y === "0" ? labels.others : title(Number(y)), l] as [string, T[]]);
  const release = (list: T[]) =>
    years(
      [...list].sort((a, b) => Number(b.owned) - Number(a.owned) || b.released - a.released || byName(a, b)),
      (i) => i.year,
      labels.released,
    );
  /** Whole groups against each other; ties go by name. */
  const order = (groups: [string, T[]][]) => {
    const stat = new Map(groups.map(([k, l]) => [k, { ...count(l), top: Math.max(...l.map((i) => i.rarity)) }]));
    const topOwned = new Map(groups.map(([k, l]) => [k, l.filter((i) => i.owned && i.rarity === stat.get(k)!.top).length]));
    return groups.sort(([a], [b]) => {
      const x = stat.get(a)!;
      const y = stat.get(b)!;
      const d =
        sort === "rarest"
          ? y.top - x.top || topOwned.get(b)! - topOwned.get(a)!
          : sort === "owned"
            ? y.owned - x.owned
            : sort === "complete"
              ? y.owned / y.total - x.owned / x.total || y.owned - x.owned || x.total - y.total
              : 0;
      return d || name(a, b);
    });
  };

  if (by === "favorites") {
    const list = [...items].sort((a, b) => (sort === "acquired" ? b.bought - a.bought : sort === "released" ? b.released - a.released : 0) || byName(a, b));
    return [group(labels.favorites ?? "", list.filter((i) => starred.has(i.id)), { key: "starred" }), group(labels.others, list.filter((i) => !starred.has(i.id)), { key: "others" })].filter((g) => g.items.length);
  }
  if (by === "tier") {
    return [7, 6, 5, 4, 3, 2, 1, 0]
      .map((r) => group(labels.tier(r), items.filter((i) => i.rarity === r).sort(byOwned), { tier: r }))
      .filter((g) => g.items.length);
  }
  if (by === "champion") {
    const groups = order(split([...items].filter((i) => i.champion).sort(byOwned), (i) => i.champion!.name));
    if (sort === "mastery") {
      const rank = new Map(champions.map((id, n) => [id, n]));
      const at = (l: T[]) => rank.get(l[0]!.champion!.id) ?? Infinity;
      groups.sort((a, b) => (at(a[1]) === at(b[1]) ? name(a[0], b[0]) : at(a[1]) - at(b[1])));
    }
    return groups.map(([k, l]) => group(k, l));
  }
  if (by === "set") {
    const inner = sort === "rarest" ? (a: T, b: T) => b.rarity - a.rarity || byName(a, b) : byOwned;
    // Icons outside every set are left out; the others' go under "Others" (set: null).
    const listed = items.filter((i) => i.set !== undefined && !i.esports).sort(inner);
    if (sort === "universe") {
      // Each world, then its sets by name.
      return split(listed.filter((i) => i.universe), (i) => i.universe!.name)
        .sort((a, b) => name(a[0], b[0]))
        .flatMap(([k, l]) => [
          { ...group(k, l, { event: true, note: l[0]!.universe!.description }), items: [] },
          ...split(l, (i) => i.set ?? labels.others)
            .sort((a, b) => name(a[0], b[0]))
            .map(([p, c]) => group(p, c, { key: `${k}/${p}`, major: false })),
        ]);
    }
    return order(split(listed, (i) => i.set ?? labels.others)).flatMap(([k, l]) => {
      if (!l.some((i) => i.parent)) return [group(k, l)];
      // Chromas: the set's name, then each skin of it.
      return [
        { ...group(k, l), items: [] },
        ...split(l, (i) => i.parent ?? i.name).map(([p, c]) => group(p, c, { key: `${k}/${p}`, major: false })),
      ];
    });
  }
  if (by === "esports") {
    const list = items.filter((i) => i.esports).sort(byOwned);
    if (sort === "released") return release(list).map(([k, l]) => group(k, l));
    if (sort === "team") {
      return split(list.filter((i) => i.team?.trim()), (i) => i.team!)
        .sort((a, b) => name(a[0], b[0]))
        .map(([k, l]) => group(k, l));
    }
    return split(list.filter((i) => i.event?.trim()), (i) => i.event!)
      .sort((a, b) => name(a[0], b[0]))
      .flatMap(([k, l]) => [{ ...group(k, l, { event: true }), items: [] }, ...release(l).map(([y, c]) => group(y, c, { key: `${k}/${y}`, major: false }))]);
  }
  // My collection and All.
  if (sort === "acquired") {
    const list = [...items].sort((a, b) => b.bought - a.bought || byName(a, b));
    return years(list, (i) => (i.bought ? new Date(i.bought).getFullYear() : 0), labels.purchased).map(([k, l]) => group(k, l));
  }
  if (sort === "released") return release(items).map(([k, l]) => group(k, l));
  const letter = (i: T) => {
    const c = (i.champion?.name ?? i.name).trim().charAt(0).toLocaleUpperCase(labels.locale);
    return /\d/.test(c) ? "#" : c;
  };
  return split([...items].sort(byOwned), letter)
    .sort((a, b) => name(a[0], b[0]))
    .map(([k, l]) => group(k, l));
}

/** One line of the grid: a heading, or up to `cols` tiles. */
export type GridRow<T> = { kind: "head"; group: ItemGroup<T>; top: number; height: number; first: boolean } | { kind: "tiles"; key: string; items: T[]; top: number; height: number };

/** The grid's lines with their places, so only those in view need drawing. */
export function layoutRows<T>(groups: ItemGroup<T>[], cols: number, rowHeight: number, headHeight: number): { rows: GridRow<T>[]; height: number } {
  const rows: GridRow<T>[] = [];
  let top = 0;
  groups.forEach((g, n) => {
    if (!g.bare) {
      const height = g.note ? 125 : g.event ? 110 : headHeight;
      rows.push({ kind: "head", group: g, top, height, first: n === 0 });
      top += height;
    }
    for (let i = 0; i < g.items.length; i += cols) {
      rows.push({ kind: "tiles", key: `${g.key}#${i}`, items: g.items.slice(i, i + cols), top, height: rowHeight });
      top += rowHeight;
    }
  });
  return { rows, height: top };
}
