// Settings › Automation's timer: when the time is up it starts the queue of the lobby that is open, or sets
// up a lobby (mode, lanes) and starts its queue. A row of the automation list, kept as narrow as
// what it holds. Its countdown is on every page (shell/QueueTimerCard.tsx).
import { useMemo } from "react";
import { Timer } from "lucide-react";
import { Collapse } from "@/components/motion";
import { Checkbox, Select } from "@/components/ui";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/play/queueInfo";
import { useClock } from "@/hooks/useClock";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useQueueNames } from "@/lib/gameData";
import { pickLane } from "@/lib/lanePicks";
import { penaltyClock } from "@/lib/lobbyRules";
import { isPlayingPhase, timerQueues, type TimerPlan, type TimerQueue } from "@/lib/queueTimer";
import type { Lobby } from "@/lib/types";
import { useAutomation } from "@/stores/automation";
import { useQueueTimer } from "@/stores/queueTimer";
import { localeTag, t } from "@/i18n";
import { Line } from "../panel/ui";
import { NumberField } from "./NumberField";

const PRESETS = [5, 10, 15, 30, 60];
const MAX_MINUTES = 720;
/** Among the modes: the lobby that is open already. */
const OPEN_LOBBY = "open";
const LANES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"];

function Lane({ value, label, disabled, onPick }: { value: string; label: string; disabled: boolean; onPick: (p: string) => void }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-[6px]">
      <PositionIcon position={value} size={20} />
      <Select size="sm" className="min-w-0 flex-1" aria-label={label} placeholder={label} disabled={disabled} value={value} onChange={onPick} options={LANES.map((p) => ({ value: p, label: t(POSITION_LABEL[p]!) }))} />
    </div>
  );
}

export function AutomationTimer() {
  const s = useQueueTimer();
  const { run } = s;
  const { phase } = useGameflow();
  const autoAccept = useAutomation((a) => a.autoAccept);
  const { data: lobby } = useLcuQuery<Lobby>(phase === "Lobby" ? "/lol-lobby/v2/lobby" : null, { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const { data: queues } = useLcuQuery<TimerQueue[]>("/lol-game-queues/v1/queues", { keep: true });
  const names = useQueueNames();
  const now = useClock(true);
  const list = useMemo(() => timerQueues(queues ?? []), [queues]);
  const nameOf = (q: TimerQueue) => names?.get(q.id)?.description || q.description || q.name;
  const queue = s.openLobby ? undefined : (list.find((q) => q.id === s.queueId) ?? list[0]);
  const lanes = !!queue?.showPositionSelector;
  const [first, second] = s.lanes;

  const plan: TimerPlan | null = s.openLobby ? { kind: "queue" } : queue ? { kind: "lobby", queueId: queue.id, label: nameOf(queue), lanes: lanes ? s.lanes : null, start: s.startQueue } : null;
  const blocked = isPlayingPhase(phase)
    ? t("Not during champion select or a game.")
    : phase === "Matchmaking" || phase === "ReadyCheck"
      ? t("You are already in the queue.")
      : s.openLobby
        ? !lobby
          ? t("Open a lobby first.")
          : lobby.gameConfig.isCustom
            ? t("A custom game has no queue.")
            : !lobby.localMember.allowedStartActivity
              ? t("Only the party owner can start the queue.")
              : null
        : lanes && first !== "FILL" && second === "UNSELECTED"
          ? t("Choose your positions.")
          : null;
  const at = run ? run.endsAt : now + s.minutes * 60_000;
  const clock = new Date(at).toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" });
  const queues_ = run ? run.plan.kind === "queue" || run.plan.start : s.openLobby || s.startQueue;
  const detail = run
    ? t("{time} left, at {clock}", { time: penaltyClock((run.endsAt - now) / 1000), clock })
    : (blocked ?? t("Starts at {clock}. Champion select or a game cancels it.", { clock }));
  return (
    <div>
      <Line icon={Timer} on={!!run} label={t("Start the queue later")} detail={<span className="tabular-nums">{detail}</span>} />
      <div className="flex max-w-[492px] flex-col pb-[14px] pl-[66px] pr-[16px]">
        <fieldset disabled={!!run} className={`flex min-w-0 flex-col transition-opacity duration-200 ${run ? "opacity-50" : ""}`}>
          <div className="flex items-center gap-[6px]">
            {PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={s.minutes === n}
                onClick={() => s.setup({ minutes: n })}
                className={`h-8 min-w-0 flex-1 border text-[12px] tabular-nums transition-colors duration-150 disabled:cursor-default ${
                  s.minutes === n ? "border-gold-3 bg-gold-6/40 text-gold-1" : "border-hex-line2 bg-hex-black/40 text-grey-1 enabled:hover:border-gold-4 enabled:hover:text-gold-1"
                }`}
              >
                {n}
              </button>
            ))}
            <div className="w-[92px] shrink-0 [&>label]:gap-0">
              <NumberField label="" ariaLabel={t("Minutes")} value={s.minutes} unit={t("min")} min={1} max={MAX_MINUTES} disabled={!!run} onChange={(n) => s.setup({ minutes: Math.round(n) })} />
            </div>
          </div>
          <Select
            size="sm"
            className="mt-[8px] w-full"
            aria-label={t("Game mode")}
            disabled={!!run}
            value={s.openLobby ? OPEN_LOBBY : queue ? String(queue.id) : ""}
            onChange={(v) => s.setup(v === OPEN_LOBBY ? { openLobby: true } : { openLobby: false, queueId: Number(v) })}
            options={[{ value: OPEN_LOBBY, label: t("The lobby I'm in") }, ...list.map((q) => ({ value: String(q.id), label: nameOf(q), group: q.gameSelectCategory === "kPvP" ? t("PvP") : t("Co-op vs. AI") }))]}
          />
          <Collapse open={lanes}>
            <div className="flex gap-[12px] pt-[8px]">
              <Lane value={first} disabled={!!run} label={t("First position")} onPick={(p) => s.setup({ lanes: pickLane("first", p, first, second) })} />
              {first !== "FILL" && <Lane value={second} disabled={!!run} label={t("Second position")} onPick={(p) => s.setup({ lanes: pickLane("second", p, first, second) })} />}
            </div>
          </Collapse>
        </fieldset>
        <Collapse open={!autoAccept && queues_ && !blocked}>
          <p className="pt-[8px] text-[12px] leading-[17px] text-grey-faint">{t("Auto-accept is off: accept the match yourself.")}</p>
        </Collapse>
        <div className="mt-[10px] flex items-center justify-between gap-[12px]">
          {/* The lobby that is open is only ever queued. */}
          <span className={`transition-[opacity,visibility] duration-200 ${s.openLobby ? "invisible opacity-0" : ""}`}>
            <Checkbox disabled={!!run} checked={!s.startQueue} onChange={(only) => s.setup({ startQueue: !only })} label={t("Only open the lobby, don't start the queue")} />
          </span>
          {run ? (
            <button type="button" className="lol-btn-ghost lol-btn-sm w-[118px] shrink-0" onClick={() => s.stop(run.id)}>
              {t("Cancel")}
            </button>
          ) : (
            <button type="button" className="lol-btn lol-btn-sm w-[118px] shrink-0" disabled={!!blocked || !plan} onClick={() => plan && s.begin(plan, s.minutes)}>
              {t("Start timer")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
