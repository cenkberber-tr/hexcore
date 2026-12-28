// What can be opened for a player in Profile Analysis: the game they are in now
// (features/livegame), their last seven days beside the week before, and the comparison (ComparePage).
import { useMemo, useState, type ReactNode } from "react";
import { CalendarDays, Scale, X } from "lucide-react";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { LiveGameButton } from "@/features/livegame/LiveGameDialog";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { formatNumber } from "@/lib/format";
import { kdaOf, weekOf } from "@/lib/playerCompare";
import { isCustomMatch } from "@/lib/countedGames";
import type { MatchGame, RankedQueue } from "@/lib/types";
import { localeTag, t } from "@/i18n";

export interface ToolPlayer {
  puuid: string;
  gameName: string;
  tagLine: string;
  platformId: string;
  icon: number;
  level: number;
  solo?: Partial<RankedQueue> | null;
}

export const show = (v: number | null, digits: number, percent?: boolean) => {
  if (v === null) return "—";
  const n = v.toLocaleString(localeTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return percent ? t("{n}%", { n }) : n;
};

function ToolButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" className="lol-btn-ghost lol-btn-sm !gap-1.5 !px-2" onClick={onClick}>
      {icon} {label}
    </button>
  );
}

export function ProfileTools({ player, games, loading, onCompare }: { player: ToolPlayer; games: MatchGame[]; /** The season's matches are still coming. */ loading: boolean; onCompare: (p: ToolPlayer) => void }) {
  const [week, setWeek] = useState(false);
  const close = () => setWeek(false);
  return (
    <>
      <LiveGameButton player={player} />
      <ToolButton icon={<CalendarDays size={12} />} label={t("This week")} onClick={() => setWeek(true)} />
      <ToolButton icon={<Scale size={12} />} label={t("Compare")} onClick={() => onCompare(player)} />
      <Modal open={week} onClose={close} label={t("Weekly summary")} className="w-[620px]">
        <Weekly player={player} games={games} loading={loading} onClose={close} />
      </Modal>
    </>
  );
}

function Head({ title, children, onClose }: { title: string; children?: ReactNode; onClose: () => void }) {
  return (
    <header className="flex h-[54px] shrink-0 items-center gap-3 border-b border-hex-line px-5">
      <h2 className="min-w-0 flex-1 truncate font-display text-[16px] font-bold uppercase tracking-[0.05em] text-gold-1">{title}</h2>
      {children}
      <button type="button" onClick={onClose} aria-label={t("Close")} title={t("Close")} className="text-grey-2 transition-colors hover:text-gold-1">
        <X size={18} />
      </button>
    </header>
  );
}

/* ---- The week ---- */

function Change({ now, before, digits, low }: { now: number | null; before: number | null; digits: number; low?: boolean }) {
  if (now === null || before === null) return <span className="text-grey-2">—</span>;
  const d = Number((now - before).toFixed(digits));
  if (!d) return <span className="text-grey-faint">{t("the same")}</span>;
  return <span className={d > 0 !== !!low ? "text-win" : "text-loss"}>{`${d > 0 ? "+" : "−"}${show(Math.abs(d), digits)}`}</span>;
}

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="bg-hex-panel px-4 py-3">
      <div className="text-[11px] text-grey-faint">{label}</div>
      <div className="mt-0.5 font-display text-[20px] font-bold leading-[24px] text-gold-1">{value}</div>
      <div className="mt-0.5 text-[11px] tabular-nums">{children}</div>
    </div>
  );
}

