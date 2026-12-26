import { useCallback, useRef } from "react";
import { create } from "zustand";
import { usePageActive } from "@/components/PageActive";

/** Every page, in no particular order (`src/shell/sections.ts` places them in the shell). */
export const PAGE_IDS = [
  "patch-summary",
  "home-event",
  "profile",
  "profile-studio",
  "profile-challenges",
  "profile-ranked",
  "profile-matches",
  "profile-highlights",
  "lobby",
  "champselect",
  "runes",
  "items",
  "item-info",
  "scenario",
  "patch-notes",
  "player-lookup",
  "champions",
  "loot",
  "sanctum",
  "mythic-shop",
  "collection",
  "store",
  "yourshop",
  "panel",
  "advanced",
] as const;

export type PageId = (typeof PAGE_IDS)[number];

/** One place in the app: a page plus whatever sub-view it registered (an open match, a searched player…). */
interface Entry {
  page: PageId;
  view: Record<string, unknown>;
}

const MAX_HISTORY = 50;

interface NavStore {
  page: PageId;
  view: Record<string, unknown>;
  history: Entry[];
  /** A match to open when the merged Match History & Profile Analysis page is shown. */
  focusGameId: number | null;
  /** A Riot ID ("Name#TAG") for Profile Analysis to search as soon as it's shown. */
  lookupRiotId: string | null;
  /** Optional real PUUID hint accompanying `lookupRiotId` so renamed accounts still resolve. */
  lookupPuuid: string | null;
  /** Optional list of Riot IDs (up to 5) for Profile Analysis multi-player Team Overview. */
  lookupMultiRiotIds: string[] | null;
  /** Optional platform ID hint (e.g. "TR1", "EUW1") for Profile Analysis cross-server routing. */
  lookupPlatformId: string | null;
  go: (
    p: PageId,
    opts?: {
      focusGameId?: number;
      lookupRiotId?: string;
      lookupPuuid?: string;
      lookupMultiRiotIds?: string[];
      lookupPlatformId?: string;
    },
  ) => void;
  /** Change a sub-view value; with push, Back returns to the previous value. */
  setView: (key: string, value: unknown, push?: boolean) => void;
  back: () => void;
  clearFocus: () => void;
  clearLookup: () => void;
}

const pushed = (history: Entry[], e: Entry) => [...history, e].slice(-MAX_HISTORY);

function sameView(a: Record<string, unknown>, b: Record<string, unknown>) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (!Object.is(a[k] ?? null, b[k] ?? null)) return false;
  return true;
}

export const useNav = create<NavStore>((set, get) => ({
  page: "patch-summary",
  view: {},
  history: [],
  focusGameId: null,
  lookupRiotId: null,
  lookupPuuid: null,
  lookupMultiRiotIds: null,
  lookupPlatformId: null,
  go: (page, opts) => {
    const { page: cur, view, history } = get();
    const same = cur === page && !opts;
    set({
      page,
      view: same ? view : {},
      history: same ? history : pushed(history, { page: cur, view }),
      focusGameId: opts?.focusGameId ?? null,
      lookupRiotId: opts?.lookupRiotId ?? null,
      lookupPuuid: opts?.lookupPuuid ?? null,
      lookupMultiRiotIds: opts?.lookupMultiRiotIds?.length ? opts.lookupMultiRiotIds : null,
      lookupPlatformId: opts?.lookupPlatformId ?? null,
    });
  },
  setView: (key, value, push = true) => {
    const { page, view, history } = get();
    if (Object.is(view[key], value)) return;
    const next = { ...view, [key]: value };
    const last = history[history.length - 1];
    // Closing what was just opened is the same as going back: don't stack it.
    if (push && last && last.page === page && sameView(last.view, next)) {
      set({ view: next, history: history.slice(0, -1) });
      return;
    }
    set({ view: next, history: push ? pushed(history, { page, view }) : history });
  },
  back: () => {
    const { history } = get();
    const prev = history[history.length - 1];
    if (!prev) return;
    set({
      page: prev.page,
      view: prev.view,
      history: history.slice(0, -1),
      focusGameId: null,
      lookupRiotId: null,
      lookupPuuid: null,
      lookupMultiRiotIds: null,
      lookupPlatformId: null,
    });
  },
  clearFocus: () => set({ focusGameId: null }),
  clearLookup: () =>
    set({
      lookupRiotId: null,
      lookupPuuid: null,
      lookupMultiRiotIds: null,
      lookupPlatformId: null,
    }),
}));

/**
 * A sub-view value of the page this is in. `view` belongs to the open page, and pages left stay
 * mounted behind it (PageCache): a hidden one keeps what it had, or it would follow the open page's
 * player or match and load all over again when you come back.
 */
export function usePageView<T>(key: string): T | undefined {
  const active = usePageActive();
  const last = useRef<unknown>(undefined);
  const value = useNav((s) => (active ? s.view[key] : last.current));
  last.current = value;
  return value as T | undefined;
}

/**
 * Like useState, but the value lives in navigation history: setting it adds a
 * Back step, and coming back to the page restores it.
 */
export function useNavState<T>(key: string, initial: T): [T, (v: T, opts?: { push?: boolean }) => void] {
  const raw = usePageView<unknown>(key);
  const value = (raw === undefined ? initial : raw) as T;
  const set = useCallback((v: T, opts?: { push?: boolean }) => useNav.getState().setView(key, v, opts?.push ?? true), [key]);
  return [value, set];
}
