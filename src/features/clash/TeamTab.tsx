// Clash › Team: the team's logo, tag and name over its five rows (yours bigger, as in the client): who
// is in, their position, ticket and whether they are locked in. The captain edits the team, asks players
// and can hand over or remove. Without a team it is the client's Find a Team.
import { useCallback, useEffect, useRef, useState } from "react";
import { Crown, MoreHorizontal, Pencil, Plus, RefreshCw } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { ContextMenu, type MenuAt, type MenuItem } from "@/components/ContextMenu";
import { Collapse } from "@/components/motion";
import { ConfirmDialog, Select, Spinner, Toggle } from "@/components/ui";
import { PositionIcon, POSITION_LABEL } from "@/features/client-tools/play/queueInfo";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isAramClash, joined, missingForLockIn, type ClashPosition, type Missing, type OpenTeam, type Roster, type RosterMember, type TicketType, type Tournament } from "@/lib/clash";
import { lcu } from "@/lib/lcu";
import { t, tk } from "@/i18n";
import { CLASH_ART, useClashAction, useClashSample, type ClashNow, type ClashRun } from "./data";
import { TournamentInfo } from "./HubTab";
import { IdentityDialog } from "./IdentityDialog";
import { InviteDialog } from "./InviteDialog";
import { asPlayer, Empty, PlayerIcon, TeamLogo, Tier, usePlayers } from "./parts";
import { PhaseLine } from "./PhaseLine";
import { PhoneNotice } from "./PhoneNotice";

export function TeamTab({ clash }: { clash: ClashNow }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <TournamentInfo clash={clash} />
        {clash.roster && clash.tournament ? <Team clash={clash} roster={clash.roster} x={clash.tournament} /> : <FindTeam clash={clash} />}
      </div>
      {clash.tournament && (clash.roster ? <Actions clash={clash} roster={clash.roster} x={clash.tournament} /> : <PhaseLine clash={clash} />)}
    </div>
  );
}

const STATE: Record<RosterMember["state"], string> = {
  PENDING: tk("Invited, no answer yet"),
  DECLINED: tk("Declined the invite"),
  NOT_READY: tk("Not locked in"),
  FORCED_NOT_READY: tk("Has to confirm the ticket"),
  READY: tk("Locked in"),
};

