// Clash › Hub: the tournament, its days, your points, tickets and tier at the left (280px), the
// schedule or your past runs beside it.
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { RoundChampionIcon } from "@/components/league";
import { Collapse, FadeSwitch } from "@/components/motion";
import { Spinner, Tabs } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { cupOf, dayOf, daysOf, joined, minutes, ROMAN_TIER, startTimes, type PastRun, type Tournament, type Winner } from "@/lib/clash";
import { tournamentName } from "@/lib/clashArt";
import { formatNumber } from "@/lib/format";
import { useNav } from "@/stores/navigation";
import { localeTag, t } from "@/i18n";
import { ClashMatch, openClashMatch, useClashMatch } from "./ClashMatch";
import { CLASH_ART, useClashAction, useClashHistory, useClashSample, useCupWinners, usePastCups, type ClashNow } from "./data";
import { cupName, Empty, PlayerIcon, TeamLogo, Tier, usePlayers } from "./parts";
import { PhaseLine } from "./PhaseLine";
import { PhoneNotice } from "./PhoneNotice";

const HUB_LOOP = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/animations/videos/hub/active_tournament_loop.webm";
const date = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "numeric", month: "long", weekday: "long" });
const dateYear = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" });
const dayTime = (ms: number) => new Date(ms).toLocaleString(localeTag(), { weekday: "short", hour: "2-digit", minute: "2-digit" });
const time = (ms: number) => new Date(ms).toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" });

export function TournamentInfo({ clash }: { clash: ClashNow }) {
  const x = clash.tournament;
  const { data: rewards } = useLcuQuery<{ seasonVp: number }>(clash.sample ? null : "/lol-clash/v1/rewards", { retry: false, keep: true });
  const vp = clash.sample ? 450 : Math.max(0, rewards?.seasonVp ?? 0);
  const tickets = clash.player?.tickets ?? {};
  return (
    <aside className="flex w-[280px] shrink-0 flex-col items-center border-r border-gold-5/60 pr-[24px] text-center">
      {x ? (
        <>
          <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{tournamentName(x.nameLocKey)}</h2>
          <p className="mt-[4px] text-[13px] text-grey-1">{dayOf(x.nameLocKeySecondary) > 0 && `${t("Day {n}", { n: dayOf(x.nameLocKeySecondary) })} · `}{date(x.phases[0]?.lockinStartTime ?? x.startTimeMs)}</p>
        </>
      ) : (
        <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">Clash</h2>
      )}
      <div className="relative mt-[22px] flex h-[150px] w-[190px] items-center justify-center">
        <img src={`${CLASH_ART}/hub_framing.png`} alt="" className="absolute inset-0 h-full w-full object-contain" />
        <img src={`${CLASH_ART}/clash_logo_large-01.svg`} alt="" className="relative h-[84px]" />
      </div>
      <div className="mt-[10px] font-display text-[30px] font-bold leading-[32px] text-gold-1">{formatNumber(vp)}</div>
      <div className="mt-[2px] text-[12px] text-grey-1">{t("Season Victory Points")}</div>
      <div className="mt-[20px] flex items-center gap-[18px]">
        {(["BASIC", "PREMIUM"] as const).map((k) => (
          <button key={k} type="button" title={k === "BASIC" ? t("Clash tickets") : t("Premium Clash tickets")} onClick={() => { const nav = useNav.getState(); nav.go("store"); nav.setView("storeTab", "ACCESSORIES", false); }} className="flex items-center gap-[6px] text-[14px] font-bold text-gold-1 transition-[filter] duration-150 hover:brightness-125">
            <img src={`${CLASH_ART}/tickets/ticket-mini-${k.toLowerCase()}-default.png`} alt="" className="own-art h-[28px]" />
            {tickets[k] ?? 0}
          </button>
        ))}
      </div>
      {(clash.player?.tier ?? 0) > 0 && (
        <div className="mt-[18px] flex items-center gap-[8px] text-[13px] text-grey-1">
          {t("Your tier")} <Tier tier={clash.player!.tier} tip={t("Comes from your ranked rating and past tournaments. You only meet teams of your team's tier.")} />
        </div>
      )}
    </aside>
  );
}

