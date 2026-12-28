// The end-of-game scoreboard's row menu, also on recently played players, in the client's order: Invite to Party, Add Friend, View
// Profile, Block, Report. In match details also "Import Item Set" (the player's items as a set), the only
// entry on yourself there. A friend can be removed and a blocked player unblocked. What can't be used now stays in the list, dimmed.
// Report opens the client's report window (features/report) while the game can be reported.
//
// Motion: the menu fades in at the cursor and keeps inside the window.

import { analysePlayer } from "@/components/PlayerMenu";
import { wholePixel } from "@/lib/wholePixel";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Ban, CircleAlert, Download, UserCheck, UserMinus, UserPlus, UserRound, UserSearch, UserX, UsersRound } from "lucide-react";
import { DURATION, useTransition } from "@/components/motion";
import { ConfirmDialog } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { changeItemSets, freeTitle, itemSetsPath, MAX_SETS, playerItemSet, type ItemSetsDoc } from "@/lib/itemSets";
import { lcu } from "@/lib/lcu";
import { openProfile } from "@/lib/openProfile";
import { useChampions } from "@/hooks/useGameData";
import type { PostPlayer } from "@/lib/postGame";
import type { Friend } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { canReport, type ReportGame } from "@/lib/playerReport";
import { saySent, sendFriendRequest } from "@/lib/friendRequest";
import { ReportDialog, useReportedPlayers, type ReportTarget } from "@/features/report/ReportDialog";
import { t } from "@/i18n";

/** Who the menu is about. */
export type ActionsPlayer = Pick<PostPlayer, "puuid" | "summonerId" | "name" | "tag" | "local">;

export interface ActionsAt {
  player: ActionsPlayer;
  x: number;
  y: number;
  /** In match details: what the player played, for "Import Item Set". */
  build?: { items: number[]; championId: number; mapId: number };
  /** The game they can be reported for. */
  report?: ReportGame;
  /** A friend request is waiting between you: it is answered here in place of "Add Friend". */
  request?: { incoming: boolean; accept: () => void; drop: () => void };
}

const riotId = (p: ActionsPlayer) => (p.tag ? `${p.name}#${p.tag}` : p.name);

function Item({ icon, label, danger, disabled, onClick }: { icon: ReactNode; label: string; danger?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`flex h-[36px] w-full items-center gap-[12px] px-[12px] text-left text-[13px] transition-colors duration-100 enabled:hover:bg-teal-1/[0.08] disabled:cursor-default disabled:opacity-40 ${
        danger ? "text-[#be1e37]" : "text-gold-soft enabled:hover:text-gold-1"
      }`}
    >
      <span className="flex w-[18px] shrink-0 justify-center">{icon}</span>
      {label}
    </button>
  );
}

