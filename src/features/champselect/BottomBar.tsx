// The client's bottom bar: champion select chat on the left; in the middle the rune buttons,
// the rune page, the two summoner spells; on the right Quit (Hexcore's dodge where the client
// has no Quit button), then Hexcore's own buttons: its tools and the way back to the app.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DoorOpen, PenLine, Send, Sparkles, Users, Wand2 } from "lucide-react";
import { ChatInput } from "@/components/ChatInput";
import { MorphSource, useMorph } from "@/components/MorphDialog";
import { GameImage, Select, Spinner } from "@/components/ui";
import { EASE, Pop } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { modeHasRunes } from "@/lib/champSelectLogic";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { applyBestRunes, setCurrentPage, type RunePage } from "@/lib/runes";
import type { ChampSelectPlayer } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useChat } from "@/stores/chat";
import { withNotices, type ChatNotice, type MessageSender, type Mutes } from "./mutes";
import { ChatWindow, useUnreadCount } from "@/shell/ChatWindow";
import { SOCIAL_W } from "@/shell/metrics";
import { BarButton, SocialPanel } from "@/shell/SocialPanel";
import { sendChat, settleSent, usePendingChat, useSentLines } from "@/stores/pendingChat";
import { localeTag, t } from "@/i18n";
import { RuneEditDialog } from "../client-tools/RuneEditDialog";
import { VoiceButton, VoicePanel } from "../voice/VoicePanel";
import type { ChampSelectCalls } from "./model";

interface SpellInfo {
  id: number;
  name: string;
  iconPath?: string;
  gameModes: string[];
}

const APP_PAGE = "Hexcore";

export function useSpellIcons() {
  const { data } = useGameData<SpellInfo[]>("summoner-spells.json");
  const byId = useMemo(() => new Map((data ?? []).map((s) => [s.id, s])), [data]);
  return { all: data ?? [], byId, icon: (id?: number) => (id ? lcuAssetUrl(byId.get(id)?.iconPath) ?? undefined : undefined) };
}