export function HubTab({ clash }: { clash: ClashNow }) {
  const [tab, setTab] = useState<"schedule" | "history">("schedule");
  const history = useClashHistory();
  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <TournamentInfo clash={clash} />
        <section className="flex min-w-0 flex-1 flex-col pl-[28px]">
          <PhoneNotice clash={clash} />
          <Tabs tabs={[{ id: "schedule", label: t("Schedule##clash") }, { id: "history", label: `${t("History")}${history.runs.length ? ` (${history.runs.length})` : ""}` }]} value={tab} onChange={setTab} />
          <FadeSwitch id={tab} className="min-h-0 flex-1">
            <div className="h-full overflow-y-auto pr-[8px] pt-[16px] [scrollbar-gutter:stable]">{tab === "schedule" ? <Schedule clash={clash} last={history.runs[0]} onHistory={() => setTab("history")} /> : <History {...history} />}</div>
          </FadeSwitch>
        </section>
      </div>
      {clash.tournament && <PhaseLine clash={clash} />}
      <ClashMatch />
    </div>
  );
}

const Heading = ({ children }: { children: string }) => <h3 className="mb-[8px] font-display text-[13px] font-bold uppercase tracking-[0.075em] text-gold-2">{children}</h3>;

function Schedule({ clash, last, onHistory }: { clash: ClashNow; last?: PastRun; onHistory: () => void }) {
  const { busy, run } = useClashAction();
  const x = clash.tournament;
  if (!x) return <Between last={last} onHistory={onHistory} />;
  const later = clash.tournaments.filter((o) => o.id !== x.id && o.endTimeMs > Date.now() && o.status !== "CANCELLED").sort((a, b) => a.startTimeMs - b.startTimeMs);
  const team = () => useNav.getState().setView("clashTab", "team");
  const create = async () => {
    const done = await run("create", t("Could not create the team"), `/tournament/${x.id}/create-roster`, { name: "", shortName: "", iconId: 0 });
    if (done.ok) team();
  };
  return (
    <>
      <Heading>{t("Current Tournament")}</Heading>
      {clash.roster ? (
        <button type="button" onClick={team} className="relative flex h-[96px] w-full items-center overflow-hidden border border-gold-4 bg-hex-black/60 px-[20px] text-left transition-colors duration-150 hover:border-gold-2">
          <Loop />
          <TeamLogo id={clash.roster.iconId} color={clash.roster.iconColorId} size={66} className="relative" />
          <span className="relative ml-[14px] min-w-0 flex-1">
            <span className="block truncate font-display text-[18px] font-bold text-gold-1">{clash.roster.name || t("Team Name")}</span>
            <span className="mt-[4px] flex items-center gap-[6px] text-[13px] text-gold-2">{clash.roster.shortName || t("TAG##clash")} <Tier tier={clash.roster.tier} /></span>
          </span>
          <Members clash={clash} />
        </button>
      ) : (
        <button type="button" disabled={!x.allowRosterCreation || !!busy || clash.player?.isClashBanned} onClick={() => void create()} className="relative flex h-[96px] w-full items-center overflow-hidden border border-gold-4 bg-hex-black/60 px-[20px] text-left transition-[border-color,opacity] duration-150 hover:border-gold-2 disabled:opacity-50">
          <Loop />
          <span className="relative flex w-[210px] shrink-0 items-center gap-[12px] font-display text-[16px] font-bold uppercase text-gold-1">
            {busy ? <Spinner size={28} /> : <img src={`${CLASH_ART}/buttons/button-add.png`} alt="" className="h-[40px]" />}
            {t("Create Team")}
          </span>
          <span className="relative min-w-0 border-l border-gold-5 pl-[20px]">
            <span className="block truncate font-display text-[18px] font-bold text-gold-1">{cupName(x.nameLocKey, x.nameLocKeySecondary)}</span>
            <span className="mt-[4px] block text-[12px] text-grey-1">
              {clash.player?.isClashBanned ? t("You are banned from Clash.") : !x.allowRosterCreation ? t("Teams can't be set up yet.") : date(x.phases[0]?.lockinStartTime ?? x.startTimeMs)}
            </span>
          </span>
        </button>
      )}
      <Times x={x} mine={clash.roster?.tier || clash.player?.tier || 0} />
      {later.length > 0 && (
        <div className="mt-[22px]">
          <Heading>{t("Upcoming Tournaments")}</Heading>
          {later.map((o) => <Later key={o.id} x={o} mine={clash.player?.tier ?? 0} />)}
        </div>
      )}
    </>
  );
}

