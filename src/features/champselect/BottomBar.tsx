// The client's bottom bar: champion select chat on the left; in the middle the rune buttons,
// the rune page, the two summoner spells; on the right Quit (Hexcore's dodge where the client
// has no Quit button), then Hexcore's own buttons: its tools and the way back to the app.
import { playSound, playSpellSound } from "@/lib/sounds";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DoorOpen, PenLine, Send, Sparkles, Users } from "lucide-react";
import { ChatInput } from "@/components/ChatInput";
import { ChatText } from "@/components/ChatText";
import { EmojiButton } from "@/components/EmojiButton";
import { GameImage, Select, Spinner } from "@/components/ui";
import { EASE } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { modeHasRunes } from "@/lib/champSelectLogic";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { markRunesByHand, setCurrentPage, type RunePage } from "@/lib/runes";
import type { ChampSelectPlayer } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useChat } from "@/stores/chat";
import { withNotices, type ChatNotice, type MessageSender, type Mutes } from "./mutes";
import { ChatWindow, useUnreadCount } from "@/shell/ChatWindow";
import { DRAFT_FRIENDS_W } from "@/shell/metrics";
import { BarButton } from "@/shell/BarButton";
import { SocialPanel } from "@/shell/SocialPanel";
import { sendChat, settleSent, usePendingChat, useSentLines } from "@/stores/pendingChat";
import { SYSTEM_LINES, chatLineKind } from "@/lib/lobbyChat";
import { localeTag, t } from "@/i18n";
import { VoiceButton, VoicePanel } from "../voice/VoicePanel";
import type { ChampSelectCalls } from "./model";
import { Cosmetics } from "./Cosmetics";
import { RuneWindow, type RuneTab } from "./RuneWindow";
import { SmiteNote } from "./SmiteNote";
import { SpellPicker } from "./SpellPicker";
import { SpellTip, type SpellInfo } from "./SpellTip";

export function useSpellIcons() {
  const { data } = useGameData<SpellInfo[]>("summoner-spells.json");
  const byId = useMemo(() => new Map((data ?? []).map((s) => [s.id, s])), [data]);
  return { all: data ?? [], byId };
}

