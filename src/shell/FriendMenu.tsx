// The client's right-click menu on a friend, in its order: Invite to Game,
// Send Message, Spectate, View Profile, Gift, Add Note, Remove/Block, Report. Hexcore adds
// "Open in Profile Analysis", "Notify me when available", "Row color" and "Prank" after View Profile.
// What doesn't apply now (inviting someone offline, watching someone not in a game) isn't
// listed, as in the client; sizes and icons are the client's (.context-menu in its UI kit).
// Gift needs the client's own store screen: dimmed. Report sends the chat with them to Riot, once they have written to you
// (features/report/DirectReport.tsx); like the client, it is only listed where Riot has it on.
//
// Motion: the menu fades in left of and a little under the cursor, as the client's does, and
// keeps inside the window.

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, Laugh, Palette, UserSearch } from "lucide-react";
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
import type { Friend } from "@/lib/types";
import { openChatWith } from "@/stores/chat";
import { notify } from "@/stores/notifications";
import { useFriendAlerts } from "@/stores/friendAlerts";
import { openPanel } from "@/stores/panel";
import { setSessionValue } from "@/stores/sessionState";
import { useTrolls } from "@/stores/trolls";
import { whereIs } from "@/lib/trolls";
import { toggleFriendAlert } from "./friends";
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

function Item({ icon, label, danger, disabled, hint, onClick }: { icon: ReactNode; label: string; danger?: boolean; disabled?: boolean; /** Why it is dimmed, shown on resting on it. */ hint?: string; onClick: () => void }) {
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
