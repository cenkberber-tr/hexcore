// Hexcore Panel › Automation › Timers: start the queue after a while, or set up a lobby (mode, lanes) and
// start its queue. One runs at a time; its countdown is on every page (shell/QueueTimerCard.tsx).
import { useMemo, type ReactNode } from "react";
import { Timer } from "lucide-react";
import { Collapse } from "@/components/motion";
import { Checkbox, Panel, Select } from "@/components/ui";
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
import { NumberField } from "./NumberField";
import { POSITION_LABEL, PositionIcon } from "./PlayScreen";

const PRESETS = [5, 10, 15, 30, 60];
const MAX_MINUTES = 720;

function Minutes({ value, disabled, onChange }: { value: number; disabled: boolean; onChange: (n: number) => void }) {
  return (
    <div className="flex items-end gap-1.5">
      {PRESETS.map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          aria-pressed={value === n}
          onClick={() => onChange(n)}
          className={`h-8 min-w-[34px] border px-2 text-[12px] tabular-nums transition-colors duration-150 disabled:cursor-default ${
            value === n ? "border-gold-3 bg-gold-6/40 text-gold-1" : "border-hex-line bg-hex-black/50 text-grey-1 enabled:hover:border-gold-4 enabled:hover:text-gold-1"
          }`}
        >
          {n}
        </button>
      ))}
      <div className="ml-1 w-[112px]">
        <NumberField label="" ariaLabel={t("Minutes")} value={value} unit={t("min")} min={1} max={MAX_MINUTES} disabled={disabled} onChange={(n) => onChange(Math.round(n))} />
      </div>
    </div>
  );
}

/** One timer: what it does, its options, and the button that starts or cancels it. */
function TimerForm({
  kind,
  title,
  detail,
  minutes,
  onMinutes,
  plan,
  blocked,
  children,
}: {
  kind: TimerPlan["kind"];
  title: string;
  detail: string;
  minutes: number;
  onMinutes: (n: number) => void;
  plan: TimerPlan | null;
  /** Why it can't be started now. */
  blocked: string | null;
  children?: ReactNode;
}) {
  const run = useQueueTimer((s) => s.run);
  const { begin, stop } = useQueueTimer.getState();
  const mine = run?.plan.kind === kind;
  const now = useClock(true);
  const at = mine ? run.endsAt : now + minutes * 60_000;
  const clock = new Date(at).toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" });
  const why = run ? (mine ? null : t("The other timer is running.")) : blocked;
  return (
    <div className="flex min-w-0 flex-col gap-3 px-4 py-3">
      <div>
        <div className="text-[13px] text-gold-1">{title}</div>
        <div className="mt-0.5 text-[11px] leading-[15px] text-grey-muted">{detail}</div>
      </div>
      <fieldset disabled={!!run} className={`flex flex-col gap-3 transition-opacity duration-200 ${run ? "opacity-50" : ""}`}>
        <Minutes value={minutes} disabled={!!run} onChange={onMinutes} />
        {children}
      </fieldset>
      <div className="mt-auto flex h-8 items-center gap-3">
        {mine ? (
          <button type="button" className="lol-btn-ghost lol-btn-sm w-[132px] shrink-0" onClick={() => stop(run.id)}>
            {t("Cancel")}
          </button>
        ) : (
          <button type="button" className="lol-btn lol-btn-sm w-[132px] shrink-0" disabled={!!why || !plan} onClick={() => plan && begin(plan, minutes)}>
            {t("Start timer")}
          </button>
        )}
        <span className={`min-w-0 text-[12px] leading-[15px] tabular-nums ${why ? "text-grey-faint" : "text-grey-1"}`}>
          {why ?? (mine ? t("{time} left, at {clock}", { time: penaltyClock((run.endsAt - now) / 1000), clock }) : t("Runs at {clock}", { clock }))}
        </span>
      </div>
    </div>
  );
}

const LANES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"];

function Lane({ value, label, onPick }: { value: string; label: string; onPick: (p: string) => void }) {
  const disabled = useQueueTimer((s) => !!s.run);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-hex-line bg-hex-black/60">
        <PositionIcon position={value} size={18} />
      </span>
      <Select
        size="sm"
        className="min-w-0 flex-1"
        aria-label={label}
        placeholder={label}
        disabled={disabled}
        value={value}
        onChange={onPick}
        options={LANES.map((p) => ({ value: p, label: t(POSITION_LABEL[p]!) }))}
      />
    </div>
  );
}

