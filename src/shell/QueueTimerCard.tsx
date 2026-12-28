// The running automation timer on top of the social column, so it is seen and can be cancelled on
// every page. A click opens Automation, where it was set.
import { Timer, X } from "lucide-react";
import { Collapse } from "@/components/motion";
import { useClock } from "@/hooks/useClock";
import { penaltyClock } from "@/lib/lobbyRules";
import type { TimerRun } from "@/lib/queueTimer";
import { openSettings } from "@/stores/settingsDialog";
import { useQueueTimer } from "@/stores/queueTimer";
import { t } from "@/i18n";

function Card({ run }: { run: TimerRun }) {
  const now = useClock(true);
  const left = (run.endsAt - now) / 1000;
  const { plan } = run;
  const what = plan.kind === "queue" ? t("Queue starts in") : t("Lobby opens in");
  return (
    <div className="relative border-b border-grey-4 bg-[#0a1a24]">
      <button type="button" onClick={() => openSettings("automation")} className="flex h-[58px] w-full items-center gap-[10px] pl-[12px] pr-[36px] text-left transition-colors duration-150 hover:bg-grey-4/70">
        <Timer size={20} className="shrink-0 text-gold-2" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] leading-[15px] text-grey-1">{what}</span>
          <span className="flex items-baseline gap-[8px]">
            <span className="font-display text-[20px] font-bold leading-[24px] tabular-nums text-gold-1">{left > 0 ? penaltyClock(left) : t("Now")}</span>
            {plan.kind === "lobby" && <span className="min-w-0 truncate text-[12px] text-teal-2">{plan.label}</span>}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => useQueueTimer.getState().stop(run.id)}
        title={t("Cancel timer")}
        aria-label={t("Cancel timer")}
        className="absolute right-[6px] top-[18px] flex h-[22px] w-[22px] items-center justify-center text-grey-1 transition-colors duration-150 hover:text-gold-1"
      >
        <X size={16} strokeWidth={2.4} />
      </button>
    </div>
  );
}

export function QueueTimerCard() {
  const run = useQueueTimer((s) => s.run);
  return <Collapse open={!!run}>{run && <Card run={run} />}</Collapse>;
}
