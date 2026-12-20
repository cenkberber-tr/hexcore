// Whether the page a component belongs to is the one on screen. With caching mode on, pages
// you left stay mounted but hidden (App.tsx, PageCache): anything a page puts outside itself
// (its backdrop, window-wide keys such as Escape) checks this so a hidden page stays quiet.
import { createContext, useContext } from "react";

export const PageActiveContext = createContext(true);

/** True outside cached pages and for the page on screen. */
export const usePageActive = () => useContext(PageActiveContext);
