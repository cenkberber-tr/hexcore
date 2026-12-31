// Moving through the champion grid with the keyboard.

/** The tile an arrow, Home or End leads to from `at`, or null when the key means nothing there. `loop`: after the last comes the first. */
export function nextTile(at: number, key: string, count: number, columns: number, loop = false): number | null {
  if (count <= 0) return null;
  const to = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - columns, ArrowDown: at + columns, Home: 0, End: count - 1 }[key];
  if (to === undefined) return null;
  if (loop) return (to + count) % count;
  if (to < 0) return null;
  // Down from the row before a short last row goes to its last tile.
  if (to >= count) return key === "ArrowDown" && Math.floor(at / columns) < Math.floor((count - 1) / columns) ? count - 1 : null;
  return to;
}

/** A key that starts a search: one letter or digit, with no shortcut held. */
export const startsSearch = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "isComposing">) =>
  !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing && [...e.key].length === 1 && /[\p{L}\p{N}]/u.test(e.key);