export function BottomBar({
  me,
  championId,
  queueId,
  gameMode,
  mapId,
  laneOpponentId,
  allies,
  enemies,
  calls,
  sample,
  quitLabel,
  onQuit,
  watching,
  toolsOpen,
  onTools,
  senderName,
  mutes,
  notices,
  ready,
  planning,
}: {
  me: ChampSelectPlayer | undefined;
  championId: number;
  queueId?: number;
  gameMode?: string;
  mapId?: number;
  laneOpponentId?: number;
  /** Champions of both teams seen so far, for the runes. */
  allies: number[];
  enemies: number[];
  calls: ChampSelectCalls;
  sample: boolean;
  quitLabel: string;
  onQuit: () => void;
  toolsOpen: boolean;
  onTools: () => void;
  /** Someone else's champion select: its chat isn't yours. */
  watching?: boolean;
  /** A chat message's sender, from champion select's players. */
  senderName: (m: MessageSender) => string;
  mutes: Mutes;
  /** The app's own lines in the chat: mutes and reports. */
  notices: ChatNotice[];
  /** Your champion is locked in and the game isn't starting yet: ward skin and emotes can change. */
  ready: boolean;
  /** Planning, with the opening map gone. */
  planning: boolean;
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
      {!watching && <RoomChat sample={sample} senderName={senderName} hides={mutes.hides} notices={notices} pick={(c) => c.type === "championSelect"} log={CHAT_LOG} className="pointer-events-none absolute bottom-[28px] left-[24px] z-10 w-[320px] [&>label]:pointer-events-auto" />}
      <span aria-hidden className="absolute left-[352px] top-[683px] h-px w-[52px] bg-grey-3" />
      {me && <Loadout me={me} championId={championId} queueId={queueId} gameMode={gameMode} mapId={mapId} laneOpponentId={laneOpponentId} allies={allies} enemies={enemies} calls={calls} sample={sample} ready={ready} planning={planning} />}
      <span aria-hidden className="absolute left-[886px] top-[683px] h-px w-[52px] bg-grey-3" />
      {/* The client's corner: chat, voice and the friends list (so you can talk to friends during
          the draft), with Hexcore's tools first. As high as the rest of the bar. */}
      <div className="absolute right-[22px] top-[664px] flex h-[37px] items-center gap-[2px]">
        <button type="button" onClick={onQuit} className="lol-btn mr-[8px] h-[37px] w-[124px] justify-center">
          {quitLabel === t("Quit") ? null : <DoorOpen size={13} />}
          {quitLabel}
        </button>
        <BarButton tall label={t("Hexcore tools")} active={toolsOpen} onClick={onTools} count={0}>
          <Sparkles size={15} />
        </BarButton>
        <BarButton tall label={t("Chat")} active={chatOpen} onClick={() => useChat.getState().toggle()} count={unread} sprite="chat_button" />
        <VoiceButton tall />
        <span ref={friendsButton}>
          <BarButton tall label={t("Friends")} active={friendsOpen} onClick={() => setFriendsOpen((o) => !o)} count={0}>
            <Users size={15} />
          </BarButton>
        </span>
      </div>
      {/* The friends list rises above its button, the chat window beside it. */}
      <AnimatePresence>
        {friendsOpen && (
          <motion.div
            ref={friendsBox}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="absolute bottom-[64px] right-[22px] z-20 flex max-h-[580px] overflow-hidden border border-gold-4 bg-hex-black shadow-[0_8px_30px_rgba(0,0,0,0.7)]"
          >
            <SocialPanel draft />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute bottom-[64px] top-0 z-20 w-[548px] [&>*]:pointer-events-auto" style={{ right: friendsOpen ? 22 + DRAFT_FRIENDS_W + 10 : 22 }}>
        <ChatWindow />
        <VoicePanel />
      </div>
    </>
  );
}

/** The draft chat: its last two lines while put away, so your team's summary shows above them; open, over it. */
const CHAT_LOG = { rest: 38, open: 153, lines: 2 };

/** Rune buttons, the rune page, and the summoner spells (each opens the spell list above it). */
function Loadout({ me, championId, queueId, gameMode, mapId, laneOpponentId, allies, enemies, calls, sample, ready, planning }: { me: ChampSelectPlayer; ready: boolean; planning: boolean; championId: number; queueId?: number; gameMode?: string; mapId?: number; laneOpponentId?: number; allies: number[]; enemies: number[]; calls: ChampSelectCalls; sample: boolean }) {
  const spells = useSpellIcons();
  const hasRunes = modeHasRunes(queueId, gameMode, mapId);
  const { data: pages, refetch } = useLcuQuery<RunePage[]>(hasRunes ? "/lol-perks/v1/pages" : null, { refetchOn: ["/lol-perks/v1/pages", "/lol-perks/v1/currentpage"] });
  const [chosen, setChosen] = useState<number | null>(null);
  const current = (pages ?? []).find((p) => (chosen !== null ? p.id === chosen : p.current));
  const [busy, setBusy] = useState<string | null>(null);
  const [slot, setSlot] = useState<1 | 2 | null>(null);
  // The rune window stays on its tab while it closes.
  const [runes, setRunes] = useState<RuneTab | null>(null);
  const [runeTab, setRuneTab] = useState<RuneTab>("recommended");
  const openRunes = (tab: RuneTab) => {
    setRuneTab(tab);
    setRunes(tab);
  };
  // Runes set by themselves aren't changed by hand (the rune window says so and turns it off).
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
    if (id !== (which === 1 ? s1 : s2)) playSpellSound(id);
    const other = which === 1 ? s2 : s1;
    // The spell already in the other slot swaps places, as in the client.
    const next = which === 1 ? { spell1Id: id, spell2Id: other === id ? s1 : s2 } : { spell1Id: other === id ? s2 : s1, spell2Id: id };
    void run(`spell${which}`, () => calls.selection(next), t("Could not change summoner spells"));
  };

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
      {hasRunes && (
        <>
          <RuneWindow
            open={runes !== null}
            tab={runeTab}
            onTab={openRunes}
            onClose={() => setRunes(null)}
            championId={championId}
            target={{ position: me.assignedPosition?.toUpperCase() ?? "", mapId: mapId ?? 11, opponentId: laneOpponentId, allies, enemies }}
            pages={pages ?? []}
            current={current}
            refetch={() => {
              setChosen(null);
              return refetch();
            }}
            spellById={spells.byId}
            spellAllowed={(id) => choices.some((c) => c.id === id)}
            onSpells={(spell1Id, spell2Id) => calls.selection({ spell1Id, spell2Id })}
            sample={sample}
          />
          <RoundButton className="left-[401px]" label={championId ? t("Recommended runes") : t("Please select or lock in a champion to view.")} disabled={!championId} onClick={() => openRunes("recommended")}>
            <img src={RUNE_ICON} alt="" className="h-[15px] w-[15px] object-contain" />
          </RoundButton>
          <RoundButton className="left-[443px]" label={t("Edit runes")} disabled={!pages && !sample} onClick={() => openRunes("editor")}>
            <PenLine size={14} />
          </RoundButton>
          <Select
            className="absolute left-[484px] top-[664px] w-[192px]"
            buttonClassName="!h-[37px]"
            value={current ? String(current.id) : ""}
            placeholder={sample ? t("Rune page") : undefined}
            onChange={(v) => {
              setChosen(Number(v));
              // Yours now: auto runes leaves this champion alone.
              markRunesByHand(championId);
              void run(
                "page",
                async () => {
                  try {
                    await setCurrentPage(Number(v));
                    await refetch();
                  } finally {
                    // The client's own answer counts from here on: pages change without this list too.
                    setChosen(null);
                  }
                },
                t("Could not change the rune page"),
              );
            }}
            options={(pages ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
          />
        </>
      )}
      <div ref={box} data-sound="none" className={`absolute top-[664px] flex gap-[10px] ${hasRunes ? "left-[688px]" : "left-[594px]"}`}>
        {([1, 2] as const).map((n) => {
          const id = n === 1 ? s1 : s2;
          const sp = spells.byId.get(id);
          return (
            <SpellTip key={n} spell={slot === null ? sp : undefined}>
            <button
              type="button"
              data-spell-slot={n}
              aria-label={sp?.name ?? t("Choose a spell")}
              onMouseEnter={() => playSound("gridHover")}
              onClick={() => {
                // The open box only moves to the other slot, silently, as in the client.
                if (slot === null) playSound("spellsOpen");
                setSlot(slot === n ? null : n);
              }}
              className={`relative h-[37px] w-[37px] overflow-hidden border transition-colors duration-200 ${slot === n ? "border-gold-1" : "border-gold-4 hover:border-gold-2"}`}
            >
              {sp?.iconPath && <GameImage src={lcuAssetUrl(sp.iconPath)} alt="" className="h-full w-full" />}
              {busy === `spell${n}` && (
                <span className="absolute inset-0 flex items-center justify-center bg-hex-black/70">
                  <Spinner size={12} />
                </span>
              )}
            </button>
            </SpellTip>
          );
        })}
        <SmiteNote active={planning && !sample} />
        <SpellPicker slot={slot} spells={choices} current={slot === 2 ? s2 : s1} onPick={(id) => slot && pick(slot, id)} />
      </div>
      <Cosmetics left={hasRunes ? 791 : 697} mapId={mapId} ready={ready} sample={sample} />
    </>
  );
}

const RUNE_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default/images/perks/rune-recommender-icon.png";

function RoundButton({ className, label, disabled, onClick, children }: { className: string; label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`absolute top-[668px] ${className} flex h-[29px] w-[29px] items-center justify-center rounded-full border border-gold-4 bg-grey-4 text-gold-soft transition-colors duration-200 hover:border-gold-2 hover:text-gold-1 disabled:opacity-40`}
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
    // In a group room the client signs your lines with your id alone ("…"), elsewhere with the server too ("…@eu1.pvp.net").
    () => [...(messages ?? []).map((m) => (meId && m.fromId !== meId && m.fromId.split("@")[0] === meId.split("@")[0] ? { ...m, fromId: meId } : m)), ...sent.map((l): Message => ({ id: l.key, body: l.body, fromId: meId, type: "groupchat", timestamp: l.timestamp }))],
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
  senderColour,
  pick,
  className,
  prompt,
  lead,
  notes = [],
  hides,
  notices = NO_NOTICES,
  arrivals,
  log,
}: {
  sample?: boolean;
  senderName: (m: Message) => string;
  /** The class of a sender's name; "" leaves the usual gold. */
  senderColour?: (m: Message) => string;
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
  /** Says who joined and left the room too, as the end-of-game chat does in the client. */
  arrivals?: boolean;
  /**
   * The log's height at rest and while the chat is in use. With it, the log grows upward on a
   * click or Enter and shows the room's history, as the end-of-game chat does in the client.
   */
  log?: { rest: number; open: number; /** Messages still shown while it is put away. */ lines?: number };
}) {
  const { me, path, messages, text, setText, sending, send, quiet } = useRoomChat({ sample, pick });
  const [focused, setFocused] = useState(false);
  const open = !!log && focused;
  // Only a log put away cuts its messages to one line. Set on the log itself: AnimatePresence
  // can keep drawing its lines as they were.
  const wrap = open || !log;
  const nameOf = (m: Message) => (m.fromId === me?.id ? (me?.gameName ?? "") : senderName(m));
  const written = messages.filter((m) => {
    const kind = chatLineKind(m);
    return (kind === "chat" || (!!arrivals && kind === "room" && !!nameOf(m))) && !hides?.(m);
  });
  // A log put away shows only the app's own lines, as the client's does ("Click or Enter to view"),
  // unless it keeps a few.
  const shown = !log ? 7 : open ? 60 : (log.lines ?? 0);
  const lines = shown ? withNotices(written, notices).slice(-shown) : [];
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
            ? `transition-[height,background-color,border-color] duration-200 ease-out ${open ? "pointer-events-auto overflow-y-auto border border-b-0 border-gold-5 bg-hex-black px-[8px] pt-[6px] [scrollbar-gutter:stable]" : "overflow-hidden border border-transparent"}`
            : "h-[118px] overflow-hidden"
        }`}
        style={
          log
            ? { height: open ? log.open : log.rest, WebkitMaskImage: open || log.lines ? undefined : "linear-gradient(180deg,transparent 0,#000 35%)" }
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
            <motion.div key={m.id} initial={quiet.has(m.id) ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE }} className="shrink-0 text-grey-1">
              {chatLineKind(m) === "room" ? (
                <span className="text-grey-2">{t(SYSTEM_LINES[m.body]!, { name: nameOf(m) })}</span>
              ) : (
                <>
                  {nameOf(m) && <span className={senderColour?.(m) || (m.fromId === me?.id ? "text-gold-2" : "text-gold-soft")}>{nameOf(m)}: </span>}
                  <span className="text-gold-1"><ChatText text={m.body} large="room" /></span>
                </>
              )}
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
      <label data-chat-box className={`relative flex min-h-[34px] shrink-0 items-center border bg-hex-black/85 px-[10px] ${lead ? "border-gold-4 focus-within:border-gold-2" : "border-gold-5 focus-within:border-gold-4"}`}>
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
            className="relative -ml-[4px] max-h-[96px] min-h-[32px] min-w-0 flex-1 text-[12px] leading-[16px] text-gold-1"
            pad="px-[3px] py-[7px]"
          />
        </span>
        <EmojiButton input={input} value={text} onText={setText} disabled={!path && !(sample && log)} />
        {/* Always there, dimmed with nothing to send: the emoji button beside it never moves. A box put
            away behind a prompt (the end-of-game chat) keeps its width for the prompt. */}
        {(!prompt || focused || !!text) && <button
          type="button"
          onClick={() => void send()}
          disabled={!text.trim() || !path}
          title={t("Send")}
          aria-label={t("Send")}
          className="-mr-[4px] ml-[6px] flex h-[24px] w-[24px] shrink-0 items-center justify-center text-gold-2 transition-[color,opacity] duration-150 enabled:hover:text-gold-1 disabled:opacity-30"
        >
          {sending ? <Spinner size={12} /> : <Send size={15} />}
        </button>}
      </label>
    </div>
  );
}