function Team({ clash, roster, x }: { clash: ClashNow; roster: Roster; x: Tournament }) {
  const { busy, run } = useClashAction();
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  // Kept while the window fades out, so its tab doesn't jump back.
  const [first, setFirst] = useState<"friends" | "requests">("friends");
  const invite = (tab: "friends" | "requests") => (setFirst(tab), setInviting(true));
  const captain = roster.captainSummonerId === clash.me;
  // You first, as in the client, then those who are in, then the ones asked.
  const order = (m: RosterMember) => (m.summonerId === clash.me ? 0 : m.state === "PENDING" ? 2 : 1);
  const members = roster.members.filter((m) => m.state !== "DECLINED").sort((a, b) => order(a) - order(b));
  const free = Math.max(0, x.rosterSize - members.length);
  const who = usePlayers(members.map((m) => m.summonerId));
  const amIn = joined(roster).some((m) => m.summonerId === clash.me);
  const editable = captain && !roster.isRegistered;
  const waiting = roster.suggestedInvites.length;
  return (
    <section className="flex min-w-0 flex-1 flex-col pl-[28px]">
      <PhoneNotice clash={clash} />
      <header className="flex h-[84px] shrink-0 items-center bg-[#282d38]/75 px-[18px]">
        <TeamLogo id={roster.iconId} color={roster.iconColorId} size={70} />
        <div className="ml-[13px] text-center">
          <div className={`font-display text-[30px] font-bold leading-[32px] tracking-[0.05em] ${roster.shortName ? "text-gold-2" : "text-grey-2"}`}>{roster.shortName || t("TAG##clash")}</div>
          <Tier tier={roster.tier} tip={t("Your team's tier is that of its highest placed player. You only meet teams of the same tier.")} />
        </div>
        <div className="mx-[16px] h-[60px] w-px bg-grey-2" />
        <div className="min-w-0 flex-1">
          <div className={`truncate font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] ${roster.name ? "text-gold-1" : "text-grey-2"}`}>{roster.name || t("Team Name")}</div>
          {x.lft && editable && (
            <div className="mt-[6px] w-[190px]">
              <Toggle compact label={t("Open Team")} checked={roster.lft} onChange={(on) => void run("open", t("Could not change the team"), "/lft/team", { invitationId: roster.id, captainId: clash.me, openTeam: on })} />
            </div>
          )}
        </div>
        {captain && waiting > 0 && (
          <button type="button" onClick={() => invite("requests")} className="mr-[14px] bg-teal-5 px-[10px] py-[4px] text-[12px] text-teal-1 transition-[filter] duration-150 hover:brightness-125">
            {t("{n} requests waiting", { n: waiting })}
          </button>
        )}
        <button type="button" disabled={!editable} onClick={() => setEditing(true)} title={editable ? t("Team Identity") : roster.isRegistered ? t("The team can't be changed once it is locked in.") : t("Only the captain can change the team.")} aria-label={t("Team Identity")} className="flex h-[32px] w-[32px] items-center justify-center text-gold-2 transition-colors duration-150 enabled:hover:text-gold-1 disabled:opacity-40">
          <Pencil size={17} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {members.map((m) => (
          <Member key={m.summonerId} me={clash.me} m={m} who={who(m.summonerId)} local={m.summonerId === clash.me} crown={m.summonerId === roster.captainSummonerId} captain={captain} roster={roster} x={x} tickets={clash.player?.tickets ?? {}} busy={busy} run={run} needsPhone={clash.needsPhone} locked={roster.isRegistered} canOffer={amIn} />
        ))}
        {Array.from({ length: free }, (_, i) => (
          <button key={i} type="button" disabled={!amIn || roster.isRegistered || clash.needsPhone} title={clash.needsPhone ? t("Verify your phone number first") : undefined} onClick={() => invite("friends")} className="flex h-[56px] w-full items-center gap-[13px] border-b border-white/10 pl-[30px] text-left text-[13px] text-grey-1 transition-colors duration-150 enabled:hover:bg-white/[0.06] enabled:hover:text-gold-1 disabled:opacity-50">
            <span className="flex h-[32px] w-[32px] items-center justify-center rounded-full border border-gold-4 text-gold-2"><Plus size={16} /></span>
            {captain ? t("Invite a player") : t("Suggest a player")}
          </button>
        ))}
      </div>
      <Needs show={amIn && !roster.isRegistered && members.find((m) => m.summonerId === clash.me)?.state !== "READY"} missing={missingForLockIn(roster, x, clash.me, clash.info?.state ?? "UPCOMING", clash.verified)} />
      <IdentityDialog open={editing} onClose={() => setEditing(false)} roster={roster} run={run} busy={busy === "identity"} />
      <InviteDialog open={inviting} first={first} onClose={() => setInviting(false)} clash={clash} roster={roster} x={x} run={run} busy={busy} captain={captain} />
    </section>
  );
}

const POSITIONS: ClashPosition[] = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"];

