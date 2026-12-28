// What ties the Items page's one catalogue to the item set open beside it: the set's editor puts
// itself here while it is shown, and the catalogue's items are dragged and added through it.
import type { PointerEvent as ReactPointerEvent } from "react";

export interface SetDesk {
  /** A press on an item: becomes a drag once it moves. */
  grab: (e: ReactPointerEvent, id: number) => void;
  /** Into the highlighted block. */
  add: (id: number) => void;
  /** The press that just ended was a drag, not a click. */
  dragged: () => boolean;
}
export const setDesk: { current: SetDesk | null } = { current: null };

export type PaneId = "sets" | "item" | "build" | "changes";
/** Session keys that carry something from one pane to another. */
export const TO_NEW_SET = "items.toNewSet";
export const TO_OPEN_SET = "items.toOpenSet";
