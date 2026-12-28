// The champion's card › Progression, on top: how you do with this champion this season, and against whom
// (your matches as Profile Analysis keeps them).
import { useMemo } from "react";
import { Spinner } from "@/components/ui";
import { useMySeason } from "@/hooks/useMySeason";
import { formatDecimal, formatNumber } from "@/lib/format";
import { extremes, laneGames, matchupsOf } from "@/lib/matchups";
import { kdaOf, numbersOf } from "@/lib/playerCompare";
import { formatPercent } from "@/lib/statNames";
import { t } from "@/i18n";
import { Rivals } from "./ChampionGuide";

const FORM = 10;

export function MyChampion({ championId, name }: { championId: number; name: string }) {
  const { identity, details, games, loading } = useMySeason();
  const mine = useMemo(() => games.filter((g) => g.participants[0]?.championId === championId && g.gameDuration >= 300).sort((a, b) => b.gameCreation - a.gameCreation), [games, championId]);
  const n = useMemo(() => numbersOf(mine), [mine]);
  const sides = useMemo(() => {
    if (!identity || !mine.length) return null;
    const { best, worst } = extremes(matchupsOf(laneGames(details, identity).games.filter((g) => g.mine === championId)), 3);
    const row = (list: typeof best) => list.map((m) => ({ championId: m.enemy, winRate: m.winRate / 100, games: m.games }));
    return best.length || worst.length ? { good: row(best), bad: row(worst) } : null;
  }, [identity, details, mine.length, championId]);
  if (!identity) return null;
  const s = n.summary;
  const kda = kdaOf(s);
  const tiles: [string, string, string?][] = [
    [t("Games"), formatNumber(s.totalGames)],
    [t("Win rate"), formatPercent(Math.round(s.winRate)), s.winRate >= 50 ? "text-win" : "text-loss"],
    [t("KDA"), kda === null ? "—" : formatDecimal(kda, 2)],
    [t("CS / min"), n.cs === null ? "—" : formatDecimal(n.cs, 1)],
    [t("Damage / min"), n.damage === null ? "—" : formatNumber(Math.round(n.damage))],
  ];
  return (
    <section>
      <div className="flex items-center justify-between">
        <h3 className="font-display text-[14px] font-bold uppercase tracking-[0.075em] text-gold-1">{t("You this season")}</h3>
        <span className={`transition-opacity duration-200 ${loading ? "" : "opacity-0"}`}>
          <Spinner size={13} />
        </span>
      </div>
      {s.totalGames === 0 ? (
        <p className="mt-3 border border-hex-line bg-hex-black/60 p-4 text-[13px] text-grey-faint">{loading ? t("Loading matches…") : t("You haven't played {name} this season.", { name })}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <div className="grid grid-cols-5 gap-2">
            {tiles.map(([label, value, tone]) => (
              <div key={label} className="min-w-0 border-l-2 border-gold-5 bg-hex-black/60 px-3 py-2">
                <div className="truncate text-[11px] text-grey-faint" title={label}>
                  {label}
                </div>
                <div className={`font-display text-[18px] font-bold leading-[24px] tabular-nums ${tone ?? "text-gold-1"}`}>{value}</div>
              </div>
            ))}
          </div>
          <div className="flex h-[40px] items-center gap-3 border border-hex-line bg-hex-black/60 px-4">
            <span className="text-[12px] text-grey-faint">{t("Last {n} games", { n: Math.min(FORM, mine.length) })}</span>
            <span className="flex flex-1 gap-[4px]">
              {mine.slice(0, FORM).map((g) => {
                const p = g.participants[0]!.stats;
                return <span key={g.gameId} title={`${p.win ? t("Victory") : t("Defeat")} · ${p.kills}/${p.deaths}/${p.assists}`} className={`h-[16px] max-w-[34px] flex-1 ${p.win ? "bg-win" : "bg-loss"}`} />;
              })}
            </span>
            <span className="text-[12px] tabular-nums text-grey-1">{t("{w}W {l}L", { w: s.wins, l: s.losses })}</span>
          </div>
          {sides && (
            <div className="grid grid-cols-2 gap-3">
              <Rivals title={t("Good against")} list={sides.good} good digits={0} />
              <Rivals title={t("Struggles against")} list={sides.bad} good={false} digits={0} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
