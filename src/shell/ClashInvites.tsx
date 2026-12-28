// "Clash Invites" in the social column, under the game invites as in the client: each team that asked
// you, with its logo, tag and tournament, to join or decline from here.
//
// Motion: the block slides open with the first invite and closed after the last.
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { DURATION, EASE, useReduceMotion } from "@/components/motion";
import { asPlayer, cupName, TeamLogo, usePlayers } from "@/features/clash/parts";
import { useClash, useClashAction } from "@/features/clash/data";
import { ScoutDialog } from "@/features/clash/ScoutDialog";
import { ConfirmDialog } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { fromLive, type BracketTeam, type Roster } from "@/lib/clash";
import { useConnection } from "@/stores/connection";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";

const IDS = "/lol-clash/v1/invited-roster-ids";

export function ClashInvites() {
  const connected = useConnection((s) => s.status.state === "connected");
  const { data } = useLcuQuery<string[]>(connected ? IDS : null, { retry: false, refetchOn: [IDS] });
  const reduce = useReduceMotion();
  const ids = Array.isArray(data) ? data : [];
  return (
    <AnimatePresence initial={false}>
      {ids.length > 0 && (
        <motion.div key="clash" initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: DURATION.size, ease: EASE }} className="shrink-0 overflow-hidden bg-gradient-to-b from-teal-5 to-hex-bg">
          <h3 className="flex h-[32px] items-center pl-[9px] font-display text-[12px] font-bold uppercase tracking-[0.075em] text-gold-1">{t("Clash Invites")}{ids.length > 1 && ` (${ids.length})`}</h3>
          <Invites ids={ids} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Apart, so that your own team is asked for only while an invite waits. */
function Invites({ ids }: { ids: string[] }) {
  const { roster: own, sample } = useClash();
  const mine = sample ? undefined : own;
  const [team, setTeam] = useState<BracketTeam | null>(null);
  return (
    <div className="max-h-[176px] overflow-y-auto">
      {ids.map((id) => <Invite key={id} id={id} own={mine} onOpen={setTeam} />)}
      <ScoutDialog team={team} onClose={() => setTeam(null)} sample={false} />
    </div>
  );
}

function Invite({ id, own, onOpen }: { id: string; /** The team you are in already. */ own?: Roster; onOpen: (x: BracketTeam) => void }) {
  const [asking, setAsking] = useState(false);
  const { data: roster } = useLcuQuery<Roster>(`/lol-clash/v1/roster/${id}`, { retry: false, refetchOn: [`/lol-clash/v1/roster/${id}`] });
  const { data: list } = useLcuQuery<Record<string, unknown>[]>("/lol-clash/v1/all-tournaments", { retry: false, keep: true });
  const { busy, run } = useClashAction();
  const captain = roster?.captainSummonerId ?? 0;
  const who = usePlayers(captain ? [captain] : []);
  if (!roster) return null;
  const cup = (list ?? []).map(fromLive).find((x) => x.id === roster.tournamentId);
  const leaves = !!own && own.id !== id && !own.isRegistered;
  const join = async () => {
    const done = await run("join", t("Could not join the team"), `/roster/${id}/accept`);
    setAsking(false);
    if (!done.ok) return;
    useNav.getState().go("clash");
    useNav.getState().setView("clashTab", "team", false);
  };
  const button = "flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border border-gold-4 bg-grey-4 text-gold-2 transition-colors duration-150 enabled:hover:border-gold-2 enabled:hover:text-gold-1 disabled:opacity-40";
  return (
    <div onContextMenu={playerMenu(asPlayer(who(captain)))} className="flex h-[58px] items-center gap-[8px] pl-[9px] pr-[8px]" title={cup && cupName(cup.nameLocKey, cup.nameLocKeySecondary)}>
      <button type="button" onClick={() => onOpen({ rosterId: Number(id), name: roster.name, shortName: roster.shortName, logo: roster.iconId, logoColor: roster.iconColorId })} aria-label={t("View Team")} className="flex min-w-0 flex-1 items-center gap-[8px] text-left transition-[filter] duration-150 hover:brightness-125">
      <TeamLogo id={roster.iconId} color={roster.iconColorId} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-gold-1"><b className="text-gold-2">{roster.shortName}</b> {roster.name || t("Team Name")}</span>
        <span className="block truncate text-[11px] text-grey-1">{who(captain).name}</span>
      </span>
      </button>
      <button type="button" className={button} disabled={!!busy} title={t("Join Team")} aria-label={t("Join Team")} onClick={() => (leaves ? setAsking(true) : void join())}><Check size={14} /></button>
      <button type="button" className={button} disabled={!!busy} title={t("Decline")} aria-label={t("Decline")} onClick={() => void run("decline", t("Could not decline the invite"), `/roster/${id}/decline`)}><X size={14} /></button>
      <ConfirmDialog open={asking} title={t("Leave This Team?")} confirmLabel={t("Join Team")} busy={busy === "join"} onCancel={() => setAsking(false)} onConfirm={() => void join()}>
        {t("Joining {new} takes you out of the team you are in, {old}.", { new: roster.name || t("unnamed team"), old: own?.name || t("unnamed team") })}
      </ConfirmDialog>
    </div>
  );
}
