// The client's chat window: docked at the bottom right, against the social
// column. Conversations on the left, the open one on the right with its
// messages and "Type here…". Messages come and go through the client.
//
// The top edge drags to make the window taller or shorter (kept). The gear
// has the client's menu: Clear history, Show date lines, Mute.
//
// Motion: the window rises in and sinks out, the conversation switches with a
// fade, new messages slide up, the gear menu pops.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, BellOff, Minus, Settings, User, UserPlus, X } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { Checkbox, ConfirmDialog, GameImage } from "@/components/ui";
import { ChatInput } from "@/components/ChatInput";
import { ChatText } from "@/components/ChatText";
import { EmojiButton } from "@/components/EmojiButton";
import { DURATION, EASE, FadeSwitch, useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { sendChat, settleSent, usePendingChat, useSentLines } from "@/stores/pendingChat";
import { profileIconUrl } from "@/lib/assets";
import { isBigEmoji } from "@/lib/chatEmotes";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import type { Friend, Lobby } from "@/lib/types";
import { countedUnread, newestFirst } from "@/lib/chatNews";
import { isPlaying } from "@/lib/gamePhase";
import { openProfile } from "@/lib/openProfile";
import { useGameflow } from "@/hooks/useGameflow";
import { CHAT_MIN_H, useChat, useChatDrafts, useChatPrefs } from "@/stores/chat";
import { useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { ChatReportDialog, chatReportHint, useChatReport, type ChatPlayer } from "@/features/report/DirectReport";
import { localeTag, t } from "@/i18n";
import { canBeInvited, statusText } from "./friends";
import { useActivity } from "./PlayerHoverCard";
import { presenceOf } from "./presence";

export interface Conversation {
  id: string;
  type: string;
  gameName?: string;
  gameTag?: string;
  name?: string;
  unreadMessageCount?: number;
  isMuted?: boolean;
  lastMessage?: ChatMessage | null;
}

export interface ChatMessage {
  id: string;
  body: string;
  fromId: string;
  timestamp: string;
  type: string;
}

const CONVERSATIONS = "/lol-chat/v1/conversations";

const LINK = /(https?:\/\/[^\s<>"]+)/g;

/** A message with its web addresses as links, as in the client; they open in the browser. */
function MessageText({ text }: { text: string }) {
  return text.split(LINK).map((part, i) => (i % 2 ? <ChatLink key={i} url={part} /> : <ChatText key={i} text={part} />));
}

/** A link someone sent: asks first, unless the warning is off (Settings › Chat & Friends). */
function ChatLink({ url }: { url: string }) {
  const [asking, setAsking] = useState(false);
  const visit = () => void openUrl(url).catch(() => undefined);
  async function click() {
    const prefs = await lcu.get<{ data?: { linkClickWarningEnabled?: boolean } | null }>("/lol-settings/v2/account/LCUPreferences/lol-chat").catch(() => null);
    if (prefs?.data?.linkClickWarningEnabled ?? true) setAsking(true);
    else visit();
  }
  return (
    <>
      <button type="button" title={url} onClick={() => void click()} className="break-all text-left text-teal-3 underline transition-colors duration-150 hover:text-[rgb(var(--cool-lit))]">
        {url}
      </button>
      <ConfirmDialog
        open={asking}
        title={t("Open this link?")}
        confirmLabel={t("Open")}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          visit();
        }}
      >
        <span className="block break-all text-gold-1">{url}</span>
        <span className="mt-2 block">{t("Links in chat can lead to harmful sites. Open it only if you trust who sent it.")}</span>
      </ConfirmDialog>
    </>
  );
}

const messagesPath = (id: string) => `${CONVERSATIONS}/${encodeURIComponent(id)}/messages`;

/** One-to-one chats with players; lobby, champion select and club rooms are left out. */
export function useConversations() {
  const { data } = useLcuQuery<Conversation[]>(CONVERSATIONS, { refetchOn: [CONVERSATIONS], retry: false });
  return useMemo(() => (data ?? []).filter((c) => c.type === "chat"), [data]);
}

/** Unread messages over all one-to-one chats, the one being read not counted. */
export function useUnreadCount(): number {
  const convs = useConversations();
  const open = useChat((s) => s.open);
  const active = useChat((s) => s.active);
  return convs.reduce((n, c) => n + (open && c.id === active ? 0 : countedUnread(c)), 0);
}

const dayKey = (iso: string) => new Date(iso).toDateString();

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const diff = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (diff === 0) return t("Today");
  if (diff === 1) return t("Yesterday");
  if (diff < 7) return d.toLocaleDateString(localeTag(), { weekday: "long" });
  return d.toLocaleDateString(localeTag());
}

/** In the list: the time today, else the day. */
function shortTime(iso: string): string {
  const d = new Date(iso);
  const diff = Math.round((new Date(new Date().toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (diff <= 0) return d.toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(localeTag(), diff < 7 ? { weekday: "short" } : { day: "numeric", month: "short" });
}

/** Whom a chat is with; its id starts with their PUUID. */
const chatPlayer = (c: Conversation, f?: Friend) => ({ gameName: c.gameName || f?.gameName, tagLine: c.gameTag || f?.gameTag, puuid: f?.puuid ?? c.id.split("@")[0] });

function ConversationRow({ c, friend, active, onClick, onClose }: { c: Conversation; friend?: Friend; active: boolean; onClick: () => void; onClose: () => void }) {
  const unread = active ? 0 : countedUnread(c);
  const row = useRef<HTMLDivElement>(null);
  // Chosen from the friend list, it can stand far down.
  useEffect(() => {
    if (active) row.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const presence = friend ? presenceOf(friend) : "offline";
  return (
    <div
      ref={row}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onContextMenu={playerMenu(chatPlayer(c, friend))}
      onKeyDown={(e) => e.key === "Enter" && onClick()}
      className={`group relative flex h-[60px] cursor-pointer items-center gap-[10px] border-l-[3px] pl-[14px] pr-2 transition-colors duration-150 ${
        active ? "border-gold-3 bg-grey-4" : "border-transparent hover:bg-grey-4/60"
      }`}
    >
      <div className="relative shrink-0">
        <GameImage src={friend ? profileIconUrl(friend.icon) : null} alt="" className="h-[32px] w-[32px] rounded-full border border-gold-5 bg-hex-black" />
        <span className={`presence-${presence} absolute -bottom-[1px] -right-[1px]`}>
          <span className="presence-dot block h-[9px] w-[9px] border-2 border-hex-black" />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-[5px]">
          <span className={`min-w-0 flex-1 truncate text-[14px] ${active ? "text-gold-1" : "text-gold-soft"}`}>{c.gameName || c.name || friend?.gameName}</span>
          {c.isMuted && <BellOff size={11} aria-label={t("Muted")} className="shrink-0 self-center text-grey-2" />}
          {c.lastMessage && <span className="shrink-0 text-[11px] tabular-nums text-grey-2">{shortTime(c.lastMessage.timestamp)}</span>}
        </div>
        <div className="truncate text-[12px] text-grey-2"><ChatText text={c.lastMessage?.body ?? ""} /></div>
      </div>
      {unread > 0 ? (
        <span className="flex h-[16px] min-w-[16px] items-center justify-center bg-gold-3 px-1 text-[10px] font-bold text-hex-black">{unread > 99 ? "99+" : unread}</span>
      ) : (
        <button
          type="button"
          aria-label={t("Close")}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="text-grey-2 opacity-0 transition-opacity duration-150 hover:text-gold-1 group-hover:opacity-100"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}

function Messages({ id, myId }: { id: string; myId: string | undefined }) {
  const path = messagesPath(id);
  // Chat is live: a message shows as soon as the client has it (no gathering of events).
  const { data } = useLcuQuery<ChatMessage[]>(path, { refetchOn: [CONVERSATIONS], retry: false, debounce: 30 });
  const ids = useMemo(() => new Set((data ?? []).map((m) => m.id)), [data]);
  useEffect(() => settleSent(path, ids), [path, ids]);
  // What you sent shows at once, as your own bubble, until the client's list holds it.
  const sent = useSentLines(path, ids);
  const quiet = usePendingChat((s) => s.shown);
  // Only what people wrote: system lines ("joined_room"…) are hidden, as in the client.
  const list = useMemo(
    () => [
      ...(data ?? []).filter((m) => m.type === "chat"),
      ...sent.map((l): ChatMessage => ({ id: l.key, body: l.body, fromId: myId ?? "", timestamp: l.timestamp, type: "chat" })),
    ],
    [data, sent, myId],
  );
  const scroller = useRef<HTMLDivElement>(null);
  // The first batch is history: it appears without sliding in.
  const seen = useRef<Set<string> | null>(null);
  if (data && !seen.current) seen.current = new Set(data.map((m) => m.id));
  const slide = useTransition(DURATION.fade);

  const dateLines = useChatPrefs((s) => s.dateLines);

  // Down to the newest message, unless older ones are being read; your own always shows.
  const atEnd = useRef(true);
  const shownCount = useRef(0);
  /** Something new came under what is being read. */
  const [behind, setBehind] = useState(false);
  const mineLast = list[list.length - 1]?.fromId === myId;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (atEnd.current || mineLast) el.scrollTop = el.scrollHeight;
    else if (list.length > shownCount.current) setBehind(true);
    shownCount.current = list.length;
    // Only when a line comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);
  // The text box growing a line takes it from here: the newest message stays in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let height = el.clientHeight;
    const ro = new ResizeObserver(() => {
      const lost = height - el.clientHeight;
      height = el.clientHeight;
      if (lost > 0) el.scrollTop += lost;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let prevDay = "";
  let prevFrom = "";
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        if (atEnd.current) setBehind(false);
      }}
      className="min-h-0 flex-1 overflow-y-auto px-3 py-2"
    >
      {/* The client's reminder at the top of every conversation. */}
      <p className="mb-2 text-[12px] leading-[16px] text-grey-2">{t("Remember: Riot employees will never ask for your password or account details.")}</p>
      {list.map((m) => {
        const day = dayKey(m.timestamp);
        const divider = day !== prevDay;
        prevDay = day;
        const mine = m.fromId === myId;
        // The first message of a run gets the bubble's tail, as in the client.
        const first = divider || m.fromId !== prevFrom;
        prevFrom = m.fromId;
        const fresh = !seen.current?.has(m.id) && !quiet.has(m.id);
        return (
          <div key={m.id}>
            {divider && dateLines && (
              <div className="my-2 flex items-center gap-2 text-[11px] text-grey-2">
                <span>{dayLabel(m.timestamp)}</span>
                <span className="h-px flex-1 bg-hex-line" />
              </div>
            )}
            <motion.div
              initial={fresh ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={slide}
              className={`flex ${first ? "mt-[10px]" : "mt-[4px]"} ${m.type === "system" ? "justify-center" : mine ? "justify-end pr-[6px]" : "justify-start pl-[6px]"}`}
            >
              {m.type === "system" ? (
                <span className="text-[11px] italic text-grey-2">{m.body}</span>
              ) : (
                <span
                  title={new Date(m.timestamp).toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" })}
                  className={`relative max-w-[80%] select-text whitespace-pre-wrap break-words rounded-[4px] px-[10px] py-[6px] ${isBigEmoji(m.body) ? "text-[26px] leading-[36px]" : "text-[14px] leading-[18px]"} ${
                    mine ? "bg-gold-4 text-gold-1" : "bg-grey-4 text-gold-1"
                  } ${first ? (mine ? "rounded-tr-none" : "rounded-tl-none") : ""}`}
                >
                  {first && (
                    // Two pixels of it lie under the bubble, or the zoom leaves a seam between them.
                    <svg viewBox="0 0 8 6" aria-hidden className={`absolute top-0 h-[6px] w-[8px] ${mine ? "-right-[6px] fill-gold-4" : "-left-[6px] -scale-x-100 fill-grey-4"}`}>
                      <path d="M0 0h8L2 6H0z" />
                    </svg>
                  )}
                  <MessageText text={m.body} />
                </span>
              )}
            </motion.div>
          </div>
        );
      })}
    </div>
    <AnimatePresence>
      {behind && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={slide} className="absolute inset-x-0 bottom-[8px] flex justify-center">
          <button
            type="button"
            onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })}
            className="flex h-[26px] items-center gap-[6px] border border-gold-4 bg-hex-black px-[12px] text-[12px] text-gold-1 shadow-[0_4px_14px_rgba(0,0,0,0.7)] transition-colors duration-150 hover:border-gold-2"
          >
            <ArrowDown size={13} /> {t("New message")}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
    </div>
  );
}

/** How long after a chat opens the client's hidden chat may still take the cursor, in ms. */
const RETURN_MS = 2000;

/** The longest message the client takes. */
const MAX_LENGTH = 1000;

function Composer({ id }: { id: string }) {
  // Each chat keeps what is written in it, also while another is open.
  const text = useChatDrafts((s) => s.texts[id] ?? "");
  const setText = useCallback((v: string | ((now: string) => string)) => useChatDrafts.getState().write(id, v), [id]);
  const input = useRef<HTMLTextAreaElement>(null);
  // preventScroll: focusing while the window rises made the whole page jump up and back.
  const asked = useChat((s) => s.asked);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    // Inside the client, its own chat (hidden under Hexcore) follows the conversation and takes the
    // cursor a moment later: the cursor comes back, for as long as that can take.
    const until = performance.now() + RETURN_MS;
    let timer = 0;
    const back = () => {
      if (performance.now() > until) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        input.current?.blur();
        input.current?.focus({ preventScroll: true });
      });
    };
    window.addEventListener("blur", back);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", back);
    };
  }, [id, asked]);
  async function send() {
    const body = text.trim();
    if (!body) return;
    // The box empties and the bubble shows at once; the client is told in the background.
    setText("");
    input.current?.focus({ preventScroll: true });
    try {
      await sendChat(messagesPath(id), body, "chat");
    } catch (err) {
      setText((now) => now || body);
      notify.error(t("Message not sent"), errorMessage(err));
    }
  }
  return (
    <div data-chat-box className="relative shrink-0 p-[1px]">
      <ChatInput
        ref={input}
        value={text}
        onText={setText}
        onSend={() => void send()}
        maxLength={MAX_LENGTH}
        placeholder={t("Type here…")}
        className="relative max-h-[108px] min-h-[36px] text-[14px] leading-[18px] text-grey-1"
        pad="pl-[11px] pr-[38px] py-[8px]"
        inputClassName="!border-hex-line !bg-hex-black transition-colors duration-150 focus:!border-gold-4"
      />
      <EmojiButton input={input} value={text} onText={setText} max={MAX_LENGTH} className="absolute bottom-[7px] right-[8px]" />
    </div>
  );
}

/** The gear's menu in the chat header: Clear history, Show date lines, Mute. */
function ChatSettings({ conv }: { conv: Conversation }) {
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pop = useTransition(DURATION.micro);
  const { dateLines, setDateLines } = useChatPrefs();
  const [muted, setMuted] = useState(!!conv.isMuted);
  useEffect(() => setMuted(!!conv.isMuted), [conv.isMuted]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  async function mute(v: boolean) {
    setMuted(v);
    try {
      await lcu.put(`${CONVERSATIONS}/${encodeURIComponent(conv.id)}`, { ...conv, isMuted: v });
    } catch (e) {
      setMuted(!v);
      notify.error(t("Could not change the setting"), errorMessage(e));
    }
  }
  async function clear() {
    setBusy(true);
    try {
      await lcu.del(messagesPath(conv.id));
      setClearing(false);
    } catch (e) {
      notify.error(t("Could not clear the history"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("Chat settings")}
        title={t("Chat settings")}
        className={`flex h-6 w-6 items-center justify-center transition-colors hover:text-gold-1 ${open ? "text-gold-1" : "text-grey-1"}`}
      >
        <Settings size={15} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={pop}
            className="absolute right-0 top-[30px] z-[150] w-[232px] border border-gold-5 bg-hex-black py-[6px] shadow-[0_8px_24px_rgba(0,0,0,0.7)]"
          >
            <button
              type="button"
              onClick={() => (setOpen(false), setClearing(true))}
              className="block w-full px-[14px] py-[7px] text-left text-[13px] font-bold text-gold-soft transition-colors hover:bg-grey-4 hover:text-gold-1"
            >
              {t("Clear history")}
            </button>
            <div className="px-[14px] py-[7px]">
              <Checkbox checked={dateLines} onChange={setDateLines} label={t("Show date lines")} />
            </div>
            <div className="px-[14px] py-[7px]">
              <Checkbox checked={muted} onChange={(v) => void mute(v)} label={t("Mute")} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ConfirmDialog open={clearing} title={t("Clear history")} confirmLabel={t("Clear")} danger busy={busy} onConfirm={() => void clear()} onCancel={() => setClearing(false)}>
        {t("The messages of this conversation are cleared. This cannot be undone.")}
      </ConfirmDialog>
    </div>
  );
}

const REPORT_MASK = "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default/report-mask.svg) center / contain no-repeat";

/** The client's report button in the chat's header: red once this player is reported. */
function ChatReportButton({ id, player }: { id: string; player: ChatPlayer }) {
  const { offered, state } = useChatReport(id);
  const [asking, setAsking] = useState<ChatPlayer | null>(null);
  const hint = chatReportHint(state);
  if (!offered) return null;
  return (
    <>
      <button
        type="button"
        data-sound="none"
        aria-label={hint}
        aria-disabled={state !== "ready"}
        title={hint}
        onClick={() => state === "ready" && setAsking(player)}
        className={`flex h-6 w-6 items-center justify-center transition-colors duration-150 ${
          state === "ready" ? "text-grey-1 hover:text-[#ff2345]" : state === "reported" ? "cursor-default text-[#ff657d] opacity-55" : "cursor-default text-grey-2 opacity-55"
        }`}
      >
        <span aria-hidden className="h-[15px] w-[15px] bg-current" style={{ mask: REPORT_MASK, WebkitMask: REPORT_MASK }} />
      </button>
      <ChatReportDialog player={asking} onClose={() => setAsking(null)} />
    </>
  );
}

/** What the friend is doing now, in the header. */
function Doing({ f }: { f: Friend }) {
  const { text } = useActivity(f);
  const presence = presenceOf(f);
  // Another game, or only the Riot Client: the friend list's words for it.
  const elsewhere = presence !== "offline" && f.productName !== "League of Legends";
  return <div className={`presence-${presence} truncate text-[12px]`}>{elsewhere || presence === "offline" || presence === "mobile" ? statusText(f) : text}</div>;
}

/** Their profile, and an invite while you are in a lobby they can come to. */
function FriendTools({ f }: { f: Friend }) {
  const { data: lobby } = useLcuQuery<Lobby>("/lol-lobby/v2/lobby", { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const { phase } = useGameflow();
  const [sent, setSent] = useState(false);
  useEffect(() => setSent(false), [f.id, lobby?.partyId]);
  const there = lobby?.members?.some((m) => m.summonerId === f.summonerId);
  const invite = !!lobby && lobby.localMember?.allowedInviteOthers !== false && !there && canBeInvited(f);
  const btn = "flex h-6 w-6 items-center justify-center text-grey-1 transition-colors enabled:hover:text-gold-1 disabled:opacity-50";
  async function ask() {
    setSent(true);
    try {
      await lcu.post("/lol-lobby/v2/lobby/invitations", [{ toSummonerId: f.summonerId }]);
      notify.success(t("Invite sent"), f.gameName);
    } catch (e) {
      setSent(false);
      notify.error(t("Invite failed"), errorMessage(e));
    }
  }
  return (
    <>
      {invite && (
        <button type="button" className={btn} disabled={sent} onClick={() => void ask()} aria-label={t("Invite to Game")} title={sent ? t("Invite sent") : t("Invite to Game")}>
          <UserPlus size={15} />
        </button>
      )}
      {/* A profile opens as a page: not over a draft. */}
      {!isPlaying(phase) && (
        <button type="button" className={btn} onClick={() => void openProfile({ puuid: f.puuid, riotId: `${f.gameName}#${f.gameTag}` })} aria-label={t("View Profile")} title={t("View Profile")}>
          <User size={15} />
        </button>
      )}
    </>
  );
}

export function ChatWindow() {
  // Messages arrive as events under the conversations path (also subscribed by default in Rust).
  useEffect(() => {
    if (isTauri()) void subscribe([CONVERSATIONS]).catch(() => undefined);
  }, []);
  const { open, ids, active, hide, select, drop } = useChat();
  const convs = useConversations();
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  const { data: me } = useLcuQuery<{ id: string }>("/lol-chat/v1/me", { refetchOn: ["/lol-chat/v1/me"] });
  const byId = useMemo(() => new Map((friends ?? []).map((f) => [f.id, f])), [friends]);
  const rise = useTransition(DURATION.modal);
  const { height, setHeight } = useChatPrefs();
  const win = useRef<HTMLDivElement>(null);

  // Dragging the top edge: taller up to the column's height, never under CHAT_MIN_H.
  function startResize(e: ReactPointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startH = height;
    const room = win.current?.parentElement?.clientHeight ?? 700;
    const zoom = startH / (win.current?.getBoundingClientRect().height || startH);
    const move = (ev: PointerEvent) => setHeight(Math.round(Math.max(CHAT_MIN_H, Math.min(room - 8, startH + (startY - ev.clientY) * zoom))));
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  /** Chats closed here, with the last message they had then. */
  const [closed, setClosed] = useState<ReadonlyMap<string, string>>(new Map());
  // The window lists the chats opened in it, then the client's other conversations with messages.
  const list = useMemo(() => {
    const known = new Map(convs.map((c) => [c.id, c]));
    const shown = ids.map((id) => known.get(id) ?? ({ id, type: "chat", gameName: byId.get(id)?.gameName } as Conversation));
    for (const c of convs) if (((c.unreadMessageCount ?? 0) > 0 || c.lastMessage) && !ids.includes(c.id) && closed.get(c.id) !== (c.lastMessage?.id ?? "")) shown.push(c);
    return newestFirst(shown);
  }, [convs, ids, byId, closed]);
  // The chat button opens the window with no chat picked: the newest one shows.
  const current = list.find((c) => c.id === active) ?? list[0] ?? null;
  const friend = current ? byId.get(current.id) : undefined;

  // Reading a chat tells the client, which clears its unread count. The window closed, no chat is being
  // read, and the client is told that too: it took every later message of that friend for read.
  const connected = useIsConnected();
  useEffect(() => {
    if (!connected) return;
    const said = open && current ? lcu.put(`${CONVERSATIONS}/active`, { id: current.id }) : lcu.del(`${CONVERSATIONS}/active`);
    void said.catch(() => undefined);
  }, [connected, open, current?.id]);

  /** Closes a chat as the client's X does: off the list, there and here, until something new is written. */
  function close(c: Conversation) {
    setClosed((m) => new Map(m).set(c.id, c.lastMessage?.id ?? ""));
    drop(c.id);
    void lcu.del(`${CONVERSATIONS}/${encodeURIComponent(c.id)}`).catch(() => undefined);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("[role=dialog]") && hide();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hide]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="chat"
          data-sound="social"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: DURATION.modal * 0.7, ease: EASE } }}
          transition={rise}
          ref={win}
          style={{ height }}
          className="absolute bottom-0 right-0 z-30 flex max-h-[calc(100%-90px)] w-[548px] border-l border-t border-hex-line bg-hex-black/[0.97] shadow-[0_-8px_30px_rgba(0,0,0,0.6)]"
        >
          <div
            onPointerDown={startResize}
            title={t("Drag to resize")}
            className="absolute -top-[3px] left-0 right-0 z-10 h-[6px] cursor-ns-resize transition-colors duration-150 hover:bg-gold-4/40"
          />
          <div className="w-[200px] shrink-0 overflow-y-auto border-r border-hex-line">
            {list.map((c) => (
              <ConversationRow key={c.id} c={c} friend={byId.get(c.id)} active={c.id === current?.id} onClick={() => select(c.id)} onClose={() => close(c)} />
            ))}
          </div>
          {current ? (
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex h-[52px] shrink-0 items-center gap-[10px] border-b border-hex-line pl-3 pr-2">
                <GameImage src={friend ? profileIconUrl(friend.icon) : null} alt="" className="h-[30px] w-[30px] shrink-0 rounded-full border border-gold-5 bg-hex-black" />
                <div className="min-w-0 flex-1" onContextMenu={playerMenu(chatPlayer(current, friend))}>
                  <div className="truncate text-[15px] text-gold-1">
                    {current.gameName || friend?.gameName}
                    <span className="ml-[5px] text-[12px] text-grey-2">#{current.gameTag || friend?.gameTag}</span>
                  </div>
                  {friend && <Doing f={friend} />}
                </div>
                {friend && <FriendTools f={friend} />}
                <button type="button" data-sound="none" onClick={hide} aria-label={t("Minimize")} title={t("Minimize")} className="flex h-6 w-6 items-center justify-center text-grey-1 transition-colors hover:text-gold-1">
                  <Minus size={15} />
                </button>
                <ChatReportButton
                  id={current.id}
                  player={{ puuid: current.id.split("@")[0] ?? "", gameName: current.gameName || friend?.gameName || "", gameTag: current.gameTag || friend?.gameTag || "", summonerId: friend?.summonerId }}
                />
                <ChatSettings conv={current} />
              </div>
              <FadeSwitch id={current.id} className="flex min-h-0 flex-1 flex-col">
                <Messages id={current.id} myId={me?.id} />
                <Composer id={current.id} />
              </FadeSwitch>
            </div>
          ) : (
            // No chats yet: the window still opens, with how to start one.
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex h-[52px] shrink-0 items-center justify-end border-b border-hex-line pr-2">
                <button type="button" data-sound="none" onClick={hide} aria-label={t("Minimize")} title={t("Minimize")} className="flex h-6 w-6 items-center justify-center text-grey-1 transition-colors hover:text-gold-1">
                  <Minus size={15} />
                </button>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center gap-[6px] px-6 text-center">
                <span className="font-display text-[12px] font-bold uppercase tracking-[0.08em] text-grey-1">{t("No conversations")}</span>
                <span className="text-[12px] text-grey-2">{t("Click a friend in the social column to start a chat.")}</span>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
