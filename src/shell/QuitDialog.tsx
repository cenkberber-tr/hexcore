// Quitting closes Hexcore only, as Rose does: the client stays open, Hexcore plays its way off
// the client's own screens (ClientTransition.tsx), and connects again when it starts. The close button
// (inside the client, or the window's when it doesn't go to the tray) asks first; the tray's
// Quit doesn't.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ConfirmDialog } from "@/components/ui";
import { CLIENT_HOST } from "@/host/clientHost";
import { isTauri, lcu } from "@/lib/lcu";
import { t } from "@/i18n";

const useQuit = create<{ open: boolean }>(() => ({ open: false }));

/** Opens the quit question. */
export function askQuit() {
  useQuit.setState({ open: true });
}

export function QuitDialog() {
  const open = useQuit((s) => s.open);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    // The window's close button: the UI that is showing asks.
    const off = listen<{ inClient: boolean }>("quit-requested", (e) => {
      if (e.payload.inClient !== CLIENT_HOST) return;
      if (CLIENT_HOST) void lcu.post("/riotclient/ux-show").catch(() => undefined);
      askQuit();
    });
    return () => void off.then((f) => f());
  }, []);

  async function quit() {
    setBusy(true);
    // Inside the client the UI plays its way out now: the question closes first.
    if (CLIENT_HOST) useQuit.setState({ open: false });
    await invoke("app_quit").catch(() => setBusy(false));
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("Close Hexcore?")}
      confirmLabel={t("Quit")}
      busy={busy}
      onConfirm={() => void quit()}
      onCancel={() => useQuit.setState({ open: false })}
    >
      {CLIENT_HOST ? t("Hexcore closes and the client's own screens come back. Hexcore connects again when you open it.") : t("Hexcore closes.")}
    </ConfirmDialog>
  );
}