export function BottomBar({
  me,
  championId,
  queueId,
  gameMode,
  mapId,
  laneOpponentId,
  calls,
  sample,
  quitLabel,
  onQuit,
  toolsOpen,
  onTools,
  senderName,
  mutes,
}: {
  me: ChampSelectPlayer | undefined;
  championId: number;
  queueId?: number;
  gameMode?: string;
  mapId?: number;
  laneOpponentId?: number;
  calls: ChampSelectCalls;
  sample: boolean;
  quitLabel: string;
  onQuit: () => void;
  toolsOpen: boolean;
  onTools: () => void;
  /** A chat message's sender, from champion select's players. */
  senderName: (m: MessageSender) => string;
  mutes: Mutes;
}) {
  const chatOpen = useChat((s) => s.open);
  const unread = useUnreadCount();
  const [friendsOpen, setFriendsOpen] = useState(false);
  const friendsBox = useRef<HTMLDivElement>(null);
  const friendsButton = useRef<HTMLSpanElement>(null);
  // The friends list closes on a click outside it. Its own button toggles it, and its menus and
  // dialogs (drawn in layers of their own, outside the list) leave it open.
  useEffect(() => {
    if (!friendsOpen) return;
    const close = (e: MouseEvent) => {
      const el = e.target as Element;
      if (friendsBox.current?.contains(el) || friendsButton.current?.contains(el) || el.closest?.(".fixed, [role=dialog]")) return;
      setFriendsOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [friendsOpen]);
  return (
    <>
      <RoomChat sample={sample} senderName={senderName} hides={mutes.hides} notices={mutes.notices} pick={(c) => c.type === "championSelect"} className="absolute left-[24px] top-[540px] h-[152px] w-[316px] justify-end" />
      <span aria-hidden className="absolute left-[352px] top-[683px] h-px w-[52px] bg-[#3c3c41]" />
      {me && <Loadout me={me} championId={championId} queueId={queueId} gameMode={gameMode} mapId={mapId} laneOpponentId={laneOpponentId} calls={calls} sample={sample} />}
      <span aria-hidden className="absolute left-[890px] top-[683px] h-px w-[60px] bg-[#3c3c41]" />
      <button type="button" onClick={onQuit} className="lol-btn absolute left-[970px] top-[664px] h-[37px] w-[124px] justify-center">
        {quitLabel === t("Quit") ? null : <DoorOpen size={13} />}
        {quitLabel}
      </button>
      {/* The client's corner: chat, voice and the friends list (so you can talk to friends during
          the draft), with Hexcore's tools first. */}
      <div className="absolute right-[22px] top-[666px] flex h-[32px] items-center gap-[2px]">
        <BarButton label={t("Hexcore tools")} active={toolsOpen} onClick={onTools} count={0}>
          <Sparkles size={15} />
        </BarButton>
        <BarButton label={t("Chat")} active={chatOpen} onClick={() => useChat.getState().toggle()} count={unread} sprite="chat_button" />
        <VoiceButton />
        <span ref={friendsButton}>
          <BarButton label={t("Friends")} active={friendsOpen} onClick={() => setFriendsOpen((o) => !o)} count={0}>
            <Users size={15} />
          </BarButton>
        </span>
      </div>
      {/* The friends list rises above its button, the chat window beside it. */}
      <AnimatePresence>
        {friendsOpen && (
          <motion.div
            ref={friendsBox}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="absolute bottom-[62px] right-[22px] top-[70px] flex overflow-hidden border border-[#785a28] bg-[#010a13]/[0.97] shadow-[0_8px_30px_rgba(0,0,0,0.7)]"
          >
            <SocialPanel draft />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute bottom-[62px] top-0 w-[548px] [&>*]:pointer-events-auto" style={{ right: friendsOpen ? 22 + SOCIAL_W + 10 : 22 }}>
        <ChatWindow />
        <VoicePanel />
      </div>
    </>
  );
}

/** Rune buttons, the rune page, and the summoner spells (each opens the spell list above it). */
function Loadout({ me, championId, queueId, gameMode, mapId, laneOpponentId, calls, sample }: { me: ChampSelectPlayer; championId: number; queueId?: number; gameMode?: string; mapId?: number; laneOpponentId?: number; calls: ChampSelectCalls; sample: boolean }) {
  const spells = useSpellIcons();
  const hasRunes = modeHasRunes(queueId, gameMode, mapId);
  const { data: pages, refetch } = useLcuQuery<RunePage[]>(hasRunes ? "/lol-perks/v1/pages" : null, { refetchOn: ["/lol-perks/v1/pages", "/lol-perks/v1/currentpage"] });
  const [chosen, setChosen] = useState<number | null>(null);
  const current = (pages ?? []).find((p) => (chosen !== null ? p.id === chosen : p.current));
  const [busy, setBusy] = useState<string | null>(null);
  const [slot, setSlot] = useState<1 | 2 | null>(null);
  const morph = useMorph();
  const mode = (gameMode || "CLASSIC").toUpperCase();
  const choices = useMemo(() => spells.all.filter((s) => s.id > 0 && s.name && s.gameModes.includes(mode)).sort((a, b) => a.name.localeCompare(b.name, localeTag())), [spells.all, mode]);
  const s1 = me.spell1Id ?? 0;
  const s2 = me.spell2Id ?? 0;

  async function run(key: string, fn: () => Promise<unknown>, fail: string) {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify.error(fail, errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  const pick = (which: 1 | 2, id: number) => {
    setSlot(null);
    const other = which === 1 ? s2 : s1;
    // The spell already in the other slot swaps places, as in the client.
    const next = which === 1 ? { spell1Id: id, spell2Id: other === id ? s1 : s2 } : { spell1Id: other === id ? s2 : s1, spell2Id: id };
    void run(`spell${which}`, () => calls.selection(next), t("Could not change summoner spells"));
  };
  const recommend = () =>
    run(
      "runes",
      async () => {
        const res = await applyBestRunes(championId, { position: me.assignedPosition?.toUpperCase() ?? "", mapId: mapId ?? 11, pageName: APP_PAGE, opponentId: laneOpponentId });
        setChosen(null);
        await refetch();
        notify.success(res.opponentId ? t("Runes set against your lane opponent") : t("Recommended runes applied"));
      },
      t("Could not apply runes"),
    );

  // The spell list closes on a click outside it.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!slot) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setSlot(null);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [slot]);

  return (
    <>
      {hasRunes && !sample && (
        <RuneEditDialog
          morph={morph}
          pages={pages ?? []}
          currentPage={current}
          onSaved={() => {
            setChosen(null);
            void refetch();
          }}
        />
      )}
      {hasRunes && (
        <>
          <RoundButton className="left-[401px]" label={t("Recommended runes")} disabled={!championId || !!busy || sample} onClick={() => void recommend()}>
            {busy === "runes" ? <Spinner size={12} /> : <Wand2 size={14} />}
          </RoundButton>
          <MorphSource morph={morph} className="absolute left-[443px] top-[668px]" frameClassName="rounded-full">
            <RoundButton className="static" label={t("Edit runes")} disabled={!pages || sample} onClick={morph.show}>
              <PenLine size={14} />
            </RoundButton>
          </MorphSource>
          <Select
            className="absolute left-[484px] top-[664px] w-[192px]"
            buttonClassName="!h-[37px]"
            value={current ? String(current.id) : ""}
            placeholder={sample ? t("Rune page") : undefined}
            onChange={(v) => {
              setChosen(Number(v));
              void run(
                "page",
                async () => {
                  await setCurrentPage(Number(v));
                  await refetch();
                },
                t("Could not change the rune page"),
              );
            }}
            options={(pages ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
          />
        </>
      )}
      <div ref={box} className={`absolute top-[664px] flex gap-[10px] ${hasRunes ? "left-[688px]" : "left-[594px]"}`}>
        {([1, 2] as const).map((n) => {
          const id = n === 1 ? s1 : s2;
          const sp = spells.byId.get(id);
          return (
            <button
              key={n}
              type="button"
              title={sp?.name ?? t("Choose a spell")}
              onClick={() => setSlot(slot === n ? null : n)}
              className={`relative h-[37px] w-[37px] overflow-hidden border transition-colors duration-200 ${slot === n ? "border-[#f0e6d2]" : "border-[#785a28] hover:border-[#c8aa6e]"}`}
            >
              {spells.icon(id) && <GameImage src={spells.icon(id)!} alt="" className="h-full w-full" />}
              {busy === `spell${n}` && (
                <span className="absolute inset-0 flex items-center justify-center bg-[#010a13]/70">
                  <Spinner size={12} />
                </span>
              )}
            </button>
          );
        })}
        <Pop show={slot !== null} className="absolute bottom-[46px] left-[-103px] z-[150]">
          <div className="grid w-max grid-cols-6 gap-[6px] border border-[#785a28] bg-[#010a13]/95 p-[10px] shadow-[0_0_24px_rgba(0,0,0,.6)]">
            {choices.map((sp) => {
              const on = (slot === 1 ? s1 : s2) === sp.id;
              return (
                <button key={sp.id} type="button" title={sp.name} onClick={() => slot && pick(slot, sp.id)} className={`h-[40px] w-[40px] overflow-hidden border transition-transform duration-150 hover:scale-105 ${on ? "border-[#f0e6d2]" : "border-[#3c3c41]"}`}>
                  {sp.iconPath && <GameImage src={lcuAssetUrl(sp.iconPath)!} alt="" className="h-full w-full" />}
                </button>
              );
            })}
          </div>
        </Pop>
      </div>
    </>
  );
}

function RoundButton({ className, label, disabled, onClick, children }: { className: string; label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`${className.includes("static") ? "" : "absolute top-[668px]"} ${className} flex h-[29px] w-[29px] items-center justify-center rounded-full border border-[#785a28] bg-[#1e2328] text-[#cdbe91] transition-colors duration-200 hover:border-[#c8aa6e] hover:text-[#f0e6d2] disabled:opacity-40`}
    >
      {children}
    </button>
  );
}

export interface Conversation {
  id: string;
  type: string;
}
export interface Message extends MessageSender {
  id: string;
  body: string;
  fromId: string;
  type: string;
  timestamp?: string;
}

const NO_NOTICES: ChatNotice[] = [];

/** A room's messages (the ones you just sent included) and its text box. `pick` finds the room. */
export function useRoomChat({ sample = false, pick }: { sample?: boolean; pick: (c: Conversation) => boolean }) {
  const { data: convs } = useLcuQuery<Conversation[]>(sample ? null : "/lol-chat/v1/conversations", { refetchOn: ["/lol-chat/v1/conversations"], retry: false });
  const room = (convs ?? []).find(pick);
  const path = room ? `/lol-chat/v1/conversations/${encodeURIComponent(room.id)}/messages` : null;
  // Chat is live: a message shows as soon as the client has it (no gathering of events).
  const { data: messages } = useLcuQuery<Message[]>(path, { refetchOn: ["/lol-chat/v1/conversations"], retry: false, debounce: 30 });
  const { data: me } = useLcuQuery<{ id: string; gameName?: string }>("/lol-chat/v1/me");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const ids = useMemo(() => new Set((messages ?? []).map((m) => m.id)), [messages]);
  useEffect(() => settleSent(path, ids), [path, ids]);
  // What you sent shows at once, as your own line, until the client's list holds it.
  const sent = useSentLines(path, ids);
  const meId = me?.id ?? "";
  const all = useMemo(
    () => [...(messages ?? []), ...sent.map((l): Message => ({ id: l.key, body: l.body, fromId: meId, type: "groupchat", timestamp: l.timestamp }))],
    // `sent` is a new list on every render; its lines change only when their keys do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, sent.map((l) => l.key).join(), meId],
  );
  const quiet = usePendingChat((s) => s.shown);

  async function send() {
    const body = text.trim();
    if (!body || !path) return;
    // The box empties and the line shows at once; the client is told in the background.
    setText("");
    setSending(true);
    try {
      await sendChat(path, body, "groupchat");
    } catch (e) {
      setText((now) => now || body);
      notify.error(t("Could not send the message"), errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return { me, path, messages: all, text, setText, sending, send, quiet };
}

/**
 * A group room's chat (champion select, the end of game; the lobby has LobbyChat.tsx): the last lines over the
 * client's input box. `pick` finds the room among the client's conversations.
 */
export function RoomChat({
  sample = false,
  senderName,
  pick,
  className,
  prompt,
  lead,
  notes = [],
  hides,
  notices = NO_NOTICES,
  log,
}: {
  sample?: boolean;
  senderName: (m: Message) => string;
  pick: (c: Conversation) => boolean;
  className: string;
  /** Drawn in place of the placeholder while the box is empty and not focused (rich prompts). */
  prompt?: ReactNode;
  /** Shown before the box (the end-of-game screen's chat icon); told whether the chat is in use. */
  lead?: (open: boolean) => ReactNode;
  /** Lines the app adds under the messages (the end-of-game screen's grades). */
  notes?: string[];
  /** Messages left out (muted players). */
  hides?: (m: Message) => boolean;
  /** Lines the app adds between the messages, by their time. */
  notices?: ChatNotice[];
  /**
   * The log's height at rest and while the chat is in use. With it, the log grows upward on a
   * click or Enter and shows the room's history, as the end-of-game chat does in the client.
   */
  log?: { rest: number; open: number };
}) {
  const { me, path, messages, text, setText, sending, send, quiet } = useRoomChat({ sample, pick });
  const [focused, setFocused] = useState(false);
  const open = !!log && focused;
  // Only a log put away cuts its messages to one line. Set on the log itself: AnimatePresence
  // can keep drawing its lines as they were.
  const wrap = open || !log;
  const written = messages.filter((m) => (m.type === "groupchat" || m.type === "chat") && !hides?.(m));
  // A log put away shows only the app's own lines, as the client's does ("Click or Enter to view").
  const lines = log && !open ? [] : withNotices(written, notices).slice(log ? -60 : -7);
  // The log runs bottom up (flex-col-reverse): scrollTop 0 is the newest line, at any height.
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [lines.length, notes.length, open]);

  return (
    <div
      className={`flex flex-col ${className}`}
      // In use while focus is anywhere inside (the box, or the log being scrolled).
      onFocus={() => setFocused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocused(false)}
    >
      <div
        ref={scroller}
        tabIndex={log ? -1 : undefined}
        // A click on the open log keeps the box focused, so typing goes on where it was.
        onMouseDown={(e) => open && e.target === e.currentTarget && (e.preventDefault(), input.current?.focus())}
        className={`flex flex-col-reverse pb-[6px] text-[12px] leading-[16px] outline-none ${wrap ? "select-text [&>div>div]:whitespace-pre-wrap [&>div>div]:break-words" : "[&>div>div]:truncate"} ${
          log
            ? `transition-[height,background-color,border-color] duration-200 ease-out ${open ? "pointer-events-auto overflow-y-auto border border-b-0 border-[#463714] bg-[#010a13]/[0.97] px-[8px] backdrop-blur-[2px] pt-[6px] [scrollbar-gutter:stable]" : "overflow-hidden border border-transparent"}`
            : "h-[118px] overflow-hidden"
        }`}
        style={
          log
            ? { height: open ? log.open : log.rest, WebkitMaskImage: open ? undefined : "linear-gradient(180deg,transparent 0,#000 35%)" }
            : { WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 35%)" }
        }
      >
        <div className="flex shrink-0 flex-col">
        <AnimatePresence initial={false}>
          {lines.map((m) => "key" in m ? (
            <motion.div key={m.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE }} className="shrink-0 text-[#fabe0a]">
              {m.body}
            </motion.div>
          ) : (
            <motion.div key={m.id} initial={quiet.has(m.id) ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE }} className="shrink-0 text-[#a09b8c]">
              {(() => {
                const who = m.fromId === me?.id ? (me?.gameName ?? "") : senderName(m);
                return who ? <span className={m.fromId === me?.id ? "text-[#c8aa6e]" : "text-[#cdbe91]"}>{who}: </span> : null;
              })()}
              <span className="text-[#f0e6d2]">{m.body}</span>
            </motion.div>
          ))}
          {notes.map((n) => (
            <motion.div key={n} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE }} className="shrink-0 text-[#fabe0a]">
              {n}
            </motion.div>
          ))}
        </AnimatePresence>
        </div>
      </div>
      <label className={`relative flex min-h-[34px] shrink-0 items-center border bg-[#010a13]/85 px-[10px] ${lead ? "border-[#785a28] focus-within:border-[#c8aa6e]" : "border-[#463714] focus-within:border-[#785a28]"}`}>
        {lead?.(open)}
        <span className="relative flex min-w-0 flex-1 items-center">
          {prompt && !text && (
            <span aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 flex items-center transition-opacity duration-150 ${focused ? "opacity-0" : "opacity-100"}`}>
              {prompt}
            </span>
          )}
          <ChatInput
            ref={input}
            value={text}
            onText={setText}
            onSend={() => void send()}
            // Esc puts the chat away again.
            onEscape={() => log && input.current?.blur()}
            // A sample's log still opens (to see it); there is nothing to send to.
            disabled={!path && !(sample && log)}
            readOnly={!path}
            placeholder={prompt ? undefined : path ? t("Type a message…") : sample ? t("Chat (not in the sample)") : ""}
            className="relative -ml-[4px] max-h-[96px] min-h-[32px] min-w-0 flex-1 text-[12px] leading-[16px] text-[#f0e6d2]"
            pad="px-[3px] py-[7px]"
          />
        </span>
        {text.trim() && (
          <button type="button" onClick={() => void send()} aria-label={t("Send")} className="text-[#c8aa6e] hover:text-[#f0e6d2]">
            {sending ? <Spinner size={11} /> : <Send size={13} />}
          </button>
        )}
      </label>
    </div>
  );
}