/** No tournament planned: the last one of your region, its winners, and how your own last one went. */
function Between({ last, onHistory }: { last?: PastRun; onHistory: () => void }) {
  const { data: past, error, loading } = usePastCups();
  const cup = past?.[0];
  const { data } = useCupWinners(cup ? String(cup.id) : null);
  const winners = useMemo(() => [...(data?.winners ?? [])].sort((a, b) => a.tier - b.tier || a.averageWinDuration - b.averageWinDuration), [data]);
  // The fastest team of each tier.
  const best = [1, 2, 3, 4].map((tier) => winners.find((w) => w.tier === tier)).filter((w): w is Winner => !!w);
  if (loading && !past) return <div className="flex h-full items-center justify-center"><Spinner size={28} /></div>;
  const none = t("No tournament is planned right now. New ones show here as soon as Riot announces them.");
  if (error || !cup) return <Empty art={`${CLASH_ART}/hub/voice-poro.png`} title={none} />;
  return (
    <>
      <p className="mb-[18px] text-[13px] leading-[18px] text-grey-1">{none}</p>
      <Heading>{t("Last Tournament")}</Heading>
      <div className="flex h-[70px] items-center gap-[14px] border border-gold-5/60 bg-hex-black/60 px-[18px]">
        <img src={`${CLASH_ART}/trophy.png`} alt="" className="h-[40px] w-[46px] object-contain" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-[17px] font-bold text-gold-1">{cupName(cup.nameLocKey, cup.nameLocKeySecondary)}</span>
          <span className="block text-[12px] text-grey-1">{dateYear(cup.startTimeMs)}</span>
        </span>
        <button type="button" className="lol-btn-ghost" onClick={() => useNav.getState().setView("clashTab", "winners")}>{t("All winners")}</button>
      </div>
      {best.length > 0 && (
        <div className="mt-[8px] grid grid-cols-4 gap-[8px]">
          {best.map((w) => (
            <button key={w.rosterId} type="button" onClick={() => useNav.getState().setView("clashTab", "winners")} className="flex min-w-0 flex-col items-center border border-gold-5/60 bg-hex-black/50 px-[8px] py-[10px] text-center transition-colors duration-150 hover:border-gold-3">
              <span className="font-display text-[11px] font-bold uppercase text-grey-1">{t("Tier {n}", { n: ROMAN_TIER[w.tier as 1 | 2 | 3 | 4] })}</span>
              <TeamLogo id={w.logo} color={w.logoColor} size={54} className="my-[6px]" />
              <span className="w-full truncate text-[13px] text-gold-1"><b className="text-gold-2">{w.shortName}</b> {w.name}</span>
            </button>
          ))}
        </div>
      )}
      {last && (
        <div className="mt-[22px]">
          <Heading>{t("Your last tournament")}</Heading>
          <button type="button" onClick={onHistory} className="flex h-[64px] w-full items-center gap-[12px] border border-gold-5/60 bg-hex-black/50 px-[14px] text-left transition-colors duration-150 hover:border-gold-3">
            <TeamLogo id={last.rosterIconId} color={last.rosterIconColorId} size={46} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-[14px] font-bold text-gold-1">{last.rosterName}</span>
              <span className="block truncate text-[12px] text-grey-1">{cupName(last.tournamentNameLocKey, last.tournamentNameLocKeySecondary)} · {dateYear(last.endTimeMs)}</span>
            </span>
            {daysOf(last).map((d) => <span key={d.day} className={`text-[15px] font-bold tabular-nums ${d.losses ? "text-grey-1" : "text-gold-1"}`}>{d.wins} - {d.losses}</span>)}
          </button>
        </div>
      )}
    </>
  );
}

