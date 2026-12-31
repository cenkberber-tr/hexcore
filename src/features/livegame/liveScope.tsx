// Which games the live game panel counts: this mode or all, the last 30 days or the season.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { Spinner } from "@/components/ui";
import type { LiveGame } from "@/lib/liveGame";
import { hasHistories, heldHistory, loadHistoryPatiently, scopeStart, type LiveHistory, type LiveScope } from "@/lib/liveHistory";
import { persist } from "@/stores/persist";
import { t, tk } from "@/i18n";

interface ScopeStore extends LiveScope {
  set: (change: Partial<LiveScope>) => void;
  /** Players whose games are still coming, for the mark beside the choice. */
  waiting: number;
}
export const useLiveScope = create<ScopeStore>()(
  persist((set) => ({ mode: "all", period: "month", waiting: 0, set: (change) => set(change) }), {
    name: "hexcore.liveScope",
    version: 1,
    partialize: (s) => ({ mode: s.mode, period: s.period }) as ScopeStore,
  }),
);

/**
 * Everyone's games back to the start of the chosen period, by puuid; they grow as pages come. The rest of
 * the season follows once everyone's period is in, for the number of games on the cards.
 */
export function useHistories(game: LiveGame): ReadonlyMap<string, LiveHistory> {
  const period = useLiveScope((s) => s.period);
  const [all, setAll] = useState<ReadonlyMap<string, LiveHistory>>(new Map());
  // Who hides their name has no id here (lib/liveGame) and is never asked for.
  const ids = game.players.flatMap((p) => (p.puuid && p.gameName && !p.bot ? [p.puuid] : [])).sort().join(" ");
  useEffect(() => {
    const list = ids ? ids.split(" ") : [];
    const from = scopeStart(period, Date.now());
    let alive = true;
    const add = (id: string, h: LiveHistory) => alive && setAll((m) => new Map(m).set(id, h));
    let left = list.length;
    useLiveScope.setState({ waiting: left });
    const first = list.map((id) => {
      const known = heldHistory(id);
      if (known) add(id, known);
      return loadHistoryPatiently(id, from, (h) => add(id, h), () => alive)
        .catch(() => undefined)
        .finally(() => alive && useLiveScope.setState({ waiting: --left }));
    });
    void Promise.all(first).then(() => {
      const season = scopeStart("season", Date.now());
      if (alive && season < from) for (const id of list) void loadHistoryPatiently(id, season, (h) => add(id, h), () => alive).catch(() => undefined);
    });
    return () => {
      alive = false;
      useLiveScope.setState({ waiting: 0 });
    };
  }, [ids, period]);
  return all;
}

const MODES = [{ id: "all", label: tk("All modes") }, { id: "this", label: tk("This mode") }] as const;
const PERIODS = [{ id: "month", label: tk("Last 30 days") }, { id: "season", label: tk("This season") }] as const;

function Choice<T extends string>({ label, options, value, disabled, onChange }: { label: string; options: readonly { id: T; label: string }[]; value: T; disabled: boolean; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex h-[30px] border border-hex-line bg-hex-black/70">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          disabled={disabled}
          onClick={() => onChange(o.id)}
          className={`h-full whitespace-nowrap px-[12px] text-[12px] transition-colors duration-150 disabled:opacity-50 ${o.id === value ? "bg-grey-4 font-bold text-gold-1" : "text-grey-1 enabled:hover:bg-grey-4/50 enabled:hover:text-gold-1"}`}
        >
          {t(o.label)}
        </button>
      ))}
    </div>
  );
}

export function LiveScopeBar({ game }: { game: LiveGame }) {
  const { mode, period, waiting, set } = useLiveScope();
  const able = hasHistories(game.players);
  return (
    <div className="flex shrink-0 items-center gap-[8px]" title={able ? undefined : t("Only this mode's numbers of the season are known here.")}>
      <span className="flex w-[14px] justify-center">{waiting > 0 && <Spinner size={12} />}</span>
      <Choice label={t("Which modes count")} options={MODES} value={able ? mode : "this"} disabled={!able} onChange={(v) => set({ mode: v })} />
      <Choice label={t("Which games count")} options={PERIODS} value={able ? period : "season"} disabled={!able} onChange={(v) => set({ period: v })} />
    </div>
  );
}
