// Quitting closes Hexcore only, as Rose does: the client stays open, Hexcore plays its way off
// the client's own screens (ClientTransition.tsx), and connects again when it starts. The close button
// (inside the client, or the window's when it doesn't go to the tray) asks first; the tray's
// Quit doesn't. "Sign out" beside it leaves Hexcore open instead: the client closes, its account is
// signed out, and Hexcore's own window comes back with the sign-in screen (bridge.rs, the last frame).
import { useEffect, useState } from "react";
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ConfirmDialog } from "@/components/ui";
import { CLIENT_HOST } from "@/host/clientHost";
import { useGameflow } from "@/hooks/useGameflow";
import { explainAccountError } from "@/lib/accountErrors";
import { accounts } from "@/lib/accounts";
import { isTauri, lcu } from "@/lib/lcu";
import { useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const useQuit = create<{ open: boolean }>(() => ({ open: false }));

/** Opens the quit question. */
export function askQuit() {
  useQuit.setState({ open: true });
}

export function QuitDialog() {
  const open = useQuit((s) => s.open);
  const [busy, setBusy] = useState<"quit" | "signOut" | null>(null);
  const connected = useIsConnected();
  const { phase } = useGameflow();
  // Leaving now would cost a dodge or leave the team a player short.
  const playing = ["ChampSelect", "GameStart", "InProgress", "Reconnect"].includes(phase ?? "");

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
    setBusy("quit");
    // Inside the client the UI plays its way out now: the question closes first.
    if (CLIENT_HOST) useQuit.setState({ open: false });
    await invoke("app_quit").catch(() => setBusy(null));
  }

  async function signOut() {
    setBusy("signOut");
    try {
      await accounts.signOut();
      // In Hexcore's own window; inside the client this UI went with the client.
      useQuit.setState({ open: false });
    } catch (e) {
      notify.error(t("Could not sign out"), explainAccountError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("Close Hexcore?")}
      confirmLabel={t("Quit")}
      busy={busy !== null}
      extra={connected ? { label: t("Sign out"), onClick: () => void signOut(), disabled: playing, busy: busy === "signOut" } : undefined}
      onConfirm={() => void quit()}
      onCancel={() => useQuit.setState({ open: false })}
    >
      <p>{CLIENT_HOST ? t("Hexcore closes and the client's own screens come back. Hexcore connects again when you open it.") : t("Hexcore closes.")}</p>
      {connected && <p className="mt-[8px]">{playing ? t("You can't sign out during champion select or a game.") : t("Sign out closes the client too and opens Hexcore's sign-in screen.")}</p>}
    </ConfirmDialog>
  );
}
