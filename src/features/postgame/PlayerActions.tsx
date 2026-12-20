// The end-of-game scoreboard's row menu, also on recently played players, in the client's order: Invite to Party, Add Friend, View
// Profile, Block, Report. What can't be used now stays in the list, dimmed; Report needs the
// client's own screen.
//
// Motion: the menu scales in from the cursor and keeps inside the window.

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Ban, CircleAlert, UserPlus, UserRound, UsersRound } from "lucide-react";
import { DURATION, useTransition } from "@/components/motion";
import { ConfirmDialog } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { PostPlayer } from "@/lib/postGame";
import type { Friend } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** Who the menu is about. */
export type ActionsPlayer = Pick<PostPlayer, "puuid" | "summonerId" | "name" | "tag" | "local">;

export interface ActionsAt {
  player: ActionsPlayer;
  x: number;
  y: number;
}

const riotId = (p: ActionsPlayer) => (p.tag ? `${p.name}#${p.tag}` : p.name);

function Item({ icon, label, danger, disabled, onClick }: { icon: ReactNode; label: string; danger?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`flex h-[36px] w-full items-center gap-[12px] px-[12px] text-left text-[13px] transition-colors duration-100 enabled:hover:bg-[#cdfafa]/[0.08] disabled:cursor-default disabled:opacity-40 ${
        danger ? "text-[#be1e37]" : "text-[#cdbe91] enabled:hover:text-[#f0e6d2]"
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
    canAdd: (p: ActionsPlayer) => !p.local && !!p.tag && !friends?.some((f) => f.puuid === p.puuid),
    add: (p: ActionsPlayer) => void send(p, () => lcu.post("/lol-chat/v2/friend-requests", { gameName: p.name, tagLine: p.tag }), t("Friend request sent"), t("Could not send request")),
  };
}
export type QuickActions = ReturnType<typeof useQuickActions>;

/** `onLeave`: "View Profile" is leaving for another page (a dialog under the menu closes). */
export function PlayerActions({ at, onClose, onLeave, onBlocked }: { at: ActionsAt | null; onClose: () => void; onLeave?: () => void; onBlocked?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const [blockFor, setBlockFor] = useState<ActionsPlayer | null>(null);
  const [busy, setBusy] = useState(false);
  const pop = useTransition(DURATION.micro);
  const quick = useQuickActions();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    const EDGE = 6;
    setPos({
      left: Math.max(EDGE, Math.min(at.x, window.innerWidth - el.offsetWidth - EDGE)),
      top: Math.max(EDGE, Math.min(at.y, window.innerHeight - el.offsetHeight - EDGE)),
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
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98, transition: { duration: DURATION.micro * 0.7 } }}
              transition={pop}
              onContextMenu={(e) => e.preventDefault()}
              className="fixed z-[150] w-[238px] origin-top-left border border-[#785a28] bg-[#1a1c21] py-[2px] shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
            >
              <Item
                icon={<UsersRound size={16} />}
                label={t("Invite to Party")}
                disabled={!quick.canInvite(p)}
                onClick={run(() => quick.invite(p))}
              />
              <Item
                icon={<UserPlus size={16} />}
                label={t("Add Friend")}
                disabled={!quick.canAdd(p)}
                onClick={run(() => quick.add(p))}
              />
              <Item
                icon={<UserRound size={16} />}
                label={t("View Profile")}
                disabled={!p.puuid}
                onClick={run(() => {
                  onLeave?.();
                  const nav = useNav.getState();
                  if (nav.page !== "profile") nav.go("profile");
                  useNav.getState().setView("player", p.local ? undefined : { puuid: p.puuid, riotId: riotId(p) });
                })}
              />
              <Item icon={<Ban size={16} />} label={t("Block")} disabled={p.local} onClick={run(() => setBlockFor(p))} />
              <Item icon={<CircleAlert size={16} />} label={t("Report")} danger disabled onClick={onClose} />
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      <ConfirmDialog
        open={blockFor !== null}
        title={blockFor ? t("Block {name}?", { name: riotId(blockFor) }) : ""}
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
    </>
  );
}
