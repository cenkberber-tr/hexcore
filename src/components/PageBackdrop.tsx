// A page's own full picture, drawn behind the sub-tab row too (the client's
// profile splash reaches the top bar). The shell keeps an empty slot behind its
// sub-tabs; a page portals its picture into it and the picture leaves with it.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePageActive } from "./PageActive";

const SLOT_ID = "page-backdrop";

/** The slot, placed by the shell behind the sub-tabs and the page. */
export function PageBackdropSlot() {
  // A layer of its own (isolate): what a page stacks inside it (z-10) stays behind the page.
  return <div id={SLOT_ID} className="pointer-events-none absolute inset-0 isolate overflow-hidden" aria-hidden />;
}

/** Renders `children` into the shell's backdrop slot. */
export function PageBackdrop({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(SLOT_ID)), []);
  // A page kept hidden by caching mode keeps its picture out of the slot.
  const active = usePageActive();
  return slot && active ? createPortal(children, slot) : null;
}
