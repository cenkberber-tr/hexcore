// The app itself; main.tsx loads it once client mode (if any) is ready.
import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import App from "./App";
import { useSettings, type Settings } from "./stores/settings";
import { t } from "./i18n";
import { toMultiSearchSite } from "./lib/external";
import "./index.css";
import { loadDevFonts } from "./devFonts";

// TEST ONLY: the client's fonts for pixel comparisons (dev app only, see devFonts.ts).
if (import.meta.env.DEV) loadDevFonts();

const SETTING_KEYS: (keyof Settings)[] = ["language", "autoDetect", "notifyOnConnection", "notifyOnPhase", "reduceMotion", "backgroundVideo", "closeToTray", "discordRpc", "discordClientId", "discordShowRank", "revealTeamNames", "autoMultiSearch", "multiSearchSite", "hdSplash", "hideAccountInfo", "windowSize", "alwaysOnTop"];
const pick = (s: Settings) => Object.fromEntries(SETTING_KEYS.map((k) => [k, s[k]])) as unknown as Settings;

/**
 * Settings live in localStorage and in a file written by the Rust side. The
 * file wins at startup: localStorage can miss the last change when the app
 * exits before WebView2 flushes it.
 */
async function loadSettings() {
  try {
    const raw = await invoke<string | null>("settings_read");
    if (raw) {
      const merged = pick({ ...pick(useSettings.getState()), ...(JSON.parse(raw) as Partial<Settings>) });
      useSettings.setState({ ...merged, multiSearchSite: toMultiSearchSite(merged.multiSearchSite) });
    }
  } catch {
    /* no file yet, or not running in Tauri: keep localStorage values */
  }
  // Tray: close-to-tray on/off and menu labels in the app language.
  const syncTray = (s: Settings) =>
    void invoke("tray_configure", { closeToTray: s.closeToTray, showLabel: t("Show"), quitLabel: t("Quit"), accountsLabel: t("Accounts") }).catch(() => undefined);
  syncTray(useSettings.getState());
  let last = JSON.stringify(pick(useSettings.getState()));
  // Make sure the file exists from the first run on.
  void invoke("settings_write", { json: last }).catch(() => undefined);
  useSettings.subscribe((s) => {
    const next = JSON.stringify(pick(s));
    if (next === last) return;
    last = next;
    syncTray(s);
    void invoke("settings_write", { json: next }).catch(() => undefined);
  });
}

// The webview offers what was typed before under every text box (a browser
// autofill list that covers the page). Off unless an input asks for it itself.
document.addEventListener(
  "focusin",
  (e) => {
    const el = e.target;
    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && !el.hasAttribute("autocomplete")) el.setAttribute("autocomplete", "off");
  },
  true,
);

void loadSettings().finally(() => {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
