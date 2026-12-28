// A bracket team's players: name, position, tier, and what each plays most (this season and by
// mastery), from the client's own scouting answers. A name opens Profile Analysis.
import { playerMenu } from "@/components/PlayerMenu";
import { Modal } from "@/components/Modal";
import { RoundChampionIcon } from "@/components/league";
import { Spinner } from "@/components/ui";
import { PositionIcon } from "@/features/client-tools/play/queueInfo";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import type { BracketTeam, Roster } from "@/lib/clash";
import { joined } from "@/lib/clash";
import { formatNumber } from "@/lib/format";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";
import { asPlayer, PlayerIcon, TeamLogo, Tier, usePlayers } from "./parts";

interface Scouted {
  playerId: number;
  totalMasteryScore: number;
  topMasteries: { championId: number; championLevel: number; championPoints: number }[] | null;
  topSeasonChampions: { championId: number; gameCount: number; winRate: number; kda: string }[] | null;
}

export function ScoutDialog({ team, onClose, sample }: { team: BracketTeam | null; onClose: () => void; sample: boolean }) {
  const { data: roster, error } = useLcuQuery<Roster>(team && !sample ? `/lol-clash/v1/roster/${team.rosterId}` : null, { retry: false });
  const members = team && roster ? joined(roster) : [];
  const who = usePlayers(members.map((m) => m.summonerId));
  const puuids = members.map((m) => who(m.summonerId).puuid);
  // Asked once, when every player is known.
  const { data: champs } = useLcuQuery<Scouted[]>(puuids.length > 0 && puuids.every(Boolean) ? `/lol-clash/v1/scouting/champions?puuids=${encodeURIComponent(JSON.stringify(puuids))}` : null, { retry: false });
  const open = (name: string, tag: string, puuid: string) => {
    onClose();
    useNav.getState().go("player-lookup", { lookupRiotId: `${name}#${tag}`, lookupPuuid: puuid });
  };
  return (
    <Modal open={team !== null} onClose={onClose} label={team?.name ?? t("Team")} className="w-[760px]">
      <div className="px-[26px] pb-[20px] pt-[20px]">
        <div className="flex items-center gap-[14px]">
          <TeamLogo id={team?.logo ?? 0} color={team?.logoColor ?? 1} size={64} />
          <div className="min-w-0">
            <div className="font-display text-[22px] font-bold text-gold-2">{team?.shortName}</div>
            <div className="truncate font-display text-[15px] font-bold text-gold-1">{team?.name}</div>
          </div>
        </div>
        <div className="mt-[14px] h-[352px]">
          {sample || error ? <p className="pt-[120px] text-center text-[13px] text-grey-1">{sample ? t("A sample team has no players.") : t("The client doesn't give this team's players right now.")}</p>
            : !roster ? <div className="flex h-full items-center justify-center"><Spinner size={28} /></div>
            : (<>
              <div className="flex h-[22px] items-center text-[11px] text-grey-2">
                <span className="flex-1 pl-[276px]">{t("Most played this season, with win rate")}</span>
                <span className="w-[110px] text-right">{t("Highest mastery")}</span>
              </div>
              {members.map((m) => {
              const p = who(m.summonerId);
              const c = champs?.find((x) => x.playerId === m.summonerId);
              return (
                <div key={m.summonerId} onContextMenu={playerMenu({ ...asPlayer(p), onLeave: onClose })} className="flex h-[64px] items-center border-b border-white/10">
                  <PlayerIcon icon={p.icon} size={36} />
                  <button type="button" disabled={!p.puuid} onClick={() => open(p.name, p.tag, p.puuid)} title={t("Open in Profile Analysis")} className="ml-[10px] w-[150px] truncate text-left text-[14px] text-gold-1 transition-colors duration-150 hover:text-gold-2">{p.name}</button>
                  <span className="flex w-[70px] items-center gap-[8px]"><PositionIcon position={m.position} size={20} /><Tier tier={m.tier} /></span>
                  <span className="flex flex-1 gap-[12px] pl-[10px]">
                    {(c?.topSeasonChampions ?? []).slice(0, 3).map((s) => (
                      <span key={s.championId} className="flex items-center gap-[6px]" title={t("{n} games this season, KDA {k}", { n: s.gameCount, k: s.kda })}><RoundChampionIcon id={s.championId} size={32} /><span className="text-[12px] tabular-nums text-grey-1">{t("{n}%", { n: s.winRate })}</span></span>
                    ))}
                  </span>
                  <span className="flex gap-[6px]">{(c?.topMasteries ?? []).slice(0, 3).map((s) => <span key={s.championId} title={t("Mastery {level} · {points} points", { level: s.championLevel, points: formatNumber(s.championPoints) })}><RoundChampionIcon id={s.championId} size={28} ring={1} /></span>)}</span>
                </div>
              );
            })}
            </>)}
        </div>
      </div>
    </Modal>
  );
}
