// First start: Hexcore attaches itself to the client, once (the installer normally has already,
// or noted that it was unticked there). Windows asks for approval; declined, Hexcore stays in its
// own window and doesn't ask again. Settings › Client and data has both ways.
import { useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { attachToClient, isAttached, readClientIntegration } from "@/lib/clientIntegration";
import { useOpening } from "@/shell/splash/opening";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** After the opening, time to read why Windows is about to ask, in ms. */
const READ_MS = 2500;

export function useFirstAttach() {
  const ready = useOpening((s) => s.over);
  useEffect(() => {
    if (!ready || !isTauri()) return;
    let timer = 0;
    let over = false;
    void readClientIntegration()
      .then((s) => {
        if (over || s.asked) return;
        // Already in (an earlier Hexcore did it): only noted.
        if (isAttached(s)) return void invoke("client_integration_dismiss").catch(() => undefined);
        notify.info(
          t("Hexcore is attaching to the client"),
          `${t("Windows asks for administrator approval once. You can change it any time in Settings › Client and data.")} ${t("Pengu Loader shows Hexcore in the client and lets it change the client's own screens, in a way Riot does not approve: use it at your own risk.")}`,
        );
        timer = window.setTimeout(() => void attachToClient(), READ_MS);
      })
      .catch(() => undefined);
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [ready]);
}
