// How each Collection tab was left (grouping, sort, the "show" boxes) and when it was last
// visited. The client keeps these on the account (LCUPreferences), so Hexcore reads and writes the
// same ones: a choice made in either shows in the other, on every computer. The last visit tells
// which things are new.
import { useCallback, useEffect } from "react";
import { create } from "zustand";
import { usePageActive } from "@/components/PageActive";
import { lcu } from "@/lib/lcu";
import { CHAMPION_GROUPS, CHAMPION_SORTS } from "@/lib/championGroups";
import { GROUP_SORTS, type CollectibleTab } from "@/lib/collectionGroups";
import { useConnection } from "@/stores/connection";

export type PrefTab = "champions" | CollectibleTab;

export interface TabPrefs {
  by: string;
  sort: string;
  unowned: boolean;
  unavailable: boolean;
}

interface Stored {
  schemaVersion?: number;
  data?: { groupingDropdownKey?: string; sortingDropdownKey?: string; lastVisitTime?: number; unownedFilter?: unknown; unavailableFilter?: unknown } | null;
}

/** The client's name for each tab's entry, and the version it writes. */
const ENTRY: Record<PrefTab, [string, number]> = {
  champions: ["lol-collection-champions", 1],
  skins: ["lol-skins-viewer", 2],
  icons: ["lol-collection-summoner-icons", 2],
  wards: ["lol-collection-wards", 3],
  chromas: ["lol-collection-chromas", 2],
  finishers: ["lol-collection-finishers", 1],
};
export const prefsPath = (tab: PrefTab) => `/lol-settings/v2/account/LCUPreferences/${ENTRY[tab][0]}`;

/** Our names for groups and sorts (lib/collectionGroups.ts) and the client's. */
const KEYS: Record<string, string> = {
  mine: "myCollection",
  acquired: "acquisitionDate",
  released: "releaseDate",
  alpha: "alphabetical",
  rarest: "mostRare",
  owned: "mostOwned",
  complete: "mostComplete",
};
const NAMES = Object.fromEntries(Object.entries(KEYS).map(([ours, theirs]) => [theirs, ours]));

export const defaultPrefs = (tab: PrefTab): TabPrefs => ({
  by: tab === "champions" ? "allChampions" : "mine",
  sort: tab === "champions" ? "firstLetterAscending" : "acquired",
  unowned: false,
  unavailable: false,
});

/** Grouping by favorites is only Hexcore's: the client is told its plain one, and this computer remembers. */
const PLAIN: Partial<Record<PrefTab, string>> = { champions: "allChampions", skins: "all" };
const favKey = (tab: PrefTab) => `hexcore.collection.${tab}.favorites`;
function rememberFavorites(tab: PrefTab, on: boolean) {
  if (!PLAIN[tab]) return;
  try {
    if (on) localStorage.setItem(favKey(tab), "1");
    else localStorage.removeItem(favKey(tab));
  } catch {
    /* storage unavailable: the next start shows the plain grouping */
  }
}
/** By favorites again, unless another grouping was chosen in the client since. */
export function withFavorites(tab: PrefTab, p: TabPrefs): TabPrefs {
  try {
    return PLAIN[tab] === p.by && localStorage.getItem(favKey(tab)) ? { ...p, by: "favorites" } : p;
  } catch {
    return p;
  }
}

/** The client's entry as ours; what it doesn't have, or another version of it, is the default. */
export function readPrefs(tab: PrefTab, stored: Stored | null | undefined): TabPrefs {
  const start = defaultPrefs(tab);
  const d = stored?.data;
  if (!d || (tab !== "champions" && stored.schemaVersion !== ENTRY[tab][1])) return start;
  const shown = (v: unknown) => v === true || v === "owned";
  const flags = { unowned: shown(d.unownedFilter), unavailable: shown(d.unavailableFilter) };
  if (tab === "champions") {
    const by = CHAMPION_GROUPS.find((g) => g === d.groupingDropdownKey) ?? start.by;
    return { by, sort: CHAMPION_SORTS.find((s) => s === d.sortingDropdownKey) ?? start.sort, ...flags };
  }
  const by = NAMES[d.groupingDropdownKey ?? ""] ?? d.groupingDropdownKey ?? "";
  if (!(by in GROUP_SORTS[tab])) return start;
  return { by, sort: NAMES[d.sortingDropdownKey ?? ""] ?? d.sortingDropdownKey ?? "", ...flags };
}

