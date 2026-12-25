// Hexcore Settings › Rose › "Start Rose with Hexcore": Rose is started once per run of Hexcore, through the
// same command as the "Start Rose" button (Windows asks for administrator approval).
import { invoke } from "@tauri-apps/api/core";
import { lcu } from "@/lib/lcu";
import { ROSE_BUSY_PHASES, roseError, type RoseStatus } from "@/lib/rose";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";

/** Kept while this run of Hexcore lasts: a reload of the UI (F5) must not start Rose again. */
const DONE_KEY = "hexcore.roseStarted";
/** By now the watcher has looked for a running Rose, and the client is connected if it is open. */
const WAIT_MS = 5000;
/** Rose restarts the client's window as it starts: not during these. */
const BUSY = ["ReadyCheck", ...ROSE_BUSY_PHASES];

export async function startRoseNow(): Promise<void> {
  const status = await invoke<RoseStatus>("rose_status").catch(() => null);
  if (!status?.path || status.running) return;
  const phase = await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => "None");
  if (BUSY.includes(phase)) {
    notify.info(t("Rose was not started"), t("Rose restarts the client's window as it starts, so not during champion select or a game. Start it later in Hexcore Settings."));
    return;
  }
  await invoke("rose_start").catch((e: unknown) => notify.error(t("Could not start Rose"), roseError(e)));
}

/** At Hexcore's start, if the setting is on. Returns the clean-up. */
export function startRoseWithHexcore(): () => void {
  if (sessionStorage.getItem(DONE_KEY)) return () => undefined;
  const timer = window.setTimeout(() => {
    // Marked even when off: turning the setting on later must not start Rose at the next reload.
    sessionStorage.setItem(DONE_KEY, "1");
    if (useSettings.getState().roseWithHexcore) void startRoseNow();
  }, WAIT_MS);
  return () => window.clearTimeout(timer);
}