function Member({ me, m, who, local, crown, captain, roster, x, tickets, busy, run, needsPhone, locked, canOffer }: { me: number; needsPhone: boolean; m: RosterMember; who: { name: string; tag: string; icon: number; puuid: string }; local: boolean; crown: boolean; captain: boolean; roster: Roster; x: Tournament; tickets: Record<string, number>; busy: string | null; run: ClashRun; locked: boolean; canOffer: boolean }) {
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [asking, setAsking] = useState<"kick" | "captain" | null>(null);
  const base = `/roster/${roster.id}`;
  const pending = m.state === "PENDING";
  const offer = local ? m.incomingOffers.find((o) => !o.isAccepted) : undefined;
  const failed = t("Could not change the team");
  const offered = !local && m.incomingOffers.some((o) => o.summonerId === me && !o.isAccepted);
  const items: MenuItem[] = [
    ...(offered && !locked ? [{ key: "revoke", label: t("Take the ticket offer back"), onPick: () => void run("offer", failed, `${base}/ticket-offer/${m.summonerId}/revoke`) }] : []),
    ...(canOffer && !offered && !needsPhone && !local && !pending && m.currentBuyin === 0 && !locked
      ? (["BASIC", "PREMIUM"] as const).filter((k) => (tickets[k] ?? 0) > x.entryFee).map((k) => ({ key: k, label: k === "BASIC" ? t("Offer a ticket") : t("Offer a premium ticket"), onPick: () => void run("offer", t("Could not offer the ticket"), `${base}/ticket-offer/${m.summonerId}/offer`, { ticketAmount: x.entryFee, ticketType: k }) }))
      : []),
    ...(captain && !local && !locked ? [...(pending ? [] : [{ key: "captain", label: t("Make Captain"), onPick: () => setAsking("captain") }]), { key: "kick", danger: true, label: pending ? t("Take the invite back") : t("Kick Player"), onPick: () => setAsking("kick") }] : []),
  ];
  return (
    <div onContextMenu={playerMenu(asPlayer(who))} className={`flex items-center border-b border-white/10 pr-[14px] ${local ? "h-[102px] pl-[18px]" : "h-[56px] pl-[30px]"} ${pending ? "opacity-60" : ""}`}>
      <PlayerIcon icon={who.icon} size={local ? 56 : 32} />
      <div className="ml-[13px] min-w-0 flex-1">
        <div className={`flex items-center gap-[6px] text-[14px] ${local ? "font-bold text-[#fabe0a]" : "text-gold-1"}`}>
          <span className="truncate">{who.name}</span>
          {crown && <Crown size={13} className="shrink-0 text-gold-2" aria-label={t("Team Captain")} />}
          <Tier tier={m.tier} />
        </div>
        <div className={`truncate text-[12px] ${m.state === "READY" ? "text-teal-2" : "text-grey-1"}`}>{local && needsPhone && !pending ? t("Phone number not verified") : t(STATE[m.state])}</div>
      </div>
      {offer && (
        <div className="mr-[14px] flex items-center gap-[8px] text-[12px] text-gold-1">
          {t("A teammate offers you a ticket")}
          <button type="button" className="lol-btn" disabled={!!busy} onClick={() => void run("offer", failed, `${base}/ticket-offer/${offer.summonerId}/accept`)}>{t("Accept")}</button>
          <button type="button" className="lol-btn-ghost" disabled={!!busy} onClick={() => void run("offer", failed, `${base}/ticket-offer/${offer.summonerId}/decline`)}>{t("Decline")}</button>
        </div>
      )}
      <Ticket m={m} x={x} tickets={tickets} needsPhone={local && needsPhone} editable={local && !needsPhone && !locked && m.state !== "READY"} big={local} onPick={(amount, type) => void run("ticket", t("Could not set the ticket"), `${base}/set-ticket`, { ticketAmount: amount, ticketType: type })} />
      {!isAramClash(x.queueId) && (
        <div className="ml-[18px] flex w-[128px] items-center justify-center">
          {local && !locked ? (
            <Select aria-label={t("Position")} size="sm" className="w-full" value={m.position} placeholder={t("Choose")} options={POSITIONS.map((p) => ({ value: p, label: t(POSITION_LABEL[p]!) }))} onChange={(p) => void run("position", t("Could not set the position"), `${base}/set-position`, { position: p })} />
          ) : (
            <span title={POSITION_LABEL[m.position] ? t(POSITION_LABEL[m.position]!) : t("No position picked yet")}><PositionIcon position={m.position} size={24} /></span>
          )}
        </div>
      )}
      <button type="button" aria-label={t("More")} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom, items }); }} className={`ml-[10px] flex h-[28px] w-[28px] items-center justify-center text-gold-soft transition-colors duration-150 hover:text-gold-1 ${items.length ? "" : "invisible"}`}>
        <MoreHorizontal size={16} />
      </button>
      <ContextMenu at={menu} onClose={() => setMenu(null)} />
      <ConfirmDialog
        open={asking !== null}
        title={asking === "captain" ? t("Make {name} captain?", { name: who.name }) : pending ? t("Take the invite back?") : t("Kick {name}?", { name: who.name })}
        name={who.name}
        danger={asking === "kick"}
        busy={busy === "member"}
        onCancel={() => setAsking(null)}
        onConfirm={() => void run("member", failed, asking === "captain" ? `${base}/transfer-captain` : `${base}/kick`, asking === "captain" ? m.summonerId : { summonerId: m.summonerId }).then(() => setAsking(null))}
      >
        {asking === "captain" ? t("Only the captain can invite, remove players and change the team.") : t("They can come back only with a new invite.")}
      </ConfirmDialog>
    </div>
  );
}

