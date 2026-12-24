// The lobby's chat, built as the client's own (rcp-fe-lol-social lol-social-chat-room, type
// "lobby"): the room's whole history over the box, scrollable at any time. Clicking into it, or
// Enter, grows it to 225px on a dark backing; leaving it puts it back at its newest line.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChatInput } from "@/components/ChatInput";
import { ChatText } from "@/components/ChatText";
import { EmojiButton } from "@/components/EmojiButton";
import { EASE } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { SYSTEM_LINES, chatLineKind } from "@/lib/lobbyChat";
import type { Lobby, LobbyMember } from "@/lib/types";
import { t } from "@/i18n";
import { useRoomChat, type Message } from "../champselect/BottomBar";
import { samePlayer, senderIds } from "../champselect/mutes";

/** The longest line the client's lobby chat takes. */
const MAX_LENGTH = 200;

/** Someone no longer in the lobby: the client still knows their name. */
function FoundName({ puuid, children }: { puuid: string; children: (name: string) => ReactNode }) {
  const { data } = useLcuQuery<{ gameName?: string }>(puuid ? `/lol-summoner/v2/summoners/puuid/${encodeURIComponent(puuid)}` : null, { retry: false });
  return <>{children(data?.gameName ?? "")}</>;
}

export function LobbyChat({ lobby, nameOf }: { lobby: Lobby; nameOf: (m: LobbyMember) => string | undefined }) {
  const { me, path, messages, text, setText, send, quiet } = useRoomChat({
    pick: (c) => (!!lobby.chatRoomId && c.id.startsWith(lobby.chatRoomId)) || c.type === "customGame",
  });
  const lines = useMemo(() => messages.filter((m) => chatLineKind(m) !== null), [messages]);
  const [focused, setFocused] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // The log runs bottom up (flex-col-reverse), so scrollTop 0 is the newest line and the browser
  // itself holds it in place while the box changes height or lines come in.
  const toEnd = () => {
    if (log.current) log.current.scrollTop = 0;
  };
  // Your own message brings you back to the end; someone else's leaves you where you are reading.
  const last = lines[lines.length - 1];
  const mineLast = !!last && last.fromId === me?.id && chatLineKind(last) === "chat";
  useLayoutEffect(() => {
    if (mineLast) toEnd();
  }, [last?.id, mineLast]);
  // Enter goes to the chat when nothing else has the keyboard, as in the client.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || (document.activeElement && document.activeElement !== document.body)) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function named(m: Message, show: (name: string) => ReactNode): ReactNode {
    const member = lobby.members.find((x) => samePlayer(x, senderIds(m)));
    const name = m.fromId === me?.id ? me?.gameName : member && nameOf(member);
    return name || !m.fromPuuid ? show(name ?? "") : <FoundName puuid={m.fromPuuid}>{show}</FoundName>;
  }

  function line(m: Message): ReactNode {
    const kind = chatLineKind(m);
    if (kind === "chat") {
      const mine = m.fromId === me?.id;
      return (
        <span className={mine ? "text-[#a09b8c]" : undefined}>
          {named(m, (name) => name && <span className={mine ? "text-[#16cae5]" : "text-[#a09b8c]"}>{name}: </span>)}
          <ChatText text={m.body} />
        </span>
      );
    }
    if (kind === "room") return <span className="text-[#5b5a56]">{named(m, (name) => name && t(SYSTEM_LINES[m.body]!, { name }))}</span>;
    return <span className={kind === "celebration" ? "text-[#fabe0a]" : "text-[#5b5a56]"}>{m.body}</span>;
  }

  return (
    <div
      className={`absolute bottom-[18px] left-[34px] z-20 flex w-[322px] flex-col border transition-[height,background-color,border-color] duration-200 ease-out ${
        focused ? "h-[227px] border-[#1e282d] bg-hex-black/95" : "h-[116px] border-transparent"
      }`}
      // At rest it shows four whole lines under the banners' tips; the fade is over in the space
      // above them, so no line is cut in half.
      style={focused ? undefined : { WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 6px)" }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setFocused(false);
        toEnd();
      }}
    >
      <div
        ref={log}
        tabIndex={-1}
        // A click goes to the box; text that was selected stays selected, to copy.
        onMouseUp={() => !window.getSelection()?.toString() && input.current?.focus()}
        className="client-chat-log flex min-h-0 flex-1 select-text flex-col-reverse overflow-y-auto overflow-x-hidden bg-gradient-to-b from-transparent to-hex-black pb-[7px] pl-[10px] pt-[5px] text-[12px] leading-[16px] tracking-[0.05em] text-gold-1 outline-none [scrollbar-gutter:stable]"
      >
        <div className="flex shrink-0 flex-col">
          <AnimatePresence initial={false}>
            {lines.map((m) => (
              // Only a fade: a rise would move the log past its end for a moment.
              <motion.div
                key={m.id}
                initial={quiet.has(m.id) ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2, ease: EASE }}
                className="m-px shrink-0 whitespace-pre-wrap break-words"
              >
                {line(m)}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
      <span aria-hidden className={`pointer-events-none absolute inset-0 shadow-[inset_0_15px_15px_-8px_rgba(0,0,0,.75)] transition-opacity duration-200 ${focused ? "opacity-100" : "opacity-0"}`} />
      <div data-chat-box className="relative mt-px shrink-0">
        <ChatInput
          ref={input}
          value={text}
          onText={setText}
          onSend={() => void send()}
          onEscape={() => input.current?.blur()}
          maxLength={MAX_LENGTH}
          disabled={!path}
          aria-label={t("Type here...")}
          placeholder={t("Type here...")}
          className="client-chat-box relative max-h-[96px] min-h-[32px] rounded-[1px] border border-[#3e3501] bg-hex-black text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]"
          pad="pl-[10px] pr-[34px] py-[6px]"
          inputClassName="client-chat-input"
        />
        <EmojiButton input={input} value={text} onText={setText} max={MAX_LENGTH} disabled={!path} className="absolute bottom-[4px] right-[6px]" />
      </div>
    </div>
  );
}
