// The client's window over a search that waits because you left games: why, what is left, and leaving
// the queue. It goes by itself when the wait is over, and the search goes on. Texts are the client's.
// Better than the client's: it can be put away to go on using Hexcore; the queue's card keeps the time and
// brings it back. For a party member's wait the note over Find Match says it (PlayScreen.tsx).
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/ui";
import { useFreshWindow, useLowPriority, useLowPriorityWindow } from "@/hooks/useLowPriority";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { penaltyClock } from "@/lib/lobbyRules";
import { notify } from "@/stores/notifications";
import { useCountdown } from "./lobbyParts";
import { t } from "@/i18n";

export function LowPriorityDialog() {
  const wait = useLowPriority();
  const { hidden, sampleUntil } = useLowPriorityWindow();
  const [sampleLeft, setSampleLeft] = useState(0);
  useEffect(() => setSampleLeft(sampleUntil ? (sampleUntil - Date.now()) / 1000 : 0), [sampleUntil]);
  const sample = useCountdown(sampleLeft);
  useEffect(() => {
    if (!sampleUntil) return;
    const end = window.setTimeout(() => useLowPriorityWindow.setState({ sampleUntil: null }), sampleUntil - Date.now());
    return () => window.clearTimeout(end);
  }, [sampleUntil]);
  const own = !!wait?.mine;
  useFreshWindow(own || !!sampleUntil);
  const left = sampleUntil ? sample : own ? wait.left : 0;
  const open = !hidden && (own || !!sampleUntil);
  // What it said last stays while it closes.
  const last = useRef(left);
  if (open) last.current = left;
  const [busy, setBusy] = useState(false);
  const hide = () => useLowPriorityWindow.setState({ hidden: true });
  async function leave() {
    if (sampleUntil) return useLowPriorityWindow.setState({ sampleUntil: null });
    setBusy(true);
    try {
      await lcu.del("/lol-lobby/v2/lobby/matchmaking/search");
    } catch (e) {
      notify.error(t("Could not leave queue"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={hide} label={t("Low Priority Queue")} className="w-[520px]">
      <button type="button" onClick={hide} aria-label={t("Hide, the wait goes on")} title={t("Hide, the wait goes on")} className="absolute right-[10px] top-[10px] p-1 text-grey-1 transition-colors duration-150 hover:text-gold-1">
        <X size={16} />
      </button>
      <div className="px-[24px] pb-[18px] pt-[18px] text-center">
        <h2 className="font-display text-[18px] font-bold leading-[22px] tracking-[0.04em] text-gold-1">{t("Low Priority Queue")}</h2>
        <p className="mt-[12px] text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">
          {t("Abandoning a match or being AFK results in a negative experience for your teammates, and is a punishable offense in League of Legends. You've been placed in a lower priority queue. Leaving the queue, declining or failing to accept a match will reset the timer.")}
        </p>
        <div className="mt-[8px] font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-gold-soft">{t("Time remaining")}</div>
        <div className="font-display text-[12px] font-bold leading-[16px] tabular-nums tracking-[0.075em] text-gold-soft">{penaltyClock(last.current)}</div>
        <button type="button" className="lol-btn mt-[14px] min-w-[120px]" disabled={busy} onClick={() => void leave()}>
          {busy ? <Spinner size={14} /> : t("Leave Queue")}
        </button>
      </div>
    </Modal>
  );
}
