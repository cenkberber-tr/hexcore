// Links between pages: open the page that shows a thing (a champion, a skin…) from anywhere.
import { useNav } from "@/stores/navigation";
import { setSessionValue } from "@/stores/sessionState";

/** The open page's view under this key: the champion whose card lies over it. */
export const CHAMPION_CARD = "championCard";
export interface OpenCard {
  id: number;
  /** The skin it opens on (its number, not its id). */
  skin?: number;
  /** When it was opened: the same champion again is a new card. */
  at: number;
}

/** Open a champion's card over the page that is open; with a skin id, on that skin in the Skins tab. */
export function openChampion(championKey: number, skinId?: number): void {
  const skin = skinId !== undefined && Math.floor(skinId / 1000) === championKey ? skinId % 1000 : undefined;
  const nav = useNav.getState();
  // From one card to another (a rival in the Guide): Back still leads to the page, not through all of them.
  nav.setView(CHAMPION_CARD, { id: championKey, skin, at: Date.now() } satisfies OpenCard, !nav.view[CHAMPION_CARD]);
}

/** Open a skin on its champion's card (its champion is the skin id / 1000). */
export function openSkin(skinId: number): void {
  openChampion(Math.floor(skinId / 1000), skinId);
}

/** One patch's notes ("26.24", as the client writes it); the newest if that patch has none yet. */
export function openPatchNotes(patch: string): void {
  setSessionValue("patchnotes.tab", "read");
  setSessionValue("patchnotes.path", null);
  setSessionValue("patchnotes.query", "");
  setSessionValue("patchnotes.wantPatch", patch);
  useNav.getState().go("patch-notes");
}

/** The latest patch notes, filtered to one champion or item by name. */
export function openPatchNotesFor(name: string): void {
  setSessionValue("patchnotes.tab", "read");
  setSessionValue("patchnotes.path", null);
  setSessionValue("patchnotes.onlyFavs", false);
  setSessionValue("patchnotes.query", name);
  useNav.getState().go("patch-notes");
}

interface Named {
  puuid: string;
  gameName: string;
  tagLine: string;
}

/** A player in Profile Analysis; Back returns to where it was opened. */
export function openInAnalysis(p: Named): void {
  useNav.getState().go("player-lookup", { lookupRiotId: `${p.gameName}#${p.tagLine}`, lookupPuuid: p.puuid });
}

/**
 * Your own match history in Profile Analysis, filtered to one champion and scrolled into view. You
 * are named, as the page otherwise stays on the player it had open.
 */
export function openMyMatchesWith(me: Named, championKey: number): void {
  // Nothing set there earlier may hide these matches.
  for (const [key, value] of Object.entries({ champ: championKey, queue: "all", result: "all", with: "all", from: null, open: null, show: Date.now() })) setSessionValue(`matches.${me.puuid}.${key}`, value);
  openInAnalysis(me);
}

/** The Scenario builder with this champion (its Data Dragon id, e.g. "MissFortune"). */
export function openInScenario(championAlias: string): void {
  setSessionValue("scenario.champion", championAlias);
  useNav.getState().go("scenario");
}
