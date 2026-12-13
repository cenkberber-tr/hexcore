// A layer over the page and its sub-tab row, for views that take the whole page column the way
// the client's do (the rune page editor covers the Collection's tabs). The shell keeps an empty
// slot over the column; a page portals into it and the view leaves with the page.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TOP_H } from "@/shell/metrics";
import { usePageActive } from "./PageActive";

const SLOT_ID = "page-cover";

/** The slot, placed by the shell over the sub-tabs and the page (under the top bar's height). */
export function PageCoverSlot() {
  // Above the top bar (z-30) so a cover's close button can sit on its edge; it takes no clicks itself.
  return <div id={SLOT_ID} className="pointer-events-none absolute inset-x-0 bottom-0 z-[35]" style={{ top: TOP_H }} />;
}

/** Renders `children` over the page column. Children take clicks with pointer-events-auto. */
export function PageCover({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(SLOT_ID)), []);
  const active = usePageActive();
  return slot && active ? createPortal(children, slot) : null;
}