function Ticket({ m, x, tickets, needsPhone, editable, big, onPick }: { needsPhone: boolean; m: RosterMember; x: Tournament; tickets: Record<string, number>; editable: boolean; big: boolean; onPick: (amount: number, type: TicketType) => void }) {
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const has = m.currentBuyin > 0;
  const size = big ? 62 : 40;
  const picture = has ? `ticket-${big ? "local" : "remote-selected"}-${m.buyinType.toLowerCase()}` : big ? "ticket-local-unselected" : "ticket-remote-unselected";
  const choices = [
    ...x.buyInOptions.filter((n) => n > 0).map((n) => ({ n, type: "BASIC" as const })),
    ...x.buyInOptionsPremium.filter((n) => n > 0).map((n) => ({ n, type: "PREMIUM" as const })),
  ];
  const items: MenuItem[] = [
    ...choices.map(({ n, type }) => ({ key: `${type}-${n}`, label: `${type === "BASIC" ? t("{n} tickets", { n }) : t("{n} premium tickets", { n })} (${t("you have {n}", { n: tickets[type] ?? 0 })})`, disabled: (tickets[type] ?? 0) < n, onPick: () => onPick(n, type) })),
    ...(has ? [{ key: "none", label: t("Remove the ticket"), onPick: () => onPick(0, m.buyinType) }] : []),
  ];
  return (
    <>
    <button type="button" disabled={!editable} title={needsPhone ? t("Verify your phone number first") : has ? t("{n} tickets", { n: m.currentBuyin }) : editable ? t("Choose a ticket") : t("No ticket yet")} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom, items }); }} className="flex w-[78px] shrink-0 items-center justify-center transition-[filter] duration-150 enabled:hover:brightness-125">
      <img src={`${CLASH_ART}/tickets/${picture}.png`} alt="" className="own-art object-contain" style={{ width: size, height: size }} />
    </button>
    <ContextMenu at={menu} onClose={() => setMenu(null)} />
    </>
  );
}

const MISSING: Record<Missing, string> = {
  phone: tk("Verify your phone number first"),
  identity: tk("The team needs a name, a tag and a logo"),
  members: tk("The team isn't full"),
  ticket: tk("Choose a ticket first"),
  phase: tk("Lock in isn't open yet"),
};

/** What is still missing before you can lock in, over the button that waits for it. */
function Needs({ show, missing }: { show: boolean; missing: Missing[] }) {
  return (
    <Collapse open={show && missing.length > 0} className="shrink-0">
      <div className="flex flex-wrap items-center gap-x-[16px] gap-y-[4px] pt-[10px] text-[12px] text-grey-1">
        <span className="font-bold text-gold-2">{t("Before you can lock in:")}</span>
        {missing.map((k) => (
          <span key={k} className="flex items-center gap-[6px]">
            <span aria-hidden className="h-[6px] w-[6px] rotate-45 border border-gold-4" />
            {t(MISSING[k])}
          </span>
        ))}
      </div>
    </Collapse>
  );
}