/** Inviting and adding a player, for the menu and the scoreboard's own buttons. */
export function useQuickActions() {
  const { data: lobby } = useLcuQuery<unknown>("/lol-lobby/v2/lobby", { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  const send = async (p: ActionsPlayer, fn: () => Promise<unknown>, ok: string, fail: string) => {
    try {
      await fn();
      notify.success(ok, riotId(p));
    } catch (e) {
      notify.error(fail, errorMessage(e));
    }
  };
  return {
    canInvite: (p: ActionsPlayer) => !!lobby && !p.local && !!p.summonerId,
    invite: (p: ActionsPlayer) => void send(p, () => lcu.post("/lol-lobby/v2/lobby/invitations", [{ toSummonerId: p.summonerId }]), t("Invite sent"), t("Invite failed")),
    friend: (p: ActionsPlayer) => friends?.find((f) => f.puuid === p.puuid),
    canAdd: (p: ActionsPlayer) => !p.local && !!p.tag && !friends?.some((f) => f.puuid === p.puuid),
    add: (p: ActionsPlayer) => void sendFriendRequest({ puuid: p.puuid, gameName: p.name, tagLine: p.tag }).then(saySent, (e) => notify.error(t("Could not send request"), errorMessage(e))),
  };
}
export type QuickActions = ReturnType<typeof useQuickActions>;

const BLOCKED = "/lol-chat/v1/blocked-players";

/** `onLeave`: "View Profile" is leaving for another page (a dialog under the menu closes). */
export function PlayerActions({ at, onClose, onLeave, onBlocked }: { at: ActionsAt | null; onClose: () => void; onLeave?: () => void; onBlocked?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const [blockFor, setBlockFor] = useState<ActionsPlayer | null>(null);
  const [removeFor, setRemoveFor] = useState<{ player: ActionsPlayer; id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportFor, setReportFor] = useState<ReportTarget | null>(null);
  const reported = useReportedPlayers(at?.report);
  const champions = useChampions();
  // Read while the menu is open: who is blocked, and how many item sets there are.
  const { data: blocked } = useLcuQuery<{ id?: string; puuid: string }[]>(at ? BLOCKED : null, { retry: false, refetchOn: [BLOCKED] });
  const { data: me } = useLcuQuery<{ summonerId: number }>(at?.build ? "/lol-summoner/v1/current-summoner" : null, { retry: false });
  const { data: sets } = useLcuQuery<ItemSetsDoc>(at?.build && me ? itemSetsPath(me.summonerId) : null, { retry: false });
  const pop = useTransition(DURATION.micro);
  const quick = useQuickActions();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    const EDGE = 6;
    // On whole screen pixels at every window size (CLAUDE.md, invariant 15).
    setPos({
      left: wholePixel(Math.max(EDGE, Math.min(at.x, window.innerWidth - el.offsetWidth - EDGE))),
      top: wholePixel(Math.max(EDGE, Math.min(at.y, window.innerHeight - el.offsetHeight - EDGE))),
    });
  }, [at]);

  useLayoutEffect(() => {
    if (!at) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    // Escape closes the menu only, not a dialog under it: taken before the dialog hears it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onClose);
    };
  }, [at, onClose]);

  async function act(fn: () => Promise<unknown>, ok: string, fail: string, p: ActionsPlayer) {
    setBusy(true);
    try {
      await fn();
      notify.success(ok, riotId(p));
      return true;
    } catch (e) {
      notify.error(fail, errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const p = at?.player;
  const build = at?.build;
  const request = at?.request;
  const friend = p && quick.friend(p);
  const block = p && Array.isArray(blocked) ? blocked.find((b) => b.puuid === p.puuid) : undefined;

  function importItems(who: ActionsPlayer, from: NonNullable<ActionsAt["build"]>) {
    if (!me) return;
    const title = t("{player}'s {champion} items", { player: who.name || t("A player"), champion: champions?.get(from.championId)?.name ?? "" });
    void act(
      () =>
        changeItemSets(me.summonerId, (list) => {
          if (list.length >= MAX_SETS) throw new Error(t("You have the most item sets the client allows ({n}).", { n: MAX_SETS }));
          return [...list, playerItemSet(freeTitle(list, title), t("Items"), from.items, from.mapId, from.championId)];
        }),
      t("Item set added"),
      t("Could not add the item set"),
      who,
    );
  }
  const game = at?.report;
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {at && p && (
            <motion.div
              ref={ref}
              key={`${p.puuid}${at.x}${at.y}`}
              role="menu"
              style={{ left: pos.left, top: pos.top }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: DURATION.micro * 0.7 } }}
              transition={pop}
              onContextMenu={(e) => e.preventDefault()}
              className="fixed z-[150] w-[238px] origin-top-left border border-gold-4 bg-[#1a1c21] py-[2px] shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
            >
              {build && (
                <Item
                  icon={<Download size={16} />}
                  label={t("Import Item Set")}
                  disabled={!me || !build.items.some((i) => i > 0) || (sets?.itemSets?.length ?? 0) >= MAX_SETS}
                  onClick={run(() => importItems(p, build))}
                />
              )}
              {!(build && p.local) && (
              <>
              <Item
                icon={<UsersRound size={16} />}
                label={t("Invite to Party")}
                disabled={!quick.canInvite(p)}
                onClick={run(() => quick.invite(p))}
              />
              {request && !friend ? (
                <>
                  {request.incoming && <Item icon={<UserCheck size={16} />} label={t("Accept request")} onClick={run(request.accept)} />}
                  <Item icon={<UserX size={16} />} label={request.incoming ? t("Decline request") : t("Cancel request")} onClick={run(request.drop)} />
                </>
              ) : friend ? (
                <Item icon={<UserMinus size={16} />} label={t("Remove Friend")} onClick={run(() => setRemoveFor({ player: p, id: friend.id }))} />
              ) : (
                <Item icon={<UserPlus size={16} />} label={t("Add Friend")} disabled={!quick.canAdd(p)} onClick={run(() => quick.add(p))} />
              )}
              <Item
                icon={<UserRound size={16} />}
                label={t("View Profile")}
                disabled={!p.puuid}
                onClick={run(() => {
                  onLeave?.();
                  void openProfile(p.local ? undefined : { puuid: p.puuid, riotId: riotId(p) });
                })}
              />
              <Item
                icon={<UserSearch size={16} />}
                label={t("Open in Profile Analysis")}
                disabled={!p.name || !p.tag}
                onClick={run(() => analysePlayer({ gameName: p.name, tagLine: p.tag, puuid: p.puuid, onLeave }))}
              />
              {block ? (
                <Item
                  icon={<Ban size={16} />}
                  label={t("Unblock")}
                  onClick={run(() => {
                    void act(() => lcu.del(`${BLOCKED}/${encodeURIComponent(block.id ?? block.puuid)}`), t("Player unblocked"), t("Could not unblock the player"), p).then((ok) => ok && onBlocked?.());
                  })}
                />
              ) : (
                <Item icon={<Ban size={16} />} label={t("Block")} disabled={p.local} onClick={run(() => setBlockFor(p))} />
              )}
              <Item icon={<CircleAlert size={16} />} label={t("Report")} danger disabled={!game || !canReport(game, p, reported, Date.now())} onClick={run(() => game && setReportFor({ player: p, game }))} />
              </>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      <ReportDialog target={reportFor} onClose={() => setReportFor(null)} />
      <ConfirmDialog
        open={blockFor !== null}
        title={blockFor ? t("Block {name}?", { name: riotId(blockFor) }) : ""}
        name={blockFor ? riotId(blockFor) : undefined}
        confirmLabel={t("Block")}
        danger
        busy={busy}
        onCancel={() => setBlockFor(null)}
        onConfirm={() => {
          const b = blockFor;
          if (!b) return;
          void act(() => lcu.post("/lol-chat/v1/blocked-players", { puuid: b.puuid, summonerId: b.summonerId, gameName: b.name, gameTag: b.tag }), t("Player blocked"), t("Could not block the player"), b).then(
            (ok) => {
              if (!ok) return;
              setBlockFor(null);
              onBlocked?.();
            },
          );
        }}
      >
        <p className="text-[13px] text-grey-1">{t("They can't message you or invite you.")}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={removeFor !== null}
        title={removeFor ? t("Remove {name}?", { name: riotId(removeFor.player) }) : ""}
        name={removeFor ? riotId(removeFor.player) : undefined}
        confirmLabel={t("Remove Friend")}
        danger
        busy={busy}
        onCancel={() => setRemoveFor(null)}
        onConfirm={() => {
          const r = removeFor;
          if (!r) return;
          void act(() => lcu.del(`/lol-chat/v1/friends/${encodeURIComponent(r.id)}`), t("Friend removed"), t("Could not remove friend"), r.player).then((ok) => ok && setRemoveFor(null));
        }}
      >
        <p className="text-[13px] text-grey-1">{t("They are taken off your friend list. You can add them again later.")}</p>
      </ConfirmDialog>
    </>
  );
}
