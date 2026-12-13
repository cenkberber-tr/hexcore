// Settings › Bring Hexcore forward in champion select. The client brings its window to the
// front when champion select starts and again when your turn comes; Hexcore comes back over it
// once the client has, and again a moment later in case the client was slow. The client
// doesn't take the keyboard focus when it comes forward, so focus can't tell whether it did.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useSettings, type WindowSize } from "@/stores/settings";

/** Puts Hexcore's window where the client's is (Settings › Sit over the client). */
export async function matchClientWindow(): Promise<boolean> {
  if (!isTauri()) return false;
  const used = await invoke<WindowSize | null>("window_match_client").catch(() => null);
  if (used && used !== useSettings.getState().windowSize) useSettings.getState().set("windowSize", used);
  return used !== null;
}

/** Schedules the raise; returns a function that cancels it. */
export function bringForwardSoon(): () => void {
  const s = useSettings.getState();
  if (!s.raiseOnChampSelect || !isTauri()) return () => undefined;
  const raise = async () => {
    if (useSettings.getState().matchClientWindow) await matchClientWindow();
    await invoke("window_bring_to_front", { keepOnTop: useSettings.getState().alwaysOnTop }).catch(() => undefined);
  };
  const first = window.setTimeout(() => void raise(), 700);
  const again = window.setTimeout(() => void raise(), 2000);
  return () => {
    window.clearTimeout(first);
    window.clearTimeout(again);
  };
}
