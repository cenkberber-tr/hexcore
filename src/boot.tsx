// The app itself; main.tsx loads it once client mode (if any) is ready.
import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import App from "./App";
import { CLIENT_HOST } from "./host/clientHost";
import { hideBrokenImages } from "./host/brokenImages";
import { watchDrawing } from "./host/drawGuard";
import { restUnseen } from "./host/restUnseen";
import { keepArt } from "./host/artKeeper";
import { holdTab } from "./host/tabKey";
import { isTauri } from "./lib/lcu";
import { installPeek } from "@/host/peek";
import { blockBrowserKeys } from "@/host/browserKeys";
import { freeKeys, useSettings, type Settings } from "./stores/settings";
import { useDeveloper } from "./stores/developer";
import { t } from "./i18n";
import "./index.css";
import { loadClientFonts } from "./clientFonts";

keepArt();
// Load the client's Beaufort & Spiegel fonts (falls back quietly to bundled fonts offline).
loadClientFonts();
watchDrawing();
holdTab();
hideBrokenImages();
if (CLIENT_HOST) restUnseen();
blockBrowserKeys();
installPeek();

const SETTING_KEYS: (keyof Settings)[] = ["language", "notifyOnConnection", "notifyOnPhase", "reduceMotion", "backgroundVideo", "clientBackgrounds", "theme", "openingVideo", "openingSound", "closeToTray", "attachKeys", "peekKeys", "discordRpc", "discordClientId", "discordShowRank", "revealTeamNames", "autoMultiSearch", "hdSplash", "stillShopCards", "stillMayhemCards", "flatChampionGrid", "hideAccountInfo", "windowSize", "alwaysOnTop", "roseWithHexcore"];
const pick = (s: Settings) => Object.fromEntries(SETTING_KEYS.map((k) => [k, s[k]])) as unknown as Settings;

/**
 * Settings live in localStorage and in a file written by the Rust side. The
 * file wins at startup: localStorage can miss the last change when the app
 * exits before WebView2 flushes it.
 */
async function loadSettings() {
  try {
    const raw = await invoke<string | null>("settings_read");
    // Inside the client the settings just came from the app, which read the file: writing them back
    // here could undo a change made there meanwhile.
    if (raw && !CLIENT_HOST) {
      const merged = freeKeys(pick({ ...pick(useSettings.getState()), ...(JSON.parse(raw) as Partial<Settings>) }));
      useSettings.setState(merged);
    }
  } catch {
    /* no file yet, or not running in Tauri: keep localStorage values */
  }
  // Tray: close-to-tray on/off and menu labels in the app language.
  const syncTray = (s: Settings) =>
    void invoke("tray_configure", { closeToTray: s.closeToTray, showLabel: t("Show"), quitLabel: t("Quit"), accountsLabel: t("Accounts"), displayLabels: [t("Repair the display (without the graphics card)"), t("Use the graphics card again")] }).catch(() => undefined);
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

/** How long a page on screen may go without drawing before Hexcore repairs the display, in ms. */
const DRAW_MS = 15000;

/** Tells Hexcore that the page is up, or that it is on screen and can't draw (src-tauri/src/display.rs). */
function reportDisplay() {
  if (CLIENT_HOST || !isTauri()) return;
  const report = (stuck: boolean) => void invoke("ui_report", { stuck }).catch(() => undefined);
  report(false);
  const timer = window.setTimeout(() => document.visibilityState === "visible" && report(true), DRAW_MS);
  requestAnimationFrame(() => requestAnimationFrame(() => window.clearTimeout(timer)));
}

void Promise.allSettled([loadSettings()]).then(() => {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
  setTimeout(reportDisplay);
  // For scripts/check-flicker.mjs.
  if (CLIENT_HOST && (import.meta.env.DEV || useDeveloper.getState().on)) void import("./shell/screenCheck");
});
