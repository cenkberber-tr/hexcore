import { useEffect, useState } from "react";
import { Modal } from "@/components/Modal";
import { ShieldAlert, Wrench } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { Spinner } from "./ui";
import { isTauri, lcu, type LcuEvent } from "@/lib/lcu";
import { useConnection } from "@/stores/connection";
import { useRefreshShops } from "@/lib/refreshShops";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";
import { errorMessage } from "@/lib/format";

interface LoginSession {
  state?: string;
}

const ERRORS: Record<string, string> = {
  VANGUARD_NOT_INSTALLED: tk("Riot Vanguard isn't installed. Reinstall it from the Riot Client."),
  VANGUARD_NOT_RUNNING: tk("Riot Vanguard couldn't be started. Restart your PC and open the client again."),
  GAME_RUNNING: tk("A match is running. Try again after it ends."),
  RIOT_STILL_RUNNING: tk("The Riot Client didn't close. Close it yourself and try again."),
  RIOT_CLIENT_NOT_FOUND: tk("The Riot Client isn't installed where Windows says it is."),
};

function explain(e: unknown): string {
  const msg = errorMessage(e);
  const code = Object.keys(ERRORS).find((c) => msg.includes(c));
  return code ? t(ERRORS[code]!) : msg;
}

/**
 * League's "An unexpected error occurred while signing in" happens when the
 * client starts before Riot Vanguard. When the client reports a failed sign-in,
 * offer to start Vanguard, close League and the Riot Client, and open League again.
 */
export function VanguardPrompt() {
  const connected = useConnection((s) => s.status.state === "connected");
  const epoch = useConnection((s) => s.epoch);
  const addListener = useConnection((s) => s.addListener);
  const [failed, setFailed] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  // "Refresh all" handles a failed sign-in itself (skips the account); don't interrupt it.
  const refreshing = useRefreshShops((s) => s.running);

  // A new client connection starts fresh.
  useEffect(() => {
    setFailed(false);
    setDismissed(false);
  }, [epoch]);

  useEffect(() => {
    if (!isTauri() || !connected) return;
    let alive = true;
    void lcu
      .get<LoginSession>("/lol-login/v1/session")
      .then((s) => alive && setFailed(s?.state === "ERROR"))
      .catch(() => undefined);
    const off = addListener((e: LcuEvent) => {
      if (e.uri !== "/lol-login/v1/session") return;
      setFailed((e.data as LoginSession | null)?.state === "ERROR");
    });
    return () => {
      alive = false;
      off();
    };
  }, [connected, epoch, addListener]);

  const open = failed && !dismissed && !refreshing;

  useEffect(() => {
    if (!open || busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setDismissed(true);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, busy]);

  const repair = async () => {
    setBusy(true);
    try {
      await invoke("vanguard_repair");
      notify.success(t("Vanguard is running. The client is starting again."));
      setDismissed(true);
    } catch (e) {
      notify.error(t("Couldn't fix the sign-in error"), explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!(open)} onClose={() => setDismissed(true)} label={t("The client couldn't sign in")} dismissible={!busy} className="w-[500px] max-w-[calc(100vw-32px)]">
            <div className="px-7 pb-5 pt-7 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center border border-gold-4 bg-gold-6/40">
                <ShieldAlert size={22} className="text-gold-1" />
              </div>
              <h3 id="vanguard-prompt-title" className="lol-title text-[20px]">
                {t("The client couldn't sign in")}
              </h3>
              <p className="mt-2 text-[13px] text-grey-1">
                {t("This usually happens when the client starts before Riot Vanguard. Hexcore can start Vanguard, close the client and the Riot Client, and open the client again.")}
              </p>
              <p className="mt-3 text-[11px] text-grey-faint">
                {t("If Vanguard's service doesn't start on its own, Windows asks for administrator permission.")}
              </p>
            </div>
            <div className="flex justify-center gap-3 border-t border-gold-5 bg-hex-bg px-6 py-4">
              <button className="lol-btn-ghost min-w-[120px]" onClick={() => setDismissed(true)} disabled={busy}>
                {t("Close")}
              </button>
              <button className="lol-btn min-w-[200px]" onClick={() => void repair()} disabled={busy} autoFocus>
                {busy ? <Spinner size={14} /> : <Wrench size={14} />} {t("Fix and restart the client")}
              </button>
            </div>
      </Modal>
  );
}
