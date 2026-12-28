// Settings › App and data, "Client": restart the client's interface or close the client. Neither
// works during champion select or a game.
import { useState } from "react";
import { Power, RefreshCcw } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { CLIENT_HOST } from "@/host/clientHost";
import { useGameflow } from "@/hooks/useGameflow";
import { errorMessage } from "@/lib/format";
import { isPlaying } from "@/lib/gamePhase";
import { lcu } from "@/lib/lcu";
import { useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { Item, Row, Rows } from "./parts";

export function ClientControlPanel() {
  const connected = useIsConnected();
  const { phase } = useGameflow();
  const [ask, setAsk] = useState<"restart" | "quit" | null>(null);
  const [busy, setBusy] = useState(false);
  const playing = isPlaying(phase);
  const off = !connected || playing;
  const why = playing ? t("Not during champion select or a game.") : undefined;

  async function run() {
    if (!ask) return;
    setBusy(true);
    try {
      // Champion select can have begun while the question was open.
      const now = await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => phase);
      if (isPlaying(now)) {
        notify.info(t("Not during champion select or a game."));
      } else if (ask === "restart") {
        await lcu.post("/riotclient/kill-and-restart-ux");
        notify.info(t("The client's interface is restarting"), t("Hexcore reconnects automatically."));
      } else {
        await lcu.post("/process-control/v1/process/quit");
        notify.info(t("Client closing"));
      }
    } catch (e) {
      notify.error(t("Action failed"), errorMessage(e));
    } finally {
      setBusy(false);
      setAsk(null);
    }
  }

  return (
    <>
      <Rows title={t("Client")}>
        <Item id="restartClient">
          <Row title={t("Restart the client's interface")} detail={why ?? t("Fixes most visual glitches. You stay signed in.")}>
            <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={off} onClick={() => setAsk("restart")}>
              <RefreshCcw size={12} /> {t("Restart")}
            </button>
          </Row>
        </Item>
        <Item id="closeClient">
          <Row title={t("Close the client")} detail={why ?? t("You leave the lobby you are in.")}>
            <button type="button" className="lol-btn-danger lol-btn-sm" disabled={off} onClick={() => setAsk("quit")}>
              <Power size={12} /> {t("Close")}
            </button>
          </Row>
        </Item>
      </Rows>
      <ConfirmDialog
        open={ask !== null && !off}
        title={ask === "quit" ? t("Close the client?") : t("Restart the client's interface?")}
        confirmLabel={ask === "quit" ? t("Close client") : t("Restart")}
        danger={ask === "quit"}
        busy={busy}
        onConfirm={() => void run()}
        onCancel={() => setAsk(null)}
      >
        {ask === "quit" ? t("The client will exit. Any lobby you are in will be left.") : t("The client window will close and reopen. You stay logged in.")}
        {ask === "restart" && CLIENT_HOST && <p className="mt-2">{t("Hexcore closes with it and opens again by itself.")}</p>}
      </ConfirmDialog>
    </>
  );
}
