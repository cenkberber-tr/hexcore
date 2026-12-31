// App updates through tauri-plugin-updater: signed installers published as a
// GitHub release with a latest.json manifest (see scripts/release-manifest.mjs).
// Nothing is downloaded until the user chooses to install.
import { create } from "zustand";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { CLIENT_HOST } from "@/host/clientHost";
import { errorMessage } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { notify } from "./notifications";
import { t } from "@/i18n";

type Status = "idle" | "checking" | "none" | "available" | "downloading" | "error";

interface UpdateStore {
  status: Status;
  update: Update | null;
  /** 0–1 while downloading, when the size is known. */
  progress: number | null;
  error: string | null;
  checkedAt: number | null;
  /** Resolves false when the check failed. */
  checkNow: (opts?: { silent?: boolean }) => Promise<boolean>;
  install: () => Promise<void>;
  /** The "update available, install now?" dialog is waiting to be shown. */
  prompt: boolean;
  /** "Later": close the dialog until the next start (the Updates panel can still install). */
  dismissPrompt: () => void;
}

/** Startup check delay, retries after a failed background check, and the re-check interval. */
const FIRST_CHECK_MS = 4_000;
const RETRY_MS = [30_000, 120_000, 600_000];
const RECHECK_MS = 60 * 60_000;
/** Window focus re-checks when the last check is older than this. */
const STALE_MS = 60 * 60_000;

let promptedVersion: string | null = null;

export const useUpdate = create<UpdateStore>((set, get) => ({
  status: "idle",
  update: null,
  progress: null,
  error: null,
  checkedAt: null,
  prompt: false,
  dismissPrompt: () => set({ prompt: false }),
  checkNow: async (opts) => {
    if (!isTauri() || get().status === "checking" || get().status === "downloading") return true;
    set({ status: "checking", error: null });
    try {
      const update = await check({ timeout: 30_000 });
      set({ update, status: update ? "available" : "none", checkedAt: Date.now() });
      // An automatic check asks with a dialog in the middle of the screen, once per version per run.
      // Inside the client only the mark on the version tells: the dialog comes with Hexcore's own window.
      // (A manual check happens on the Updates panel, which already shows the version.)
      if (update && opts?.silent && !CLIENT_HOST && promptedVersion !== update.version) {
        promptedVersion = update.version;
        set({ prompt: true });
      }
      return true;
    } catch (e) {
      set({ status: "error", error: errorMessage(e), checkedAt: Date.now() });
      if (!opts?.silent) notify.error(t("Could not check for updates"), errorMessage(e));
      return false;
    }
  },
  install: async () => {
    const update = get().update;
    if (!update) return;
    set({ status: "downloading", progress: null });
    let total = 0;
    let done = 0;
    try {
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        else if (ev.event === "Progress") {
          done += ev.data.chunkLength;
          if (total) set({ progress: done / total });
        }
      });
      // On Windows the installer usually closes the app itself; relaunch covers the rest.
      await relaunch();
    } catch (e) {
      set({ status: "available", error: errorMessage(e) });
      notify.error(t("Update failed"), errorMessage(e));
    }
  },
}));

/**
 * Automatic checks, always on: right after startup (with retries), every hour while
 * the app runs (it often lives in the tray for days), and when the window
 * comes back into focus after a long time. Returns a cleanup function.
 */
export function startAutoUpdateChecks(): () => void {
  if (!isTauri()) return () => undefined;
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  async function backgroundCheck(attempt = 0): Promise<void> {
    if (stopped) return;
    const s = useUpdate.getState().status;
    if (s === "available" || s === "downloading") return;
    if (!(await useUpdate.getState().checkNow({ silent: true })) && !stopped) {
      const delay = RETRY_MS[attempt];
      if (delay !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => void backgroundCheck(attempt + 1), delay);
      }
    }
  }

  const first = setTimeout(() => void backgroundCheck(), FIRST_CHECK_MS);
  const every = setInterval(() => void backgroundCheck(), RECHECK_MS);
  const onFocus = () => {
    const at = useUpdate.getState().checkedAt;
    if (!at || Date.now() - at > STALE_MS) void backgroundCheck();
  };
  window.addEventListener("focus", onFocus);
  return () => {
    stopped = true;
    clearTimeout(first);
    clearTimeout(retryTimer);
    clearInterval(every);
    window.removeEventListener("focus", onFocus);
  };
}