/** Join or decline while invited; else lock in (or take it back) and leave. */
function Actions({ clash, roster, x }: { clash: ClashNow; roster: Roster; x: Tournament }) {
  const { busy, run } = useClashAction();
  const [leaving, setLeaving] = useState(false);
  const mine = roster.members.find((m) => m.summonerId === clash.me);
  const base = `/roster/${roster.id}`;
  const missing = missingForLockIn(roster, x, clash.me, clash.info?.state ?? "UPCOMING", clash.verified);
  const failed = t("Could not lock in");
  return (
    <PhaseLine clash={clash}>
      {mine?.state === "PENDING" ? (
        <>
          <button type="button" className="lol-btn-ghost" disabled={!!busy} onClick={() => void run("decline", t("Could not decline the invite"), `${base}/decline`)}>{t("Decline")}</button>
          <button type="button" className="lol-btn" disabled={!!busy} onClick={() => void run("join", t("Could not join the team"), `${base}/accept`)}>{busy === "join" ? <Spinner size={14} /> : t("Join Team")}</button>
        </>
      ) : (
        <>
          <button type="button" className="lol-btn-ghost" disabled={!!busy || roster.isRegistered} title={roster.isRegistered ? t("You can't leave once the team is locked in.") : undefined} onClick={() => setLeaving(true)}>{t("Leave Team")}</button>
          {mine?.state === "READY" ? (
            <button type="button" className="lol-btn-ghost" disabled={!!busy || roster.isRegistered} onClick={() => void run("unlock", failed, `${base}/unlockin`)}>{roster.isRegistered ? t("Team locked in") : t("Undo Lock In")}</button>
          ) : (
            <span>
              <button type="button" data-sound="clashLockIn" className="lol-btn" disabled={!!busy || missing.length > 0} onClick={() => void run("lock", failed, `${base}/lockin`)}>{busy === "lock" ? <Spinner size={14} /> : t("Lock In##clash")}</button>
            </span>
          )}
        </>
      )}
      <ConfirmDialog open={leaving} title={t("Leave this team?")} danger confirmLabel={t("Leave Team")} busy={busy === "leave"} onCancel={() => setLeaving(false)} onConfirm={() => void run("leave", t("Could not leave the team"), `${base}/leave`).then(() => setLeaving(false))}>
        {t("You leave the tournament with it. Coming back takes a new team or a new invite.")}
      </ConfirmDialog>
    </PhaseLine>
  );
}

