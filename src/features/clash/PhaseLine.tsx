// The bar along the bottom of Hub, Team and Bracket: the tournament's moments from left to right, the
// one that is on in the middle of its light with what is left of it, and what can be done now.
import type { ReactNode } from "react";
import type { TournamentState } from "@/lib/clash";
import { t, tk } from "@/i18n";
import type { ClashNow } from "./data";
import { Countdown } from "./parts";

const STEPS: { on: TournamentState[]; label: string; left: string }[] = [
  { on: ["UPCOMING", "IDLE"], label: tk("Team setup"), left: tk("Time left until lock in") },
  { on: ["LOCK_IN"], label: tk("Lock In Phase"), left: tk("Time left until scouting") },
  { on: ["SCOUTING"], label: tk("Scouting Phase"), left: tk("Time left until the match") },
  { on: ["IN_GAME"], label: tk("Match"), left: "" },
];

export function PhaseLine({ clash, children }: { clash: ClashNow; children?: ReactNode }) {
  const state = clash.info?.state ?? "UPCOMING";
  const paused = clash.tournament?.status === "PAUSED" || clash.tournament?.status === "PRERESUME";
  return (
    <div className="mt-[10px] flex h-[76px] shrink-0 items-center border-t border-gold-5/60">
      <ol className="flex min-w-0 flex-1">
        {STEPS.map((s) => {
          const on = s.on.includes(state);
          return (
            <li key={s.label} title={on && !paused && s.left ? t(s.left) : undefined} aria-current={on ? "step" : undefined} className={`relative flex h-[64px] flex-1 flex-col items-center justify-center text-center transition-colors duration-300 ${on ? "bg-gradient-to-t from-gold-2/15 to-transparent" : ""}`}>
              <span className={`h-[20px] font-display text-[16px] font-bold leading-[20px] ${on ? "text-gold-1" : "text-transparent"}`}>
                {on && (paused ? t("Paused") : (clash.info?.nextStateChangeTime ?? 0) > 0 && s.left ? <Countdown to={clash.info!.nextStateChangeTime} /> : t("Now"))}
              </span>
              <span className={`text-[12px] ${on ? "text-gold-2" : "text-grey-2"}`}>{t(s.label)}</span>
            </li>
          );
        })}
      </ol>
      {children && <div className="flex shrink-0 items-center gap-[10px] pl-[20px]">{children}</div>}
    </div>
  );
}