const Loop = () => (
  <ClientBackground>
    <video src={HUB_LOOP} autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover opacity-70" />
  </ClientBackground>
);

function Members({ clash }: { clash: ClashNow }) {
  const list = joined(clash.roster!);
  const who = usePlayers(list.map((m) => m.summonerId));
  return <span className="relative flex gap-[6px]">{list.map((m) => <PlayerIcon key={m.summonerId} icon={who(m.summonerId).icon} size={34} />)}</span>;
}

/** When each tier locks in; yours stands out. */
function Times({ x, mine }: { x: Tournament; mine: number }) {
  const rows = [4, 3, 2, 1].map((tier) => ({ tier, days: startTimes(x, tier) })).filter((r) => r.days.length > 0);
  if (!rows.length) return null;
  return (
    <div className="mt-[14px]">
    <p className="mb-[6px] text-[12px] text-grey-1">{t("Lock in opens at")}</p>
    <div className="grid grid-cols-4 gap-[8px]">
      {rows.map(({ tier, days }) => (
        <div key={tier} className={`border px-[10px] py-[8px] text-center transition-colors duration-200 ${tier === mine ? "border-gold-2 bg-gold-2/10" : "border-gold-5/60 bg-hex-black/50"}`}>
          <div className={`font-display text-[12px] font-bold uppercase ${tier === mine ? "text-gold-1" : "text-grey-1"}`}>{t("Tier {n}", { n: ROMAN_TIER[tier]! })}</div>
          {days.map((d) => (
            <div key={d.phase.id} className="mt-[2px] text-[14px] font-bold tabular-nums text-gold-1" title={t("Lock in opens at this time, on your computer's clock.")}>{days.length > 1 ? dayTime(d.lockin) : time(d.lockin)}</div>
          ))}
        </div>
      ))}
    </div>
    </div>
  );
}

