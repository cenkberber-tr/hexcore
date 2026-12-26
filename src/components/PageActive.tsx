// Whether the page a component belongs to is the one on screen. With caching mode on, pages
// you left stay mounted but hidden (App.tsx, PageCache): anything a page puts outside itself
// (its backdrop, window-wide keys such as Escape) checks this so a hidden page stays quiet.
import { createContext, useContext, useRef, type ReactNode } from "react";

export const PageActiveContext = createContext(true);

/** True outside cached pages and for the page on screen. */
export const usePageActive = () => useContext(PageActiveContext);

/**
 * What a page kept behind the open one shows stays as it was: new answers are drawn when the page
 * is back, all at once. Drawn unseen, a player's whole page held up the one just opened. The same
 * element again makes React pass over everything in it.
 */
export function WhileShown({ children }: { children: ReactNode }) {
  const active = usePageActive();
  const last = useRef<ReactNode>(null);
  if (active) last.current = children;
  return <>{last.current}</>;
}