function Weekly({ player, games, loading, onClose }: { player: ToolPlayer; games: MatchGame[]; loading: boolean; onClose: () => void }) {
  const champs = useChampions();
  const [now] = useState(() => Date.now());
  const week = useMemo(() => weekOf(games.filter((g) => !isCustomMatch(g)), now), [games, now]);
  const { summary: s } = week.now;
  const { summary: p } = week.before;
  const most = Math.max(1, ...week.days.map((d) => d.wins + d.losses));
  const wr = (x: typeof s) => (x.totalGames ? x.winRate : null);
  return (
    <>
      <Head title={t("Weekly summary")} onClose={onClose} />
      <div className="px-5 pb-5 pt-4">
        <div className="mb-4 flex items-center gap-3">
          <SummonerIcon id={player.icon || 29} size={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-bold text-gold-1">
              {player.gameName} <span className="font-normal text-grey-faint">#{player.tagLine}</span>
            </div>
            <div className="text-[12px] text-grey-muted">
              {`${new Date(week.days[0]!.start).toLocaleDateString(localeTag(), { day: "numeric", month: "long" })} – ${new Date(now).toLocaleDateString(localeTag(), { day: "numeric", month: "long" })}`}
            </div>
          </div>
          <span className={`flex items-center gap-1.5 text-[11px] text-grey-faint transition-opacity duration-200 ${loading ? "" : "opacity-0"}`}>
            <Spinner size={11} /> {t("Loading matches…")}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-px bg-hex-line">
          <Tile label={t("Games")} value={formatNumber(s.totalGames)}>
            <Change now={s.totalGames} before={p.totalGames} digits={0} />
          </Tile>
          <Tile label={t("Win rate")} value={show(wr(s), 0, true)}>
            <Change now={wr(s)} before={wr(p)} digits={0} />
          </Tile>
          <Tile label={t("KDA")} value={show(kdaOf(s), 2)}>
            <Change now={kdaOf(s)} before={kdaOf(p)} digits={2} />
          </Tile>
          <Tile label={t("Time in games")} value={t("{n} h", { n: show(week.hours[0], 1) })}>
            <Change now={week.hours[0]} before={week.hours[1]} digits={1} />
          </Tile>
        </div>
        <p className="mt-1.5 text-[11px] text-grey-faint">{t("The small numbers compare with the seven days before.")}</p>
        <div className="mt-4 flex h-[112px] items-end gap-2" role="img" aria-label={t("{w} wins and {l} losses in seven days", { w: s.wins, l: s.losses })}>
          {week.days.map((d) => {
            const n = d.wins + d.losses;
            return (
              <div key={d.start} title={n ? t("{w} wins, {l} losses", { w: d.wins, l: d.losses }) : t("No games")} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <span className="text-[11px] tabular-nums text-grey-muted">{n || ""}</span>
                <span className="flex w-full max-w-[44px] flex-col justify-end gap-[2px]" style={{ height: 64 }}>
                  {d.losses > 0 && <span className="w-full bg-loss/80 transition-[height] duration-300" style={{ height: `${(d.losses / most) * 100}%` }} />}
                  {d.wins > 0 && <span className="w-full bg-win/80 transition-[height] duration-300" style={{ height: `${(d.wins / most) * 100}%` }} />}
                  {!n && <span className="h-[2px] w-full bg-hex-line2" />}
                </span>
                <span className="text-[11px] leading-[14px] text-grey-faint">{new Date(d.start).toLocaleDateString(localeTag(), { weekday: "short" })}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-4 border-t border-hex-line pt-3">
          <div className="lol-eyebrow mb-2">{t("Most played this week")}</div>
          <div className="grid min-h-[40px] grid-cols-3 gap-3">
            {s.champions.slice(0, 3).map((c) => (
              <div key={c.championId} className="flex min-w-0 items-center gap-2.5">
                <ChampionIcon id={c.championId} size={38} />
                <div className="min-w-0 text-[12px] leading-[16px]">
                  <div className="truncate text-gold-1">{champs?.get(c.championId)?.name}</div>
                  <div className="truncate tabular-nums text-grey-faint">{t("{n} games · {wr}%", { n: c.games, wr: Math.round(c.winRate) })}</div>
                </div>
              </div>
            ))}
            {s.champions.length === 0 && <p className="col-span-3 self-center text-[12px] text-grey-faint">{loading ? t("Loading matches…") : t("No games in the last seven days.")}</p>}
          </div>
        </div>
      </div>
    </>
  );
}