/** Ours as the client writes it. A sort only Hexcore has is left at the client's first. */
export function writePrefs(tab: PrefTab, p: TabPrefs, now: number) {
  const data = {
    groupingDropdownKey: p.by === "favorites" ? PLAIN[tab] : (KEYS[p.by] ?? p.by),
    lastVisitTime: now,
    sortingDropdownKey: p.sort === "purchase" ? "firstLetterAscending" : (KEYS[p.sort] ?? p.sort),
  };
  const schemaVersion = ENTRY[tab][1];
  if (tab === "champions") return { schemaVersion, data: { ...data, unownedFilter: p.unowned ? "owned" : "none" } };
  if (tab === "skins") return { schemaVersion, data: { ...data, unownedFilter: p.unowned } };
  return { schemaVersion, data: { ...data, unownedFilter: p.unowned, unavailableFilter: p.unavailable } };
}

interface Tab extends TabPrefs {
  /** When the tab was last left (ms), 0 when never: things that came since are new. */
  lastVisit: number;
}
interface State {
  /** The connection these belong to: another account has its own. */
  epoch: number;
  tabs: Partial<Record<PrefTab, Tab>>;
}
export const useCollectionPrefs = create<State>(() => ({ epoch: -1, tabs: {} }));

const asking = new Map<PrefTab, Promise<void>>();

/** Reads a tab's entry once per connection. */
export function loadPrefs(tab: PrefTab): Promise<void> {
  const { epoch } = useConnection.getState();
  if (useCollectionPrefs.getState().epoch !== epoch) {
    asking.clear();
    useCollectionPrefs.setState({ epoch, tabs: {} });
  }
  let p = asking.get(tab);
  if (!p) {
    const put = (t: Tab) => {
      if (useCollectionPrefs.getState().epoch === epoch) useCollectionPrefs.setState((s) => ({ tabs: { ...s.tabs, [tab]: t } }));
    };
    p = lcu
      .get<Stored>(prefsPath(tab))
      .then((stored) => put({ ...withFavorites(tab, readPrefs(tab, stored)), lastVisit: stored?.data?.lastVisitTime ?? 0 }))
      .catch(() => put({ ...defaultPrefs(tab), lastVisit: 0 }));
    asking.set(tab, p);
  }
  return p;
}

function save(tab: PrefTab, p: TabPrefs, visited: number) {
  rememberFavorites(tab, p.by === "favorites");
  const body = writePrefs(tab, p, visited);
  // The client changes its champions entry in place and replaces the others.
  void (tab === "champions" ? lcu.patch(prefsPath(tab), body) : lcu.put(prefsPath(tab), body)).catch(() => undefined);
}

/**
 * A choice on the tab, saved at once, so a reload or quitting there doesn't lose it. The visit
 * isn't over: its time stays, or what is new would lose its mark.
 */
export function changePrefs(tab: PrefTab, p: Partial<TabPrefs>) {
  const s = useCollectionPrefs.getState();
  const old = s.tabs[tab];
  if (!old) return;
  const next = { ...old, ...p };
  useCollectionPrefs.setState({ tabs: { ...s.tabs, [tab]: next } });
  const c = useConnection.getState();
  if (s.epoch === c.epoch && c.status.state === "connected") save(tab, next, old.lastVisit || Date.now());
}

/** A visit shorter than this is the UI mounting twice, not someone looking. */
const VISIT_MS = 400;

/**
 * A tab's preferences for its page; null until the client answered. A change is saved at once;
 * leaving the tab saves them with the time, as the client does.
 */
export function useTabPrefs(tab: PrefTab): { prefs: Tab | null; set: (p: Partial<TabPrefs>) => void } {
  const epoch = useConnection((s) => s.epoch);
  const connected = useConnection((s) => s.status.state === "connected");
  const active = usePageActive();
  const prefs = useCollectionPrefs((s) => (s.epoch === epoch ? (s.tabs[tab] ?? null) : null));
  useEffect(() => {
    if (connected) void loadPrefs(tab);
  }, [tab, epoch, connected]);
  useEffect(() => {
    if (!active) return;
    const from = Date.now();
    return () => {
      const s = useCollectionPrefs.getState();
      const now = Date.now();
      const p = s.tabs[tab];
      const c = useConnection.getState();
      if (!p || now - from < VISIT_MS || s.epoch !== c.epoch || c.status.state !== "connected") return;
      useCollectionPrefs.setState({ tabs: { ...s.tabs, [tab]: { ...p, lastVisit: now } } });
      save(tab, p, now);
    };
  }, [tab, active]);
  const set = useCallback((p: Partial<TabPrefs>) => changePrefs(tab, p), [tab]);
  return { prefs, set };
}
