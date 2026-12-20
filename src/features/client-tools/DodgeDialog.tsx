// "Dodge" confirmation shared by the Champion Select and Lobby tabs. Where the
// client hides its quit button (e.g. ARAM) it says the client will be closed
// (signing out ends champion select) and reopened.
import { useState } from "react";
import { ConfirmDialog } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { dodgeChampSelect, dodgeMethod, type DodgeResult } from "@/lib/dodge";
import { errorMessage } from "@/lib/format";
import type { ChampSelectSession } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** Tells the user what happened after a dodge (also used by automation). */
export function notifyDodge(r: DodgeResult) {
  if (r.method !== "close") {
    notify.info(t("Left champion select"));
  } else if (r.reopenError) {
    notify.error(t("Left champion select, but the client couldn't be reopened"), errorMessage(r.reopenError));
  } else {
    notify.info(t("Left champion select"), t("The client was closed to leave and is reopening."));
  }
}

export function DodgeDialog({ open, onClose, isCustomGame }: { open: boolean; onClose: () => void; isCustomGame?: boolean }) {
  const { data: session } = useLcuQuery<ChampSelectSession>(open ? "/lol-champ-select/v1/session" : null, { retry: false });
  const [busy, setBusy] = useState(false);
  const method = dodgeMethod(session);
  // Custom games have no dodge penalty: leaving just goes back to their lobby.
  const custom = isCustomGame ?? !!session?.isCustomGame;

  async function dodge() {
    setBusy(true);
    try {
      notifyDodge(await dodgeChampSelect());
    } catch (e) {
      notify.error(t("Could not leave champion select"), errorMessage(e));
    } finally {
      setBusy(false);
      onClose();
    }
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("Leave champion select?")}
      confirmLabel={method === "hidden" ? t("Close the client and dodge") : t("Dodge")}
      danger
      wide={method === "hidden"}
      busy={busy}
      onCancel={onClose}
      onConfirm={() => void dodge()}
    >
      {method === "quit" ? (
        custom ? (
          t("You'll leave this custom game's champion select and go back to its lobby. Custom games have no dodge penalty.")
        ) : (
          t("You'll leave this champion select. Riot applies the usual dodge penalty (queue lockout, and LP loss in ranked).")
        )
      ) : (
        <p className="text-left">
          {t(
            "The client offers no way out of this mode's champion select (for example ARAM). The client's own leave call is tried first; if the server refuses it, the client is closed the way its close button does it, which signs you out and ends champion select, and then it's reopened. Riot applies the usual dodge penalty (queue lockout).",
          )}
        </p>
      )}
    </ConfirmDialog>
  );
}
