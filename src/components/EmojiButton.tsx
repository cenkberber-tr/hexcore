// The emoji button of every chat box, and its picker: recently used, the game's emotes and the
// usual emoji, with a search. Hexcore's own; the client's chat has none.
//
// Picking puts it where the cursor is and the picker stays open for the next one. The text box
// keeps the keyboard, so Enter sends at once. The picker has one size whatever it shows.
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, Search, Smile } from "lucide-react";
import { DURATION, FadeSwitch, useTransition } from "./motion";
import { GameImage } from "./ui";
import { CHAT_EMOTES, EMOTE_GROUPS, emoteOf, type ChatEmote } from "@/lib/chatEmotes";
import { EMOJI_GROUPS, emojiOf, insertAt, searchEmoji, type Emoji } from "@/lib/emoji";
import { wholePixel } from "@/lib/wholePixel";
import { useEmojiRecent } from "@/stores/emojiRecent";
import { currentLang, t } from "@/i18n";

// Whole pixels at every window size (0.8, 1, 1.25).
const W = 320;
const H = 340;
const EDGE = 6;

/** Keeps the keyboard in the text box while the picker is clicked. */
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

function Cell({ name, onPick, onName, children }: { name: string; onPick: () => void; onName: (name: string) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-sound="social"
      aria-label={name}
      onMouseDown={keepFocus}
      onClick={onPick}
      onMouseEnter={() => onName(name)}
      onFocus={() => onName(name)}
      className="flex h-[36px] w-[36px] items-center justify-center text-[22px] leading-none outline-none transition-colors duration-150 hover:bg-grey-4 focus-visible:bg-grey-4"
    >
      {children}
    </button>
  );
}

const Heading = ({ children }: { children: ReactNode }) => (
  <div className="px-[2px] pb-[4px] pt-[8px] font-display text-[11px] font-bold uppercase tracking-[0.06em] text-grey-1">{children}</div>
);

function Picker({ onPick }: { onPick: (text: string) => void }) {
  // As it was when the picker opened, so nothing moves under the pointer while picking.
  const [recent] = useState(() => useEmojiRecent.getState().used.filter((x) => emoteOf(x) || emojiOf(x)));
  const [tab, setTab] = useState(recent.length ? "recent" : "faces");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const turkish = currentLang() === "tr";
  const found = query.trim() ? searchEmoji(query) : null;

  const emote = (e: ChatEmote) => (
    <Cell key={e.code} name={`:${e.code}:`} onPick={() => onPick(`:${e.code}:`)} onName={setName}>
      <GameImage src={e.url} alt="" className="h-[32px] w-[32px] !bg-transparent object-contain" />
    </Cell>
  );
  const emoji = (e: Emoji) => (
    <Cell key={e.char} name={turkish ? e.tr : e.en} onPick={() => onPick(e.char)} onName={setName}>
      {e.char}
    </Cell>
  );
  const grid = (children: ReactNode) => <div className="grid grid-cols-8">{children}</div>;

  const tabs: { id: string; label: string; icon: ReactNode }[] = [
    { id: "recent", label: t("Recently used"), icon: <Clock size={16} /> },
    { id: "emotes", label: t("Emotes"), icon: <GameImage src={CHAT_EMOTES.find((e) => e.code === "poro")!.url} alt="" className="h-[22px] w-[22px] !bg-transparent object-contain" /> },
    ...EMOJI_GROUPS.map((g) => ({ id: g.id, label: t(g.label), icon: g.icon })),
  ];
  const group = EMOJI_GROUPS.find((g) => g.id === tab);

  let body: ReactNode;
  if (found) {
    body =
      found.emotes.length + found.emoji.length === 0 ? (
        <p className="pt-[70px] text-center text-[12px] text-grey-1">{t("Nothing found")}</p>
      ) : (
        <>
          {found.emotes.length > 0 && <Heading>{t("Emotes")}</Heading>}
          {grid(found.emotes.map(emote))}
          {found.emoji.length > 0 && <Heading>{t("Emoji")}</Heading>}
          {grid(found.emoji.map(emoji))}
        </>
      );
  } else if (tab === "recent") {
    body = (
      <>
        <Heading>{t("Recently used")}</Heading>
        {recent.length ? (
          grid(
            recent.map((x) => {
              const e = emoteOf(x);
              return e ? emote(e) : emoji(emojiOf(x)!);
            }),
          )
        ) : (
          <p className="pt-[50px] text-center text-[12px] text-grey-1">{t("The ones you use show here.")}</p>
        )}
      </>
    );
  } else if (group) {
    body = (
      <>
        <Heading>{t(group.label)}</Heading>
        {grid(group.list.map(emoji))}
      </>
    );
  } else {
    body = (
      <>
        <p className="px-[2px] pt-[8px] text-[11px] leading-[15px] text-grey-1">{t("Hexcore users see the picture, everyone else sees its code.")}</p>
        {EMOTE_GROUPS.map((g) => (
          <Fragment key={g.id}>
            <Heading>{t(g.label)}</Heading>
            {grid(g.list.map(emote))}
          </Fragment>
        ))}
      </>
    );
  }

  return (
    <>
      <label className="mx-[10px] mt-[10px] flex h-[30px] shrink-0 items-center gap-[7px] border border-grey-3 bg-[#0a1428] px-[8px] text-grey-1 transition-colors duration-150 focus-within:border-gold-2">
        <Search size={13} className="shrink-0" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={40}
          spellCheck={false}
          placeholder={t("Search emoji")}
          aria-label={t("Search emoji")}
          className="min-w-0 flex-1 bg-transparent text-[12px] text-gold-1 outline-none placeholder:text-grey-2"
        />
      </label>
      <div role="tablist" className="mx-[10px] mt-[6px] flex h-[34px] shrink-0 border-b border-grey-4">
        {tabs.map((x) => {
          const on = !found && x.id === tab;
          return (
            <button
              key={x.id}
              type="button"
              role="tab"
              data-sound="social"
              aria-selected={on}
              aria-label={x.label}
              title={x.label}
              onMouseDown={keepFocus}
              onClick={() => (setQuery(""), setTab(x.id))}
              className={`flex flex-1 items-center justify-center border-b-2 text-[17px] leading-none transition-[border-color,opacity,color] duration-150 ${
                on ? "border-gold-2 text-gold-1" : "border-transparent text-grey-1 opacity-60 hover:text-gold-1 hover:opacity-100"
              }`}
            >
              {x.icon}
            </button>
          );
        })}
      </div>
      <div key={found ? "found" : tab} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pl-[10px] [scrollbar-gutter:stable]">
        <FadeSwitch id={found ? "found" : tab} className="pb-[8px]">
          {body}
        </FadeSwitch>
      </div>
      <div className="flex h-[28px] shrink-0 items-center border-t border-grey-4 px-[12px] text-[11px] text-grey-1">
        <span className="truncate">{name}</span>
      </div>
    </>
  );
}

