// Multi-select the way Windows Explorer does it: Ctrl (⌘) + click toggles one item,
// Shift + click selects every item from the last clicked one to this one. Used by the
// Store (cart), the Blue Essence helper and Loot's disenchant picker.
import { useRef } from "react";

type Mods = { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };

/** Whether a click asks for multi-select (Ctrl, ⌘ or Shift held). */
export const isMultiClick = (e: Mods) => e.ctrlKey || e.metaKey || e.shiftKey;

/** The keys from `a` to `b` in `order` (both included), or null when either isn't in it. */
export function rangeBetween<K>(order: readonly K[], a: K, b: K): K[] | null {
  const i = order.indexOf(a);
  const j = order.indexOf(b);
  if (i < 0 || j < 0) return null;
  return order.slice(Math.min(i, j), Math.max(i, j) + 1);
}

/**
 * `order`: the selectable items as shown, top to bottom. `setMany` selects (`on`) or
 * clears the given keys. A Shift range takes the state of the item it starts from, so
 * a range can also clear, as in Explorer.
 */
export function useRangeSelect<K>(order: readonly K[], isSelected: (key: K) => boolean, setMany: (keys: K[], on: boolean) => void) {
  const anchor = useRef<K | null>(null);
  return {
    click(e: Mods, key: K) {
      if (e.shiftKey && anchor.current !== null) {
        const keys = rangeBetween(order, anchor.current, key);
        if (keys) {
          setMany(keys, isSelected(anchor.current) || anchor.current === key);
          return;
        }
      }
      anchor.current = key;
      setMany([key], !isSelected(key));
    },
    /** A plain click on an item (or its own button) also starts the next Shift range there. */
    setAnchor(key: K | null) {
      anchor.current = key;
    },
  };
}

/** Keeps Shift + click from selecting the page's text. */
export const noShiftTextSelect = (e: { shiftKey: boolean; preventDefault: () => void }) => {
  if (e.shiftKey) e.preventDefault();
};
