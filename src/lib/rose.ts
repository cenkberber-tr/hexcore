// Working together with Rose (src-tauri/src/rose.rs): Rose is a separate app that changes the game's
// files; Hexcore talks to it while it runs. This keeps what Rose says (its state, settings, the game
// flow it follows, the custom mod chosen) and asks it for things. Rose answers every client at once,
// so a request waits for the first answer of its kind that fits it.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { isTauri } from "@/lib/lcu";
import { t } from "@/i18n";

export interface RoseStatus {
  path: string | null;
  running: boolean;
  connected: boolean;
  port: number | null;
}

export interface RoseSettings {
  threshold: number;
  autostart: boolean;
  hideEmptyCategories: boolean;
  gamePath: string;
  gamePathValid: boolean;
  version?: string;
}

/** A custom mod as Rose lists it; `relativePath` (or `id`) is what names it. */
export interface RoseMod {
  id?: string;
  modName?: string;
  name?: string;
  displayName?: string;
  relativePath?: string;
  description?: string;
  updatedAt?: string | number;
  thumbnailUrl?: string;
  needsRefresh?: boolean;
  availableForRequestedSkin?: boolean;
  map?: string | number;
  mapName?: string;
}

export interface RoseModState {
  active: boolean;
  modName?: string;
  displayName?: string;
  skinId?: number;
  championId?: number;
  relativePath?: string;
}

export interface RoseRefresh {
  running: boolean;
  done: number;
  total: number;
  name?: string;
}

export interface RoseMessage {
  type: string;
  [key: string]: unknown;
}

interface RoseStore {
  status: RoseStatus;
  settings: RoseSettings | null;
  /** The game flow phase as Rose follows it. */
  phase: string | null;
  /** The custom mod Rose will apply in this champion select. */
  mod: RoseModState | null;
  refresh: RoseRefresh | null;
  /** Bumped when Rose's list of mods changed (added, deleted, renamed, refreshed). */
  modsVersion: number;
}

export const useRose = create<RoseStore>(() => ({
  status: { path: null, running: false, connected: false, port: null },
  settings: null,
  phase: null,
  mod: null,
  refresh: null,
  modsVersion: 0,
}));

/** Kinds after which Rose's lists are worth asking for again. */
const CHANGES_MODS = new Set(["folder-opened-response", "champion-mod-deleted", "champion-mods-bulk-deleted", "category-mod-deleted", "category-mods-bulk-deleted", "champion-mod-renamed", "category-mod-renamed", "mods-refresh-result"]);

type Waiter = { type: string; fits: (m: RoseMessage) => boolean; done: (m: RoseMessage) => void };
const waiters = new Set<Waiter>();

function hear(m: RoseMessage) {
  for (const w of [...waiters]) {
    if (w.type === m.type && w.fits(m)) {
      waiters.delete(w);
      w.done(m);
    }
  }
  switch (m.type) {
    case "settings-data":
      useRose.setState({ settings: m as unknown as RoseSettings });
      break;
    case "phase-change":
      useRose.setState({ phase: typeof m.phase === "string" ? m.phase : null, ...(m.phase === "Lobby" || m.phase === "None" ? { mod: null } : {}) });
      break;
    case "custom-mod-state":
      useRose.setState({ mod: m.active ? (m as unknown as RoseModState) : null });
      break;
    case "mods-refresh-progress":
      useRose.setState({ refresh: { running: !m.stopping, done: Number(m.done) || 0, total: Number(m.total) || 0, name: typeof m.name === "string" ? m.name : undefined } });
      break;
    case "mods-refresh-state":
      useRose.setState((s) => ({ refresh: m.running ? { ...(s.refresh ?? { done: 0, total: 0 }), running: true } : null }));
      break;
  }
  if (CHANGES_MODS.has(m.type)) useRose.setState((s) => ({ modsVersion: s.modsVersion + 1 }));
}

let started = false;

/** Listens to Rose for this window, once. */
function startRose() {
  if (started || !isTauri()) return;
  started = true;
  void listen<RoseStatus>("rose://status", (e) => {
    const was = useRose.getState().status.connected;
    useRose.setState({ status: e.payload });
    if (e.payload.connected && !was) void roseSend({ type: "settings-request" }).catch(() => undefined);
    if (!e.payload.connected) useRose.setState({ mod: null, refresh: null });
  });
  void listen<RoseMessage>("rose://message", (e) => hear(e.payload));
  void invoke<RoseStatus>("rose_status")
    .then((status) => {
      useRose.setState({ status });
      if (status.connected) return roseSend({ type: "settings-request" });
    })
    .catch(() => undefined);
}

