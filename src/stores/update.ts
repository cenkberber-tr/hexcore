// App updates through tauri-plugin-updater: signed installers published as a
// GitHub release with a latest.json manifest (see scripts/release-manifest.mjs).
// Nothing is downloaded until the user chooses to install.
import { create } from "zustand";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { UPDATES } from "@/lib/edition";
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
  /** When Hexcore looks again by itself; null before the first check. */
  nextAt: number | null;
  /** Checks that failed one after another. */
  fails: number;
  /** Resolves false when the check failed. */
  checkNow: (opts?: { silent?: boolean }) => Promise<boolean>;
  install: () => Promise<void>;
  /** The "update available, install now?" dialog is waiting to be shown. */
  prompt: boolean;
  /** "Later": close the dialog until the next start (the Updates panel can still install). */
  dismissPrompt: () => void;
}

/** Startup check delay, waits after failed checks in a row, and the time between checks. */
const FIRST_CHECK_MS = 4_000;
const RETRY_MS = [30_000, 120_000, 600_000];
const RECHECK_MS = 60 * 60_000;
/** How often it is asked whether a check is due. */
const LOOK_MS = 10_000;

/** When to look again: an hour after a check, sooner after a failed one. Pure. */
export const nextCheck = (now: number, fails: number) => now + (fails ? (RETRY_MS[fails - 1] ?? RECHECK_MS) : RECHECK_MS);

let promptedVersion: string | null = null;

export const useUpdate = create<UpdateStore>((set, get) => ({
  status: "idle",
  update: null,
  progress: null,
  error: null,
  checkedAt: null,
  nextAt: null,
  fails: 0,
  prompt: false,
  dismissPrompt: () => set({ prompt: false }),
  checkNow: async (opts) => {
    if (!UPDATES || !isTauri() || get().status === "checking" || get().status === "downloading") return true;
    set({ status: "checking", error: null });
    try {
      const update = await check({ timeout: 30_000 });
      set({ update, status: update ? "available" : "none", checkedAt: Date.now(), nextAt: nextCheck(Date.now(), 0), fails: 0 });
      // An automatic check asks with a dialog in the middle of the screen, once per version per run.
      // (A manual check happens on the Updates panel, which already shows the version.)
      if (update && opts?.silent && promptedVersion !== update.version) {
        promptedVersion = update.version;
        set({ prompt: true });
      }
      return true;
    } catch (e) {
      const fails = get().fails + 1;
      set({ status: "error", error: errorMessage(e), checkedAt: Date.now(), nextAt: nextCheck(Date.now(), fails), fails });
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

/** A new version waits to be installed. */
export const useUpdateReady = () => useUpdate((s) => !!s.update && (s.status === "available" || s.status === "downloading"));

/**
 * Automatic checks, always on: right after startup and every hour while the app runs (it often lives
 * in the tray for days; after sleep the due one comes at once), sooner after a failed one. Returns a
 * cleanup function.
 */
export function startAutoUpdateChecks(): () => void {
  if (!UPDATES || !isTauri()) return () => undefined;
  const look = () => {
    const { status, nextAt, checkNow } = useUpdate.getState();
    if (status === "available" || status === "downloading" || (nextAt && Date.now() < nextAt)) return;
    void checkNow({ silent: true });
  };
  let every: ReturnType<typeof setInterval> | undefined;
  const first = setTimeout(() => {
    look();
    every = setInterval(look, LOOK_MS);
  }, FIRST_CHECK_MS);
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
