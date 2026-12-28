// Clash › Winners ("Clash Champions"): the teams that won their bracket in a past tournament of your
// region, by tier, fastest first as in the client; found by their name or tag. A team opens its players.
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { InlineError, Select, Spinner, Tabs } from "@/components/ui";
import { minutes, ROMAN_TIER, type Winner } from "@/lib/clash";
import { fold } from "@/lib/searchText";
import { useNav } from "@/stores/navigation";
import { localeTag, t } from "@/i18n";
import { CLASH_ART, useCupWinners, usePastCups } from "./data";
import { asPlayer, cupName, Empty, PlayerIcon, TeamLogo, usePlayers } from "./parts";

export function WinnersTab() {
  const { data: past, error } = usePastCups();
  const [picked, setPicked] = useState<string | null>(null);
  const [tier, setTier] = useState<"1" | "2" | "3" | "4">("1");
  const [text, setText] = useState("");
  const [team, setTeam] = useState<Winner | null>(null);
  const id = picked ?? (past?.[0] ? String(past[0].id) : null);
  const { data, loading, error: failed } = useCupWinners(id);
  const winners = data && String(data.tournamentId) === id ? data.winners : undefined;
  const needle = fold(text.trim());
  const shown = useMemo(() => (winners ?? []).filter((w) => (needle ? fold(`${w.shortName} ${w.name}`).includes(needle) : w.tier === Number(tier))).sort((a, b) => a.averageWinDuration - b.averageWinDuration), [winners, tier, needle]);
  if (error) return <InlineError message={error} />;
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-[16px]">
        <h2 className="flex-1 font-display text-[26px] font-bold uppercase leading-[32px] tracking-[0.05em] text-gold-1">{t("Clash Champions")}</h2>
        <Select aria-label={t("Past Tournaments")} className="w-[320px]" value={id ?? ""} placeholder={t("Past Tournaments")} onChange={setPicked} options={(past ?? []).map((p) => ({ value: String(p.id), label: `${cupName(p.nameLocKey, p.nameLocKeySecondary)} · ${new Date(p.startTimeMs).toLocaleDateString(localeTag(), { month: "short", year: "numeric" })}` }))} />
      </div>
      <div className="mt-[14px] flex shrink-0 items-center">
        <Tabs className={`flex-1 transition-opacity duration-200 ${needle ? "opacity-40" : ""}`} value={tier} onChange={(v) => (setTier(v), setText(""))} tabs={(["1", "2", "3", "4"] as const).map((n) => ({ id: n, label: t("Tier {n}", { n: ROMAN_TIER[Number(n)]! }) }))} />
        <label className="relative w-[230px]">
          <Search size={14} className="absolute left-[10px] top-1/2 -translate-y-1/2 text-grey-2" />
          <input className="lol-input pl-[32px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Search Teams")} maxLength={30} spellCheck={false} />
        </label>
      </div>
      <FadeSwitch id={`${id}-${needle ? "search" : tier}`} className="min-h-0 flex-1">
        <div className="h-full overflow-y-auto pt-[14px] [scrollbar-gutter:stable]">
          {failed ? <InlineError message={failed} /> : !winners && (loading || !past) ? <div className="flex h-full items-center justify-center"><Spinner size={32} /></div> : !shown.length ? (
            <Empty art={`${CLASH_ART}/winners/no-results.png`} title={t("No teams found")} />
          ) : (
            <div className="grid grid-cols-3 gap-[8px]">
              {shown.map((w) => (
                <button key={w.rosterId} type="button" onClick={() => setTeam(w)} className="flex h-[86px] min-w-0 items-center gap-[12px] border border-gold-5/50 bg-hex-black/50 px-[12px] text-left transition-colors duration-150 hover:border-gold-3 hover:bg-gold-1/[0.04]">
                  <TeamLogo id={w.logo} color={w.logoColor} size={62} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] text-gold-1"><b className="text-gold-2">{w.shortName}</b> {w.name}</span>
                    <span className="mt-[3px] block text-[12px] text-grey-1">{t("Average win: {time}", { time: minutes(w.averageWinDuration) })}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </FadeSwitch>
      <WinnerDialog team={team} onClose={() => setTeam(null)} />
    </div>
  );
}

function WinnerDialog({ team, onClose }: { team: Winner | null; onClose: () => void }) {
  const who = usePlayers(team?.playerIds ?? []);
  return (
    <Modal open={team !== null} onClose={onClose} label={team?.name ?? t("Team")} className="w-[400px]">
      <div className="px-[26px] pb-[20px] pt-[22px]">
        <div className="flex flex-col items-center text-center">
          <TeamLogo id={team?.logo ?? 0} color={team?.logoColor ?? 1} size={96} />
          <div className="mt-[8px] font-display text-[22px] font-bold text-gold-2">{team?.shortName}</div>
          <div className="font-display text-[15px] font-bold text-gold-1">{team?.name}</div>
        </div>
        <div className="mt-[14px]">
          {(team?.playerIds ?? []).map((id) => {
            const p = who(id);
            return (
              <button key={id} type="button" disabled={!p.puuid} onContextMenu={playerMenu({ ...asPlayer(p), onLeave: onClose })} title={t("Open in Profile Analysis")} onClick={() => { onClose(); useNav.getState().go("player-lookup", { lookupRiotId: `${p.name}#${p.tag}`, lookupPuuid: p.puuid }); }} className="flex h-[44px] w-full items-center gap-[10px] border-t border-white/10 px-[6px] text-left transition-colors duration-150 hover:bg-gold-1/[0.05]">
                <PlayerIcon icon={p.icon} size={28} />
                <span className="truncate text-[13px] text-gold-1">{p.name}<span className="text-grey-2">{p.tag && ` #${p.tag}`}</span></span>
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
