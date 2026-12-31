// The webview's own shortcuts (downloads, history, find, print, save…) do nothing in an app: Hexcore's own
// window opened the downloads on Ctrl+J. Hexcore's keys and those for editing text are left alone.
import { isBrowserKey, shortcutOf } from "@/lib/shortcut";

export function blockBrowserKeys() {
  window.addEventListener("keydown", (e) => isBrowserKey(shortcutOf(e)) && e.preventDefault(), true);
}
