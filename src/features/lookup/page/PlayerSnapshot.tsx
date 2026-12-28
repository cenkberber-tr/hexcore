// Along the bottom of the player's panel: the last ten games, the main role and the champions played
// most, so a player reads at a glance before the panels below.
import { useMemo, type ReactNode } from "react";
import { ChampionIcon } from "@/components/league";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/play/queueInfo";
import { useChampions } from "@/hooks/useGameData";
import { isCustomMatch } from "@/lib/countedGames";
import { formatPercent } from "@/lib/statNames";
import type { MatchGame } from "@/lib/types";
import { t } from "@/i18n";

const counted = (games: MatchGame[]) => games.filter((g) => g.gameDuration >= 300 && !isCustomMatch(g) && g.participants[0]);

function Part({ label, extra, children }: { label: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="flex gap-2 text-[11px] leading-[15px] text-grey-muted">
        {label}
        {extra}
      </div>
      <div className="mt-[4px] flex h-[26px] items-center">{children}</div>
    </div>
  );
}

export function PlayerSnapshot({ recent, season }: { recent: MatchGame[]; season: MatchGame[] }) {
  const champs = useChampions();
  const last = useMemo(() => counted(recent).sort((a, b) => b.gameCreation - a.gameCreation).slice(0, 10), [recent]);
  const { role, share, top } = useMemo(() => {
    const roles = new Map<string, number>();
    const played = new Map<number, { games: number; wins: number }>();
    let placed = 0;
    for (const g of counted(season)) {
      const p = g.participants[0]!;
      const at = (p.stats.teamPosition || "").toUpperCase();
      if (POSITION_LABEL[at]) {
        roles.set(at, (roles.get(at) ?? 0) + 1);
        placed++;
      }
      const c = played.get(p.championId) ?? { games: 0, wins: 0 };
      played.set(p.championId, { games: c.games + 1, wins: c.wins + (p.stats.win ? 1 : 0) });
    }
    const main = [...roles].sort((a, b) => b[1] - a[1])[0];
    return { role: main?.[0], share: main ? Math.round((main[1] / placed) * 100) : 0, top: [...played].sort((a, b) => b[1].games - a[1].games).slice(0, 5) };
  }, [season]);
  const wins = last.filter((g) => g.participants[0]!.stats.win).length;
  // Until the games are in, every part keeps its place: the panel never grows later.
  const none = <span className="text-[12px] text-grey-faint">–</span>;
  return (
    <div className="relative flex justify-between gap-6 border-t border-hex-line/70 px-6 py-[10px] tabular-nums">
      <Part
        label={t("Last {n} games", { n: last.length || 10 })}
        extra={
          last.length > 0 && (
            <span>
              <span className="text-win">{t("{n}W", { n: wins })}</span> <span className="text-loss">{t("{n}L", { n: last.length - wins })}</span>
            </span>
          )
        }
      >
        <span className="flex w-[177px] gap-[3px]">
          {last.length === 0 && none}
          {last.map((g) => {
            const win = g.participants[0]!.stats.win;
            return <span key={g.gameId} title={`${champs?.get(g.participants[0]!.championId)?.name ?? ""} · ${win ? t("Victory") : t("Defeat")}`} className={`h-[16px] w-[15px] ${win ? "bg-win/80" : "bg-loss/80"}`} />;
          })}
        </span>
      </Part>
      <Part label={t("Main role")}>
        {role ? (
          <span className="flex items-center gap-[6px] text-[13px] text-gold-1">
            <PositionIcon light position={role} size={18} />
            {t(POSITION_LABEL[role]!)} <span className="text-grey-muted">{formatPercent(share)}</span>
          </span>
        ) : (
          none
        )}
      </Part>
      <Part label={t("Top champions")}>
        <span className="flex min-w-[150px] gap-[4px]">
          {top.length === 0 && none}
          {top.map(([id, c]) => (
            <span key={id} title={`${champs?.get(id)?.name ?? ""}: ${t("{n} games", { n: c.games })}, ${formatPercent(Math.round((c.wins / c.games) * 100))}`}>
              <ChampionIcon id={id} size={26} />
            </span>
          ))}
        </span>
      </Part>
    </div>
  );
}
