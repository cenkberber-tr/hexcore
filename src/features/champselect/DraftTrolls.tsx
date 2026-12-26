// The pranks of champion select (lib/trolls.ts), in the Draft Assistant under Automation.
// They go on with its window closed; the card at the bottom stops them. The bench dance has a
// button of its own at the end of the bench, too.
import { useEffect, useMemo, useRef } from "react";
import { Laugh, Square } from "lucide-react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { onlyFriends, TROLLS } from "@/lib/trolls";
import type { ChampSelectSession, Friend } from "@/lib/types";
import { setDraftPort, useTrolls } from "@/stores/trolls";
import { t } from "@/i18n";
import { phaseTimeLeft, type ChampSelectCalls } from "./model";

/** Lets the pranks see this draft and act in it while it is on screen. */
export function useDraftPort(session: ChampSelectSession, calls: ChampSelectCalls, sample: boolean) {
  const now = useRef({ session, calls, timer: session.timer, arrived: Date.now() });
  if (now.current.timer !== session.timer) now.current.arrived = Date.now();
  Object.assign(now.current, { session, calls, timer: session.timer });
  useEffect(() => {
    setDraftPort({
      now: () => {
        const { session: s, timer, arrived } = now.current;
        return { session: s, left: timer?.isInfinite ? Infinity : phaseTimeLeft(timer, Date.now(), arrived) };
      },
      swap: (id) => now.current.calls.swapBench(id),
      hover: (id, championId) => {
        const action = (now.current.session.actions ?? []).flat().find((a) => a.id === id);
        return action ? now.current.calls.hover(action, championId) : Promise.reject(new Error("no action"));
      },
      sample,
    });
    return () => {
      setDraftPort(null);
      const { run, stop } = useTrolls.getState();
      if (run && !run.who) stop();
    };
  }, [sample]);
}

/** Starts and stops the bench dance in one click, beside the reroll die; greyed, with the reason, when it can't go now. */
export function BenchDanceButton({ session, sample }: { session: ChampSelectSession; sample: boolean }) {
  const run = useTrolls((s) => s.run);
  const { data: friends } = useLcuQuery<Friend[]>(sample ? null : "/lol-chat/v1/friends", { retry: false, keep: true, refetchOn: ["/lol-chat/v1/friends"] });
  const known = useMemo(() => new Set((Array.isArray(friends) ? friends : []).map((f) => f.puuid)), [friends]);
  const on = run?.kind === "bench";
  const mine = session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.championId ?? 0;
  const why = on
    ? null
    : !sample && !onlyFriends(session, known)
      ? t("There is someone in your team who isn't your friend.")
      : !mine
        ? t("Choose your champion first.")
        : !session.benchChampions?.length
          ? t("The bench is empty.")
          : session.timer?.phase === "BAN_PICK"
            ? t("Not yet: your team is still picking.")
          : session.timer?.phase === "GAME_STARTING"
            ? t("Cards can't be taken right now.")
            : null;
  const label = on ? t("Stop") : t(TROLLS.bench.label);
  return (
    // The tip sits on the frame: a disabled button hears no pointer.
    <span className="ml-[8px] block" title={on ? label : `${label}: ${why ?? t(TROLLS.bench.detail)}`}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={on}
        disabled={!!why || (!!run && !on)}
        onClick={() => (on ? useTrolls.getState().stop() : void useTrolls.getState().start("bench"))}
        className={`flex h-[36px] w-[36px] items-center justify-center rounded-full border bg-[#1e2328] transition-colors hover:text-gold-1 disabled:opacity-40 disabled:grayscale ${on ? "border-gold-2 text-gold-1" : "border-gold-4 text-gold-soft"}`}
      >
        {on ? <Square size={12} fill="currentColor" /> : <Laugh size={17} />}
      </button>
    </span>
  );
}

export function DraftTrolls({ session }: { session: ChampSelectSession }) {
  const run = useTrolls((s) => s.run);
  const start = useTrolls((s) => s.start);
  const kind = session.benchEnabled ? "bench" : "undecided";
  const mine = run?.kind === kind;
  return (
    <div className="mt-3 border-t border-hex-line px-4 pt-3">
      <div className="flex items-center gap-4">
        <Laugh size={18} className="shrink-0 text-gold-3" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] text-gold-1">{t(TROLLS[kind].label)}</span>
          <span className="block text-[12px] text-grey-faint">
            {t(TROLLS[kind].detail)} {kind === "bench" && t("Only when your whole team are friends.")}
          </span>
        </span>
        <button type="button" className="lol-btn-ghost lol-btn-sm w-[84px] shrink-0 !px-0" disabled={!!run && !mine} onClick={() => (mine ? useTrolls.getState().stop() : void start(kind))}>
          {mine ? t("Stop") : t("Start")}
        </button>
      </div>
    </div>
  );
}