export function EmojiButton({
  input,
  value,
  onText,
  max,
  disabled = false,
  className = "",
}: {
  /** The box it writes in. */
  input: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onText: (text: string) => void;
  /** The box's own limit. */
  max?: number;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cursor = useRef<number | null>(null);
  const pop = useTransition(DURATION.micro);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  // Over the chat box it belongs to (else the button), right edges in line, inside the window.
  useLayoutEffect(() => {
    const r = (button.current?.closest("[data-chat-box]") ?? button.current)?.getBoundingClientRect();
    if (!open || !r) return;
    setPos({
      left: wholePixel(Math.max(EDGE, Math.min(r.right - W, window.innerWidth - W - EDGE))),
      top: wholePixel(Math.max(EDGE, r.top - H - 8)),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const at = e.target as Node;
      if (!box.current?.contains(at) && !button.current?.contains(at)) close();
    };
    // Before the chat's own Escape, which would close the chat with it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
      input.current?.focus({ preventScroll: true });
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close, input]);

  // The cursor goes after what was put in, once the box holds it.
  useLayoutEffect(() => {
    if (cursor.current === null) return;
    input.current?.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  }, [value, input]);

  function pick(text: string) {
    const el = input.current;
    if (!el) return;
    // From the search too: the keyboard goes back to the box, so Enter sends.
    el.focus({ preventScroll: true });
    const next = insertAt(value, el.selectionStart, el.selectionEnd, text, max);
    if (!next) return;
    cursor.current = next.cursor;
    onText(next.value);
    useEmojiRecent.getState().use(text);
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        data-sound="social"
        disabled={disabled}
        aria-label={t("Emoji")}
        aria-expanded={open}
        title={t("Emoji")}
        onMouseDown={keepFocus}
        onClick={() => {
          input.current?.focus({ preventScroll: true });
          setOpen((o) => !o);
        }}
        className={`flex h-[24px] w-[24px] shrink-0 items-center justify-center transition-[color,opacity] duration-150 enabled:hover:text-gold-1 disabled:opacity-40 ${open ? "text-gold-2" : "text-grey-1"} ${className}`}
      >
        <Smile size={16} />
      </button>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={box}
              role="dialog"
              aria-label={t("Emoji")}
              data-emoji
              data-pop=""
              style={{ left: pos.left, top: pos.top, width: W, height: H, willChange: "opacity" }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: DURATION.micro * 0.7 } }}
              transition={pop}
              className="fixed z-[150] flex flex-col border border-gold-4 bg-hex-black shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
            >
              <Picker onPick={pick} />
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
