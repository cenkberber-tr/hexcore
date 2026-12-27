// The client's window for a penalty that keeps the party from queueing: who has it, why, and the time left,
// counted down. It opens by itself once for each penalty (the client's _notifiedSearchErrorIds), for everyone in the party.
// The note over Find Match says the same afterwards.
import { useEffect, useState } from "react";
import { Modal } from "@/components/Modal";
import { penaltyClock, penaltyText, type SearchError } from "@/lib/lobbyRules";
import { newPenalty } from "@/lib/penaltyNotice";
import { t } from "@/i18n";

export function PenaltyDialog({ penalty, left, nameOf, me }: { penalty: SearchError | null; /** Seconds left of it now. */ left: number; nameOf: (id: number) => string | undefined; me: number }) {
  // What it says stays while it closes, also when the penalty ran out meanwhile.
  const [shown, setShown] = useState<SearchError | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!newPenalty(penalty)) return;
    setShown(penalty);
    setOpen(true);
  }, [penalty]);
  const timed = !!shown && shown.penaltyTimeRemaining > 0;
  // Over: they can queue again, so there is nothing to tell any more.
  useEffect(() => {
    if (open && !penalty) setOpen(false);
  }, [open, penalty]);
  const title = shown?.errorType === "LEAVER_BUSTER_QUEUE_LOCKOUT" ? t("Queue lockout") : t("Couldn't join the queue");
  return (
    <Modal open={open} onClose={() => setOpen(false)} label={title} className="w-[520px]">
      {shown && (
        <div className="px-[36px] pb-[20px] pt-[22px] text-center">
          <h2 className="font-display text-[18px] font-bold leading-[24px] tracking-[0.03em] text-gold-1">{title}</h2>
          <p className="mt-[10px] text-[13px] leading-[18px] text-[#a09b8c]">{penaltyText(shown, nameOf, me)}</p>
          {timed && (
            <div className="mt-[8px]">
              <div className="font-display text-[13px] font-bold leading-[18px] tracking-[0.03em] text-gold-soft">{t("Time until you can queue")}</div>
              <div className="font-display text-[20px] font-bold leading-[26px] tabular-nums text-gold-1">{penaltyClock(left)}</div>
            </div>
          )}
          <button type="button" className="lol-btn mt-[16px] min-w-[120px]" onClick={() => setOpen(false)}>
            {t("OK")}
          </button>
        </div>
      )}
    </Modal>
  );
}