const PER_PAGE = 4;
function FindTeam({ clash }: { clash: ClashNow }) {
  const { busy, run } = useClashAction();
  const id = clash.tournament?.id;
  const [teams, setTeams] = useState<OpenTeam[] | null>(null);
  const [failed, setFailed] = useState(false);
  const page = useRef(0);
  const { data: asked } = useLcuQuery<{ invitationId: string }[]>(id && !clash.sample ? "/lol-clash/v1/lft/team/requests" : null, { retry: false, refetchOn: ["/lol-clash/v1/lft/team/requests"] });
  const [sent, setSent] = useState<string[]>([]);
  // The client reads the requests you have waiting only when it is asked to.
  useEffect(() => {
    if (id && !useClashSample.getState().sample) void lcu.post("/lol-clash/v1/lft/team/fetch-requests", id).catch(() => undefined);
  }, [id]);
  const next = useCallback(async () => {
    if (!id) return;
    const sample = useClashSample.getState().sample;
    if (sample) return setTeams(sample.openTeams);
    const find = (n: number) => run<OpenTeam[]>("find", t("Could not look for teams"), "/lft/team/find", { tournamentId: id, page: n, count: PER_PAGE });
    let found = await find(page.current);
    // Past the last page it starts over, as in the client.
    if (found.ok && !found.data?.length && page.current > 0) found = await find((page.current = 0));
    setFailed(!found.ok);
    if (found.ok) page.current += 1;
    setTeams(found.ok ? (found.data ?? []) : []);
  }, [id, run]);
  useEffect(() => {
    page.current = 0;
    void next();
  }, [next]);
  const who = usePlayers((teams ?? []).flatMap((x) => x.members.map((m) => m.playerId)));
  const p = clash.player;
  const lft = (over: object) => void run("lft", t("Could not change your status"), "/lft/player", { lft: p?.lft ?? false, primaryPos: p?.primaryPos || "FILL", secondaryPos: p?.secondaryPos || "FILL", ...over });
  const aram = isAramClash(clash.tournament?.queueId ?? 0);
  const lanes = POSITIONS.map((v) => ({ value: v, label: t(POSITION_LABEL[v]!) }));
  return (
    <section className="flex min-w-0 flex-1 flex-col pl-[28px]">
      <PhoneNotice clash={clash} />
      <div className="flex h-[52px] shrink-0 items-center gap-[14px]">
        <h3 className="flex-1 font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Suggested Teams")}</h3>
        {p?.lft && !aram && (["primaryPos", "secondaryPos"] as const).map((k) => <Select key={k} aria-label={t("Position")} size="sm" className="w-[112px]" value={p[k] || "FILL"} options={lanes} onChange={(v) => lft({ [k]: v })} />)}
        <div className="w-[170px]" title={t("Teams looking for players can find and invite you.")}><Toggle compact label={t("Free Agent")} checked={p?.lft ?? false} onChange={(on) => lft({ lft: on })} /></div>
        <button type="button" disabled={busy === "find"} onClick={() => void next()} className="lol-btn-ghost"><RefreshCw size={14} className={`mr-[6px] ${busy === "find" ? "animate-spin" : ""}`} />{t("See More")}</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {teams === null ? <div className="flex h-full items-center justify-center"><Spinner size={28} /></div> : failed ? (
          <Empty art={`${CLASH_ART}/winners/no-results.png`} title={t("Could not look for teams")}>
            <button type="button" className="lol-btn-ghost mt-[14px]" disabled={busy === "find"} onClick={() => void next()}>{t("Try again")}</button>
          </Empty>
        ) : !teams.length ? (
          <Empty art={`${CLASH_ART}/winners/no-results.png`} title={t("No open team is looking for players right now. You can set up your own on the Hub.")} />
        ) : teams.map((x) => {
          const done = sent.includes(x.invitationId) || !!asked?.some((a) => a.invitationId === x.invitationId);
          return (
            <div key={x.invitationId} className="flex h-[88px] items-center border-b border-white/10">
              <TeamLogo id={x.logo} color={x.logoColor} size={60} />
              <div className="ml-[10px] w-[60px] text-center font-display text-[16px] font-bold text-gold-2">{x.shortName || t("TAG##clash")}<div><Tier tier={x.tier} /></div></div>
              <div className="ml-[14px] min-w-0 flex-1">
                <div className="truncate font-display text-[15px] font-bold text-gold-1">{x.name || t("Team Name")}</div>
                <div className="mt-[6px] flex items-center gap-[6px]">
                  {!aram && <span className="mr-[8px] flex gap-[4px]" title={t("Positions they look for")}>{x.openPositions.map((pos, i) => <PositionIcon key={i} position={pos} size={18} />)}</span>}
                  {x.members.map((m) => <span key={m.playerId} title={who(m.playerId).name} onContextMenu={playerMenu(asPlayer(who(m.playerId)))}><PlayerIcon icon={who(m.playerId).icon} size={26} /></span>)}
                </div>
              </div>
              <button type="button" className="lol-btn" disabled={done || !!busy} onClick={() => void run("ask", t("Could not send the request"), `/lft/team/${x.invitationId}/request`).then((r) => r.ok && setSent((s) => [...s, x.invitationId]))}>{done ? t("Requested") : t("Ask to join")}</button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
