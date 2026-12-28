// Asking players into the team: the captain invites, the others suggest. Your friends (those online
// first), players teammates suggested, free agents, and anyone by Riot ID.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Check, RefreshCw, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Spinner, Tabs } from "@/components/ui";
import { PositionIcon } from "@/features/client-tools/play/queueInfo";
import { RiotIdInput } from "@/features/lookup/RiotIdInput";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import type { FreeAgent, Roster, Tournament } from "@/lib/clash";
import { lcu } from "@/lib/lcu";
import { fold } from "@/lib/searchText";
import type { Friend } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { useClashSample, type ClashNow, type ClashRun } from "./data";
import { PlayerIcon, Tier, usePlayers } from "./parts";

const NOBODY: string[] = [];
const PER_PAGE = 4;

export function InviteDialog({ open, onClose, clash, roster, x, run, busy, captain, first = "friends" }: { /** The tab it opens on. */ first?: "friends" | "requests"; open: boolean; onClose: () => void; clash: ClashNow; roster: Roster; x: Tournament; run: ClashRun; busy: string | null; captain: boolean }) {
  const [tab, setTab] = useState<"friends" | "requests" | "agents">("friends");
  const [text, setText] = useState("");
  useEffect(() => {
    if (open) setTab(first);
  }, [open, first]);
  const [agents, setAgents] = useState<FreeAgent[] | null>(null);
  const [page, setPage] = useState(0);
  const { data: friends } = useLcuQuery<Friend[]>(open && !clash.sample ? "/lol-chat/v1/friends" : null, { keep: true, refetchOn: ["/lol-chat/v1/friends"] });
  const asked = roster.suggestedInvites;
  const who = usePlayers([...asked.flatMap((s) => [s.summonerId, s.suggesterSummonerId]), ...(agents ?? []).map((a) => a.playerId)]);
  const taken = useMemo(() => new Set(roster.members.filter((m) => m.state !== "DECLINED").map((m) => m.summonerId)), [roster.members]);
  const suggested = useMemo(() => new Set(asked.map((s) => s.summonerId)), [asked]);
  const full = roster.members.filter((m) => m.state !== "DECLINED" && m.state !== "PENDING").length >= x.rosterSize;
  const needle = fold(text.split("#")[0] ?? "");
  const list = useMemo(() => [...(friends ?? [])].filter((f) => f.summonerId > 0 && (!needle || fold(f.gameName).includes(needle))).sort((a, b) => Number(a.availability === "offline") - Number(b.availability === "offline") || a.gameName.localeCompare(b.gameName)), [friends, needle]);

  async function ask(id: number, name: string) {
    if (captain) {
      const r = await run<{ playerId: number }[]>(`ask-${id}`, t("Could not send the invite"), `/roster/${roster.id}/invite`, [id]);
      // The client answers with those it couldn't ask.
      if (r.ok && r.data?.length) notify.error(t("{name} can't be invited", { name }), t("They may be in another team, unranked or restricted from Clash."));
    } else await run(`ask-${id}`, t("Could not suggest the player"), `/roster/${roster.id}/suggest`, [id]);
  }
  async function byName(e?: FormEvent, id = text) {
    e?.preventDefault();
    if (!/^.+#.+$/.test(id.trim())) return notify.error(t("Write the name with its tag: Name#TAG"));
    const found = await lcu.get<{ summonerId: number; gameName: string }>(`/lol-summoner/v1/summoners?name=${encodeURIComponent(id.trim())}`).catch(() => null);
    if (!found?.summonerId) return notify.error(t("There is no player called {name}.", { name: id.trim() }));
    if (taken.has(found.summonerId)) return notify.info(t("That player is already in the team."));
    await ask(found.summonerId, found.gameName);
    setText("");
  }
  async function find() {
    const sample = useClashSample.getState().sample;
    if (sample) return setAgents(sample.agents);
    const at = async (n: number) => {
      const r = await run<FreeAgent[]>("agents", t("Could not look for players"), "/lft/player/find", { invitationId: roster.id, memberId: clash.me, page: n, count: PER_PAGE });
      return r.ok ? (r.data ?? []).filter((a) => a.type === "FREEAGENT") : [];
    };
    let got = await at(page);
    if (!got.length && page > 0) got = await at(0);
    setPage(got.length ? page + 1 : 0);
    setAgents(got);
  }
  const button = (id: number, name: string) => {
    const already = taken.has(id) ? t("Invited##done") : suggested.has(id) ? t("Suggested##done") : null;
    return (
      <button type="button" className="lol-btn-ghost" disabled={!!already || full || !!busy} onClick={() => void ask(id, name)}>
        {busy === `ask-${id}` ? <Spinner size={13} /> : (already ?? (captain ? t("Invite") : t("Suggest##verb")))}
      </button>
    );
  };
  return (
    <Modal open={open} onClose={onClose} label={captain ? t("Invite players") : t("Suggest a player")} className="w-[560px]">
      <div className="px-[24px] pb-[18px] pt-[20px]">
        <h2 className="text-center font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-1">{captain ? t("Invite players") : t("Suggest a player")}</h2>
        <form className="mt-[14px] flex gap-[8px]" onSubmit={(e) => void byName(e)}>
          <RiotIdInput value={text} onChange={setText} onPick={(id) => void byName(undefined, id)} recent={NOBODY} placeholder={t("Search by player name")} onlyMine skipFriends />
          <button type="submit" className="lol-btn" disabled={!text.includes("#") || full || !!busy}>{captain ? t("Invite") : t("Suggest##verb")}</button>
        </form>
        <Tabs className="mt-[12px]" value={tab} onChange={(v) => (setTab(v), v === "agents" && agents === null && void find())} tabs={[{ id: "friends", label: t("Friends") }, { id: "requests", label: `${t("Requests##clash")}${asked.length ? ` (${asked.length})` : ""}` }, ...(x.lft ? [{ id: "agents" as const, label: t("Free Agents") }] : [])]} />
        <div className="mt-[8px] h-[310px] overflow-y-auto pr-[6px] [scrollbar-gutter:stable]">
          {tab === "friends" ? (list.length ? list.map((f) => (
            <Row key={f.puuid} icon={f.icon} name={f.gameName} detail={f.availability === "offline" ? t("Offline") : t("Online")} dim={f.availability === "offline"}>{button(f.summonerId, f.gameName)}</Row>
          )) : <Nobody text={t("No friend to show.")} />)
            : tab === "requests" ? (asked.length ? asked.map((s) => (
              <Row key={s.summonerId} icon={who(s.summonerId).icon} name={who(s.summonerId).name} detail={t("Suggested by {name}", { name: who(s.suggesterSummonerId).name })}>
                {captain ? (
                  <>
                    <IconButton label={t("Accept")} disabled={!!busy || full} onClick={() => void run("request", t("Could not answer the request"), `/roster/${roster.id}/suggest/${s.summonerId}/accept`)}><Check size={15} /></IconButton>
                    <IconButton label={t("Decline")} disabled={!!busy} onClick={() => void run("request", t("Could not answer the request"), `/roster/${roster.id}/suggest/${s.summonerId}/decline`)}><X size={15} /></IconButton>
                  </>
                ) : s.suggesterSummonerId === clash.me && <IconButton label={t("Take back")} disabled={!!busy} onClick={() => void run("request", t("Could not answer the request"), `/roster/${roster.id}/suggest/${s.summonerId}/revoke`)}><X size={15} /></IconButton>}
              </Row>
            )) : <Nobody text={t("Players your team suggests, and those who ask to join, wait here.")} />)
              : agents === null || busy === "agents" ? <div className="flex h-full items-center justify-center"><Spinner size={26} /></div>
              : (
                <>
                  {agents.map((a) => (
                    <Row key={a.playerId} icon={who(a.playerId).icon} name={who(a.playerId).name} extra={<><Tier tier={a.tier} /><PositionIcon position={a.primaryPos} size={18} /><PositionIcon position={a.secondaryPos} size={18} /></>}>{button(a.playerId, who(a.playerId).name)}</Row>
                  ))}
                  {!agents.length && <Nobody text={t("No free agent fits your team right now.")} />}
                  <div className="mt-[10px] flex justify-center"><button type="button" className="lol-btn-ghost" onClick={() => void find()}><RefreshCw size={13} className="mr-[6px]" />{t("See More")}</button></div>
                </>
              )}
        </div>
      </div>
    </Modal>
  );
}

const Nobody = ({ text }: { text: string }) => <p className="px-[40px] pt-[60px] text-center text-[13px] leading-[18px] text-grey-1">{text}</p>;
const IconButton = ({ label, children, ...rest }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" title={label} aria-label={label} className="flex h-[28px] w-[28px] items-center justify-center border border-gold-5 text-gold-2 transition-colors duration-150 enabled:hover:border-gold-2 enabled:hover:text-gold-1 disabled:opacity-40" {...rest}>{children}</button>
);
function Row({ icon, name, detail, dim, extra, children }: { icon: number; name: string; detail?: string; dim?: boolean; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-[46px] items-center gap-[10px] border-b border-white/10">
      <span className={dim ? "opacity-50" : ""}><PlayerIcon icon={icon} size={30} /></span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[13px] ${dim ? "text-grey-1" : "text-gold-1"}`}>{name}</span>
        {detail && <span className="block truncate text-[11px] text-grey-2">{detail}</span>}
      </span>
      {extra && <span className="flex items-center gap-[6px]">{extra}</span>}
      <span className="flex gap-[6px]">{children}</span>
    </div>
  );
}
