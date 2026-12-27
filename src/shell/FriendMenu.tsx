// The client's right-click menu on a friend, in its order: Invite to Game,
// Send Message, Spectate, View Profile, Gift, Add Note, Move (to another folder), Remove/Block, Report. Hexcore adds
// "Open in Profile Analysis", "Notify me when available", "Row color" and "Prank" after View Profile.
// What doesn't apply now (inviting someone offline, watching someone not in a game) isn't
// listed, as in the client; sizes and icons are the client's (.context-menu in its UI kit).
// Gift needs the client's own store screen: dimmed. Report sends the chat with them to Riot, once they have written to you
// (features/report/DirectReport.tsx); like the client, it is only listed where Riot has it on.
//
// Motion: the menu fades in left of and a little under the cursor, as the client's does, and
// keeps inside the window. The folders fade in beside "Move to folder".

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, Check, ChevronLeft, Folder, Laugh, Palette, UserSearch } from "lucide-react";
import { Checkbox, ConfirmDialog } from "@/components/ui";
import { DURATION, useTransition } from "@/components/motion";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { wholePixel } from "@/lib/wholePixel";
import { openInAnalysis } from "@/lib/links";
import { openProfile } from "@/lib/openProfile";
import { spectateRequest, whyNotSpectate, type SpectateConfig } from "@/lib/spectate";
import type { Friend, FriendGroup } from "@/lib/types";
import { openChatWith } from "@/stores/chat";
import { notify } from "@/stores/notifications";
import { useFriendAlerts } from "@/stores/friendAlerts";
import { openPanel } from "@/stores/panel";
import { setSessionValue } from "@/stores/sessionState";
import { useTrolls } from "@/stores/trolls";
import { whereIs } from "@/lib/trolls";
import { folderName, toggleFriendAlert } from "./friends";
import { ChatReportDialog, chatReportHint, sendChatReport, useChatReport } from "@/features/report/DirectReport";
import { FriendColorPicker } from "./FriendColorPicker";
import { t } from "@/i18n";

const friendPath = (f: Friend) => `/lol-chat/v1/friends/${encodeURIComponent(f.id)}`;
const riotId = (f: Friend) => `${f.gameName}#${f.gameTag}`;
const inLeague = (f: Friend) => f.availability !== "offline" && f.availability !== "mobile" && f.productName === "League of Legends";

const MASKS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default";

/** One of the client's menu icons, drawn in the item's colour. */
function MaskIcon({ name }: { name: string }) {
  const mask = `url(${MASKS}/${name}-mask.svg) center / contain no-repeat`;
  return <span aria-hidden className="h-[16px] w-[16px] bg-current" style={{ mask, WebkitMask: mask }} />;
}

function Item({ icon, label, danger, disabled, hint, onClick }: { icon: ReactNode; label: ReactNode; danger?: boolean; disabled?: boolean; /** Why it is dimmed, shown on resting on it. */ hint?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      data-sound="social"
      // A disabled button gets no pointer events, so no hint either: one with a hint is only marked.
      disabled={disabled && !hint}
      aria-disabled={disabled}
      title={disabled ? hint : undefined}
      onClick={disabled ? undefined : onClick}
      className={`flex h-[29px] w-full items-center gap-[8px] whitespace-nowrap px-[10px] text-left text-[12px] transition-colors duration-100 cursor-pointer hover:bg-[#1e2328] aria-disabled:cursor-default aria-disabled:bg-transparent aria-disabled:!text-[#a09b8c] aria-disabled:opacity-55 ${
        danger ? "text-[#ff2345] hover:text-[#ff4461]" : "text-gold-soft hover:text-gold-1"
      }`}
    >
      <span className="flex w-[16px] shrink-0 justify-center">{icon}</span>
      {label}
    </button>
  );
}

