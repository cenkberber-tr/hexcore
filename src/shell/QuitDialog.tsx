// Quitting, like the client's own Exit: Hexcore asks first, and quitting closes the client too
// (through the client's own quit call, which signs out gracefully). The close button inside the
// client, the window's close button (when it doesn't go to the tray) and the tray's Quit all
// come here.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ConfirmDialog } from "@/components/ui";
import { CLIENT_HOST } from "@/host/clientHost";
import { isTauri, lcu } from "@/lib/lcu";
import { useConnection } from "@/stores/connection";
import { t } from "@/i18n";

const useQuit = create<{ open: boolean }>(() => ({ open: false }));

/** Opens the quit question. */
export function askQuit() {
  useQuit.setState({ open: true });
}

export function QuitDialog() {
  const open = useQuit((s) => s.open);
  const connected = useConnection((s) => s.status.state === "connected");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    // The tray's Quit (or the window's close): the UI that is showing asks.
    const off = listen<{ inClient: boolean }>("quit-requested", (e) => {
      if (e.payload.inClient !== CLIENT_HOST) return;
      if (CLIENT_HOST) void lcu.post("/riotclient/ux-show").catch(() => undefined);
      askQuit();
    });
    return () => void off.then((f) => f());
  }, []);

  async function quit() {
    setBusy(true);
    await invoke("app_quit", { closeClient: connected }).catch(() => setBusy(false));
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("Are you sure you want to quit?")}
      confirmLabel={t("Quit")}
      busy={busy}
      onConfirm={() => void quit()}
      onCancel={() => useQuit.setState({ open: false })}
    >
      {connected ? t("Hexcore and the client both close.") : t("Hexcore closes.")}
    </ConfirmDialog>
  );
}