/** Rose's state for a component; starts listening the first time. */
export function useRoseStatus(): RoseStatus {
  useEffect(startRose, []);
  return useRose((s) => s.status);
}

export function roseSend(message: RoseMessage): Promise<void> {
  return isTauri() ? invoke("rose_send", { message }) : Promise.reject(new Error("ROSE_NOT_CONNECTED"));
}

/** Sends a request and waits for Rose's answer of the kind `reply` that `fits`. */
export function roseAsk<T = RoseMessage>(message: RoseMessage, reply: string, fits: (m: RoseMessage) => boolean = () => true, ms = 8000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const w: Waiter = {
      type: reply,
      fits,
      done: (m) => {
        window.clearTimeout(timer);
        resolve(m as T);
      },
    };
    const timer = window.setTimeout(() => {
      waiters.delete(w);
      reject(new Error("ROSE_NO_ANSWER"));
    }, ms);
    waiters.add(w);
    roseSend(message).catch((e: unknown) => {
      window.clearTimeout(timer);
      waiters.delete(w);
      reject(e instanceof Error ? e : new Error(String(e)));
    });
  });
}

/** Rose's own name for a mod, for showing. */
export const modName = (m: RoseMod) => m.displayName || m.name || m.modName || m.relativePath || m.id || "";
/** What Rose knows a mod by. */
export const modKey = (m: RoseMod) => m.relativePath || m.id || m.modName || "";

/** Rose refuses to refresh mods while a game is being set up or played. */
export const ROSE_BUSY_PHASES = ["ChampSelect", "GameStart", "InProgress", "Reconnect"];

/** The one-mod categories and the fields Rose reads for each. */
export const ONE_MOD = {
  maps: { request: "request-maps", reply: "maps-response", list: "maps", select: "select-map", idKey: "mapId", dataKey: "mapData" },
  fonts: { request: "request-fonts", reply: "fonts-response", list: "fonts", select: "select-font", idKey: "fontId", dataKey: "fontData" },
  announcers: { request: "request-announcers", reply: "announcers-response", list: "announcers", select: "select-announcer", idKey: "announcerId", dataKey: "announcerData" },
} as const;
export type OneModCategory = keyof typeof ONE_MOD;

/** Words for what went wrong with Rose. */
export function roseError(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (text.includes("ROSE_INSTALLING")) return t("Rose is already being installed.");
  if (text.includes("ROSE_NO_INSTALLER")) return t("Rose's latest release has no setup to download.");
  if (text.includes("ROSE_BAD_DOWNLOAD")) return t("The download does not match what GitHub lists, so it was not opened. Try again.");
  if (text.includes("ROSE_SETUP_NOT_STARTED")) return t("Rose's setup did not open. Windows asks for administrator approval for it.");
  if (text.includes("ROSE_NOT_INSTALLED")) return t("Rose was not found on this computer.");
  if (text.includes("ROSE_NOT_STARTED")) return t("Rose did not start. Windows asks for administrator approval for it.");
  if (text.includes("ROSE_NO_ANSWER")) return t("Rose did not answer.");
  if (text.includes("ROSE_NOT_CONNECTED")) return t("Hexcore is not connected to Rose.");
  return text;
}

/** Changes Rose's settings at once (Rose keeps them); a refusal is told. */
export function saveRoseSettings(patch: Partial<RoseSettings>, onError: (message?: string) => void) {
  const now = useRose.getState().settings;
  if (!now) return;
  const next = { ...now, ...patch };
  useRose.setState({ settings: next });
  void roseAsk<RoseMessage>({ type: "settings-save", threshold: next.threshold, autostart: next.autostart, hideEmptyCategories: next.hideEmptyCategories, gamePath: next.gamePath }, "settings-saved")
    .then((r) => (r.success === false ? onError(typeof r.error === "string" ? r.error : undefined) : undefined))
    .catch((e: unknown) => onError(roseError(e)));
}

let icon: Promise<string | null> | null = null;

/** Rose's own rose for the top bar, read from its install folder once Rose runs. */
export function useRoseIcon(running: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!running || !isTauri()) return;
    icon ??= invoke<string | null>("rose_icon").catch(() => null);
    let alive = true;
    void icon.then((u) => {
      if (!u) icon = null;
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [running]);
  return url;
}
