// A key shortcut the player chooses: how a press is written ("Ctrl+E", "F8"), and which ones can be had.

type Press = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

/** Editing text, reloading, and the developer tools of the client's browser. */
const TAKEN = new Set(["F5", "F12", "Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Y", "Ctrl+Z", "Ctrl+Shift+Z", "Ctrl+Shift+V", "Ctrl+R", "Ctrl+Shift+R", "Ctrl+Shift+I"]);

/** What the browser under Hexcore does by itself on a key: find, history, downloads, print, save, new window… Never ours to use. */
const BROWSER = new Set(["F3", "Shift+F3", "F7", ...["F", "G", "H", "J", "N", "O", "P", "S", "T", "U", "W"].map((k) => `Ctrl+${k}`), ...["B", "C", "G", "J", "N", "O", "P", "S", "T", "W"].map((k) => `Ctrl+Shift+${k}`)]);
export const isBrowserKey = (keys: string | null) => keys !== null && BROWSER.has(keys);

/**
 * The shortcut a press is, or null when it can't be one: a function key, or Ctrl (with Shift or not) and a
 * letter or number. Never with Alt: AltGr, for the third signs of a Turkish keyboard, comes as Ctrl+Alt.
 */
export function shortcutOf(e: Press): string | null {
  if (e.altKey || e.metaKey) return null;
  const held = `${e.ctrlKey ? "Ctrl+" : ""}${e.shiftKey ? "Shift+" : ""}`;
  if (/^F([1-9]|1\d|2[0-4])$/.test(e.key)) return held + e.key;
  if (!e.ctrlKey) return null;
  // With Shift a number key gives its sign. The two Turkish i's count as one, whatever Caps Lock makes of them.
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
  const letter = /^\p{L}$/u.test(e.key) ? e.key.toUpperCase().replace("İ", "I") : null;
  return digit || letter ? held + (digit ?? letter) : null;
}

export const isTaken = (keys: string) => TAKEN.has(keys) || BROWSER.has(keys);