function Later({ x, mine }: { x: Tournament; mine: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-gold-5/40">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex h-[58px] w-full items-center gap-[12px] text-left transition-colors duration-150 hover:bg-gold-1/[0.04]">
        <img src={`${CLASH_ART}/trophy.png`} alt="" className="h-[34px] w-[40px] object-contain" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-[14px] font-bold text-gold-1">{cupName(x.nameLocKey, x.nameLocKeySecondary)}</span>
          <span className="block text-[12px] text-grey-1">{date(x.phases[0]?.lockinStartTime ?? x.startTimeMs)}</span>
        </span>
        <ChevronDown size={16} className={`mr-[8px] text-gold-soft transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      <Collapse open={open}><div className="pb-[14px]"><Times x={x} mine={mine} /></div></Collapse>
    </div>
  );
}

function History({ runs, loading }: { runs: PastRun[]; loading: boolean }) {
  const me = useClashSample((s) => s.sample?.me);
  const { data: self } = useLcuQuery<{ summonerId: number }>("/lol-summoner/v1/current-summoner", { retry: false, keep: true });
  const totals = useMemo(() => runs.flatMap(daysOf).reduce((a, d) => ({ wins: a.wins + d.wins, losses: a.losses + d.losses }), { wins: 0, losses: 0 }), [runs]);
  if (loading) return <div className="flex h-full items-center justify-center"><Spinner size={28} /></div>;
  if (!runs.length) return <Empty art={`${CLASH_ART}/winners/no-results.png`} title={t("You haven't played in a Clash tournament yet.")} />;
  return (
    <>
      <p className="mb-[8px] text-[12px] text-grey-1">{t("{n} tournaments · {w} wins, {l} losses · {c} cups", { n: runs.length, w: totals.wins, l: totals.losses, c: runs.filter((r) => cupOf(r) > 0).length })}</p>
      {runs.map((r) => <Run key={r.rosterId} run={r} me={me ?? self?.summonerId ?? 0} />)}
    </>
  );
}

function Run({ run, me }: { run: PastRun; me: number }) {
  const [open, setOpen] = useState(false);
  const opening = useClashMatch()?.gameId;
  return (
    <div className="border-b border-gold-5/40">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex h-[78px] w-full items-center text-left transition-colors duration-150 hover:bg-gold-1/[0.04]">
        <TeamLogo id={run.rosterIconId} color={run.rosterIconColorId} size={54} />
        <span className="ml-[12px] w-[230px] min-w-0">
          <span className="block truncate font-display text-[15px] font-bold text-gold-1">{run.rosterName}</span>
          <span className="flex items-center gap-[6px] text-[12px] text-gold-2">{run.rosterShortName} <Tier tier={run.tier} /></span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] text-gold-1">{cupName(run.tournamentNameLocKey, run.tournamentNameLocKeySecondary)}</span>
          <span className="block text-[12px] text-grey-1">{dateYear(run.endTimeMs)}</span>
        </span>
        {daysOf(run).map((d) => <span key={d.day} className={`ml-[16px] text-[15px] font-bold tabular-nums ${d.losses ? "text-grey-1" : "text-gold-1"}`}>{d.wins} - {d.losses}</span>)}
        <img src={`${CLASH_ART}/hub/trophies/trophy_${cupOf(run)}.png`} alt="" className="own-art ml-[18px] h-[54px] w-[54px] object-contain" />
      </button>
      <Collapse open={open}>
        <div className="flex flex-col gap-[4px] pb-[12px] pl-[66px]">
          {run.periodStats.flatMap((p) => p.matchStats.map((m, i) => (
            <button key={`${p.period}-${i}`} type="button" disabled={!(m.gameId > 0)} title={m.gameId > 0 ? t("Match details") : undefined} onClick={() => openClashMatch({ gameId: m.gameId, championId: m.playerChampionIds[me] ?? 0 })} className="flex h-[36px] items-center gap-[10px] bg-hex-black/50 px-[10px] text-left text-[12px] text-grey-1 transition-colors duration-150 enabled:hover:bg-gold-1/[0.06]">
              <span className={`w-[62px] font-bold ${m.win ? "text-teal-2" : "text-[#d13639]"}`}>{m.win ? t("Victory") : t("Defeat")}</span>
              <span className="flex w-[110px] items-center gap-[6px]"><TeamLogo id={m.opponentIconId} color={m.opponentIconColorId} size={24} /> {m.opponentShortName}</span>
              <span className="w-[70px] tabular-nums text-gold-1">{m.kills} - {m.opponentKills}</span>
              <span className="w-[50px] tabular-nums">{minutes(m.durationMs)}</span>
              <span className="flex flex-1 items-center justify-end gap-[4px]">
                {Object.entries(m.playerChampionIds).sort(([a], [b]) => Number(Number(b) === me) - Number(Number(a) === me)).map(([id, champ]) => Number(id) === me ? <span key={id} className="mr-[6px] rounded-full shadow-[0_0_0_2px_rgb(var(--gold-2))]"><RoundChampionIcon id={champ} size={28} ring={1} /></span> : <RoundChampionIcon key={id} id={champ} size={24} ring={1} />)}
                {opening === m.gameId && m.gameId > 0 && <Spinner size={14} />}
              </span>
            </button>
          )))}
        </div>
      </Collapse>
    </div>
  );
}