/** The client's "Move" and the folders beside it, the friend's own one ticked. */
function MoveItem({ groups, current, onMove }: { groups: FriendGroup[]; current: number; onMove: (g: FriendGroup) => void }) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(-1);
  const closing = useRef<ReturnType<typeof setTimeout>>();
  const pop = useTransition(DURATION.micro);
  useEffect(() => () => clearTimeout(closing.current), []);
  // Level with the row, higher where the window ends.
  useLayoutEffect(() => {
    if (!open || !row.current || !list.current) return;
    const room = window.innerHeight - 6 - list.current.offsetHeight - row.current.getBoundingClientRect().top;
    setTop(wholePixel(Math.min(-1, room)));
  }, [open]);
  const enter = () => {
    clearTimeout(closing.current);
    setOpen(true);
  };
  return (
    // The way over to the list may cross another row for a moment.
    <div ref={row} className="relative" onMouseEnter={enter} onMouseLeave={() => (closing.current = setTimeout(() => setOpen(false), 180))}>
      <button
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        data-sound="social"
        onClick={enter}
        className={`flex h-[29px] w-full items-center gap-[8px] whitespace-nowrap px-[10px] text-left text-[12px] transition-colors duration-100 ${open ? "bg-[#1e2328] text-gold-1" : "text-gold-soft"}`}
      >
        <span className="flex w-[16px] shrink-0 justify-center">
          <Folder size={15} />
        </span>
        <span className="flex-1">{t("Move to folder")}</span>
        {/* The list opens on this side: the social column stands at the window's right edge. */}
        <ChevronLeft size={12} className="opacity-60" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={list}
            role="menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={pop}
            style={{ top }}
            className="absolute right-full max-h-[261px] w-max min-w-[127px] max-w-[220px] overflow-y-auto overflow-x-hidden border border-gold-4 bg-hex-black shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
          >
            {groups.map((g) => (
              <Item key={g.id} icon={g.id === current ? <Check size={13} /> : null} label={<span className="truncate">{folderName(g)}</span>} disabled={g.id === current} onClick={() => onMove(g)} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface MenuAt {
  friend: Friend;
  x: number;
  y: number;
}

export function FriendMenu({ at, onClose }: { at: MenuAt | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const [noteFor, setNoteFor] = useState<Friend | null>(null);
  const [note, setNote] = useState("");
  const [removeFor, setRemoveFor] = useState<Friend | null>(null);
  const [block, setBlock] = useState(false);
  const [reportFor, setReportFor] = useState<Friend | null>(null);
  const [alsoReport, setAlsoReport] = useState(false);
  const chat = useChatReport((at?.friend ?? removeFor)?.id ?? null);
  const [colorAt, setColorAt] = useState<MenuAt | null>(null);
  const closeColor = useCallback(() => setColorAt(null), []);
  const [busy, setBusy] = useState(false);
  const { data: lobby } = useLcuQuery<unknown>("/lol-lobby/v2/lobby", { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const pop = useTransition(DURATION.micro);
  const { data: groups } = useLcuQuery<FriendGroup[]>("/lol-chat/v1/friend-groups", { refetchOn: ["/lol-chat/v1/friend-groups"] });
  // Folders of the player's own (and General): the ones the client groups by itself can't be moved into.
  const folders = (groups ?? []).filter((g) => !g.isMetaGroup).sort((a, b) => b.priority - a.priority);

  // Where the client puts it: its right edge just left of the cursor, its top a little under it.
  // Near an edge it stays inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    const EDGE = 6;
    setPos({
      left: wholePixel(Math.max(EDGE, Math.min(at.x - el.offsetWidth - 4, window.innerWidth - el.offsetWidth - EDGE))),
      top: wholePixel(Math.max(EDGE, Math.min(at.y + 10, window.innerHeight - el.offsetHeight - EDGE))),
    });
  }, [at]);

  useLayoutEffect(() => {
    if (!at) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
    };
  }, [at, onClose]);

  const f = at?.friend;
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };

  async function act(fn: () => Promise<unknown>, ok: string, fail: string, name: string) {
    setBusy(true);
    try {
      await fn();
      notify.success(ok, name);
      return true;
    } catch (e) {
      notify.error(fail, errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const { data: spectating } = useLcuQuery<SpectateConfig>("/lol-spectator/v1/spectate/config", { retry: false, keep: true });
  const { phase } = useGameflow();
  const noWatching = f ? whyNotSpectate(f, spectating, !lobby && (!phase || phase === "None")) : null;

  async function watch(friend: Friend) {
    try {
      const who = await lcu.get<{ privacy?: string }>(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(friend.puuid)}`).catch(() => null);
      if (who?.privacy === "PRIVATE") return notify.info(t("This player's profile is private, so their games can't be watched."));
      await lcu.post("/lol-spectator/v1/spectate/launch", spectateRequest(friend));
      notify.info(t("Opening the game to watch"), friend.gameName);
    } catch (e) {
      notify.error(t("Couldn't start spectating"), errorMessage(e));
    }
  }
  const watched = useFriendAlerts((s) => !!f && s.watched.includes(f.puuid));
  const canInvite = !!f && !!lobby && inLeague(f) && !f.lol?.gameStatus?.match(/inGame|championSelect|inQueue/);

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {at && f && (
            <motion.div
              ref={ref}
              key={f.id + at.x + at.y}
              role="menu"
              style={{ left: pos.left, top: pos.top }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: DURATION.micro * 0.7 } }}
              transition={pop}
              onContextMenu={(e) => e.preventDefault()}
              className="fixed z-[150] w-max min-w-[127px] origin-top-left border border-gold-4 bg-hex-black shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
            >
              {canInvite && (
                <Item
                  icon={<MaskIcon name="party-invite" />}
                  label={t("Invite to Game")}
                  onClick={run(() => void act(() => lcu.post("/lol-lobby/v2/lobby/invitations", [{ toSummonerId: f.summonerId }]), t("Invite sent"), t("Invite failed"), riotId(f)))}
                />
              )}
              <Item icon={<MaskIcon name="message" />} label={t("Send Message")} onClick={run(() => void openChatWith(f.id))} />
              {noWatching !== null && <Item icon={<MaskIcon name="spectate" />} label={t("Spectate")} disabled={!!noWatching} hint={noWatching} onClick={run(() => void watch(f))} />}
              <Item
                icon={<MaskIcon name="profile" />}
                label={t("View Profile")}
                onClick={run(() => {
                  // The player's profile Overview, as the client opens it.
                  void openProfile({ puuid: f.puuid, riotId: riotId(f) });
                })}
              />
              <Item icon={<UserSearch size={15} />} label={t("Open in Profile Analysis")} onClick={run(() => openInAnalysis({ puuid: f.puuid, gameName: f.gameName, tagLine: f.gameTag }))} />
              <Item
                icon={watched ? <BellOff size={15} /> : <Bell size={15} />}
                label={watched ? t("Stop alerts for this friend") : t("Notify me when available")}
                onClick={run(() => toggleFriendAlert(f))}
              />
              <Item icon={<Palette size={15} />} label={t("Row color")} onClick={run(() => setColorAt(at))} />
              {whereIs(f) !== "offline" && (
                <Item
                  icon={<Laugh size={15} />}
                  label={t("Prank")}
                  onClick={run(() => {
                    // One is running: its friend stays chosen beside the Stop button.
                    if (!useTrolls.getState().run) setSessionValue("trolls.friend", f.puuid);
                    openPanel("trolls");
                  })}
                />
              )}
              <Item icon={<MaskIcon name="gift" />} label={t("Gift")} disabled onClick={onClose} />
              <Item
                icon={<MaskIcon name="add-note" />}
                label={f.note ? t("Edit Note") : t("Add Note")}
                onClick={run(() => {
                  setNote(f.note ?? "");
                  setNoteFor(f);
                })}
              />
              {folders.length > 1 && (
                <MoveItem
                  groups={folders}
                  current={f.groupId}
                  onMove={(g) => {
                    onClose();
                    void act(() => lcu.put(friendPath(f), { ...f, groupId: g.id }), t("Moved to {folder}", { folder: folderName(g) }), t("Could not move the friend"), riotId(f));
                  }}
                />
              )}
              <Item
                icon={<MaskIcon name="block" />}
                label={t("Remove/Block Friend")}
                danger
                onClick={run(() => {
                  setBlock(false);
                  setAlsoReport(false);
                  setRemoveFor(f);
                })}
              />
              {chat.offered && (
                <Item icon={<MaskIcon name="report" />} label={t("Report")} danger disabled={chat.state !== "ready"} hint={chatReportHint(chat.state)} onClick={run(() => setReportFor(f))} />
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      <ChatReportDialog player={reportFor} onClose={() => setReportFor(null)} />
      <FriendColorPicker at={colorAt} onClose={closeColor} />
      <ConfirmDialog
        open={noteFor !== null}
        title={noteFor ? t("Note for {name}", { name: riotId(noteFor) }) : ""}
        name={noteFor ? riotId(noteFor) : undefined}
        confirmLabel={t("Save")}
        busy={busy}
        onCancel={() => setNoteFor(null)}
        onConfirm={() => {
          if (!noteFor) return;
          const text = note.trim();
          void act(() => lcu.put(friendPath(noteFor), { note: text }), text ? t("Note saved") : t("Note removed"), t("Could not save the note"), riotId(noteFor)).then(
            (ok) => ok && setNoteFor(null),
          );
        }}
      >
        <input className="lol-input" maxLength={200} value={note} autoFocus onChange={(e) => setNote(e.target.value)} placeholder={t("Note")} />
      </ConfirmDialog>
      <ConfirmDialog
        open={removeFor !== null}
        title={removeFor ? t("Remove {name}?", { name: riotId(removeFor) }) : ""}
        name={removeFor ? riotId(removeFor) : undefined}
        confirmLabel={block ? t("Remove and block") : t("Remove")}
        danger
        busy={busy}
        onCancel={() => setRemoveFor(null)}
        onConfirm={() => {
          const r = removeFor;
          if (!r) return;
          void act(
            async () => {
              await lcu.del(friendPath(r));
              if (block) await lcu.post("/lol-chat/v1/blocked-players", { puuid: r.puuid, summonerId: r.summonerId, gameName: r.gameName, gameTag: r.gameTag });
              // As in the client: a report that fails doesn't undo the rest, but it is said.
              if (alsoReport && chat.state === "ready") await sendChatReport(r.puuid).catch((e) => notify.error(t("Failed to submit report."), errorMessage(e)));
            },
            block ? t("Removed and blocked") : t("Friend removed"),
            t("Could not remove friend"),
            riotId(r),
          ).then((ok) => ok && setRemoveFor(null));
        }}
      >
        <p className="mb-3 text-[13px] text-grey-1">{t("They are taken off your friend list. You can add them again later.")}</p>
        <div className="mx-auto w-fit text-left">
        <Checkbox checked={block} onChange={setBlock} label={t("Also block: they can't message you or invite you")} />
        {chat.offered && chat.state === "ready" && (
          <div className="mt-[10px]">
            <Checkbox checked={alsoReport} onChange={setAlsoReport} label={t("Also report player")} />
          </div>
        )}
        </div>
      </ConfirmDialog>
    </>
  );
}
