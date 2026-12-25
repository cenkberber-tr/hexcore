// Links between pages: open the page that shows a thing (a champion, a skin…) from anywhere.
import { useNav } from "@/stores/navigation";
import { setSessionValue } from "@/stores/sessionState";

/**
 * Where a champion card was opened from (another page): closing the card goes back there, to
 * the same scroll positions (the page's, and any box marked `data-keep-scroll`).
 */
let returnTrip: { main: number; boxes: Record<string, number> } | null = null;

function captureScroll() {
  const boxes: Record<string, number> = {};
  document.querySelectorAll<HTMLElement>("[data-keep-scroll]").forEach((el) => {
    boxes[el.dataset.keepScroll!] = el.scrollTop;
  });
  returnTrip = { main: document.querySelector("main")?.scrollTop ?? 0, boxes };
}

/** Scroll back once the page has drawn enough to scroll that far (its data may still be loading). */
function restoreScroll(trip: { main: number; boxes: Record<string, number> }) {
  const start = performance.now();
  const set = (el: Element | null, top: number) => {
    if (!el) return false;
    if (el.scrollHeight - el.clientHeight < top - 1) return false;
    el.scrollTop = top;
    return true;
  };
  const tick = () => {
    let done = set(document.querySelector("main"), trip.main);
    for (const [key, top] of Object.entries(trip.boxes)) done = set(document.querySelector(`[data-keep-scroll="${key}"]`), top) && done;
    if (!done && performance.now() - start < 4000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Closing a card opened from another page: back to that page and place. False when there's none. */
export function returnFromChampion(): boolean {
  const trip = returnTrip;
  returnTrip = null;
  if (!trip) return false;
  useNav.getState().back();
  restoreScroll(trip);
  return true;
}

// Champion Info left some other way (the menu, Back): a later close stays where it is.
useNav.subscribe((s, prev) => {
  if (prev.page === "champions" && s.page !== "champions") returnTrip = null;
});

/** Open a champion's card in Champion Info; with a skin id, on that skin in the Skins tab. */
export function openChampion(championKey: number, skinId?: number): void {
  const nav = useNav.getState();
  if (nav.page !== "champions") captureScroll();
  nav.go("champions");
  if (skinId !== undefined && Math.floor(skinId / 1000) === championKey) nav.setView("openSkinId", skinId, false);
  nav.setView("openChampionId", championKey, false);
}

/** Open a skin in Champion Info (its champion is the skin id / 1000). */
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
