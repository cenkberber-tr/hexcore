// First start: Hexcore asks once whether to run inside the client (Settings › Client keeps the
// choice open both ways). Shown in Hexcore's own window only, after the sign-in screen is up.
import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { ConfirmDialog } from "@/components/ui";
import { attachToClient, isAttached, readClientIntegration } from "@/lib/clientIntegration";
import { t } from "@/i18n";

export function ClientAttachPrompt() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    const timer = window.setTimeout(() => {
      void readClientIntegration()
        .then((s) => setOpen(!s.asked && !isAttached(s)))
        .catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  function later() {
    setOpen(false);
    void invoke("client_integration_dismiss").catch(() => undefined);
  }

  async function attach() {
    setBusy(true);
    const ok = await attachToClient();
    setBusy(false);
    if (ok) setOpen(false);
  }

  return (
    <ConfirmDialog
      open={open}
      wide
      title={t("Hexcore inside the client")}
      confirmLabel={t("Attach")}
      cancelLabel={t("Not now")}
      busy={busy}
      onConfirm={() => void attach()}
      onCancel={later}
    >
      <p>
        {t("Hexcore can open inside the client, in the client's own window, instead of a window of its own. This window then only shows to sign in while the client is closed.")}
      </p>
      <p className="mt-3 text-[12px] text-grey-faint">
        {t("Windows asks for administrator approval once. You can change it any time in Settings › Client.")}{" "}
        {t("Pengu Loader changes the client in a way Riot does not approve: use it at your own risk.")}
      </p>
    </ConfirmDialog>
  );
}
