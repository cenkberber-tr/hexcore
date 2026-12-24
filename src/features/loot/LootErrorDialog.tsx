// A craft, disenchant or claim that failed or never answered, explained in the client's words.
// Hexcore's own: the reload it asks for is a button here.
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import { t } from "@/i18n";
import type { LootError } from "./api";
import { clientText } from "./names";

export function LootErrorDialog({ error, onClose, onReload }: { error: LootError | null; onClose: () => void; onReload: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  // Kept while the dialog fades out.
  const [last, setLast] = useState(error);
  if (error && error !== last) setLast(error);
  const shown = error ?? last;
  return (
    <Modal open={error !== null} onClose={onClose} label={t("Crafting failed")} className="w-[460px]">
      {shown && (
        <>
          <div className="px-6 pb-5 pt-6 text-center">
            <h3 className="lol-title text-[18px]">{clientText(`loot_error_${shown.type}_title`) || t("Crafting failed")}</h3>
            <div className="lol-divider mx-auto my-4 w-40" />
            <p className="text-[13px] leading-relaxed text-grey-muted">{clientText(`loot_error_${shown.type}_description`) || t("Reload your loot to see whether the materials were used.")}</p>
            {shown.cause !== undefined && <p className="mt-3 break-words text-[11px] text-grey-2">{errorMessage(shown.cause)}</p>}
          </div>
          <div className="flex justify-center gap-3 border-t border-gold-5 bg-hex-bg px-6 py-4">
            <button className="lol-btn-ghost" onClick={onClose}>
              {t("Close")}
            </button>
            <button
              className="lol-btn"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void onReload().finally(() => {
                  setBusy(false);
                  onClose();
                });
              }}
            >
              {busy ? <Spinner size={14} /> : t("Reload loot")}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