export function QueueTimers() {
  const s = useQueueTimer();
  const { phase } = useGameflow();
  const autoAccept = useAutomation((a) => a.autoAccept);
  const { data: lobby } = useLcuQuery<Lobby>(phase === "Lobby" ? "/lol-lobby/v2/lobby" : null, { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const { data: queues } = useLcuQuery<TimerQueue[]>("/lol-game-queues/v1/queues", { keep: true });
  const names = useQueueNames();
  const list = useMemo(() => timerQueues(queues ?? []), [queues]);
  const queue = list.find((q) => q.id === s.queueId) ?? list[0];
  const nameOf = (q: TimerQueue) => names?.get(q.id)?.description || q.description || q.name;

  const playing = isPlayingPhase(phase) ? t("Not during champion select or a game.") : phase === "Matchmaking" || phase === "ReadyCheck" ? t("You are already in the queue.") : null;
  const noQueue =
    playing ?? (!lobby ? t("Open a lobby first.") : lobby.gameConfig.isCustom ? t("A custom game has no queue.") : !lobby.localMember.allowedStartActivity ? t("Only the party owner can start the queue.") : null);

  const [first, second] = s.lanes;
  const lanesOk = !queue?.showPositionSelector || first === "FILL" || second !== "UNSELECTED";
  const startsQueue = s.run ? s.run.plan.kind === "queue" || s.run.plan.start : true;
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Timer size={14} className="text-gold-3" />
          {t("Timers")}
        </span>
      }
      bodyClassName=""
    >
      <div className="grid grid-cols-2 divide-x divide-hex-line">
        <TimerForm
          kind="queue"
          title={t("Start the queue")}
          detail={t("Starts the queue of the lobby you are in when the time is up.")}
          minutes={s.queueMinutes}
          onMinutes={(queueMinutes) => s.setup({ queueMinutes })}
          plan={{ kind: "queue" }}
          blocked={noQueue}
        />
        <TimerForm
          kind="lobby"
          title={t("Set up a lobby")}
          detail={t("Opens a lobby in the mode you choose when the time is up, sets your lanes and starts the queue if you want.")}
          minutes={s.lobbyMinutes}
          onMinutes={(lobbyMinutes) => s.setup({ lobbyMinutes })}
          plan={queue ? { kind: "lobby", queueId: queue.id, label: nameOf(queue), lanes: queue.showPositionSelector ? s.lanes : null, start: s.startQueue } : null}
          blocked={playing ?? (lanesOk ? null : t("Choose your positions."))}
        >
          <div>
            <Select
              size="sm"
              aria-label={t("Game mode")}
              disabled={!!s.run}
              value={queue ? String(queue.id) : ""}
              onChange={(v) => s.setup({ queueId: Number(v) })}
              options={list.map((q) => ({ value: String(q.id), label: nameOf(q), group: q.gameSelectCategory === "kPvP" ? t("PvP") : t("Co-op vs. AI") }))}
            />
            <Collapse open={!!queue?.showPositionSelector}>
              <div className="flex gap-3 pt-3">
                <Lane value={first} label={t("First position")} onPick={(p) => s.setup({ lanes: pickLane("first", p, first, second) })} />
                {first !== "FILL" ? <Lane value={second} label={t("Second position")} onPick={(p) => s.setup({ lanes: pickLane("second", p, first, second) })} /> : <div className="flex-1" />}
              </div>
            </Collapse>
          </div>
          <Checkbox checked={s.startQueue} onChange={(startQueue) => s.setup({ startQueue })} label={t("Also start the queue")} />
        </TimerForm>
      </div>
      <p className="border-t border-hex-line px-4 py-2.5 text-[11px] leading-[15px] text-grey-muted">
        {t("A timer is cancelled if champion select or a game starts, or the client or Hexcore closes.")}
        {!autoAccept && startsQueue && <> {t("Auto-accept is off: you accept the match yourself.")}</>}
      </p>
    </Panel>
  );
}
