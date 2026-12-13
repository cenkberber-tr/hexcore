// The client's bottom bar: champion select chat on the left; in the middle the rune buttons,
// the rune page, the two summoner spells; on the right Quit (Hexcore's dodge where the client
// has no Quit button), then Hexcore's own buttons: its tools and the way back to the app.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeftToLine, DoorOpen, PenLine, Send, Sparkles, Wand2 } from "lucide-react";
import { MorphSource, useMorph } from "@/components/MorphDialog";
import { GameImage, Select, Spinner } from "@/components/ui";
import { EASE, Pop } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { modeHasRunes } from "@/lib/champSelectLogic";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { applyBestRunes, setCurrentPage, type RunePage } from "@/lib/runes";
import type { ChampSelectPlayer } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";
import { RuneEditDialog } from "../client-tools/RuneEditDialog";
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
  onLeave,
  senderName,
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
  onLeave: () => void;
  /** A chat message's sender, from champion select's players. */
  senderName: (m: { fromSummonerId?: number }) => string;
}) {
  return (
    <>
      <RoomChat sample={sample} senderName={senderName} pick={(c) => c.type === "championSelect"} className="absolute left-[24px] top-[540px] w-[316px]" />
      <span aria-hidden className="absolute left-[352px] top-[683px] h-px w-[52px] bg-[#3c3c41]" />
      {me && <Loadout me={me} championId={championId} queueId={queueId} gameMode={gameMode} mapId={mapId} laneOpponentId={laneOpponentId} calls={calls} sample={sample} />}
      <span aria-hidden className="absolute left-[890px] top-[683px] h-px w-[100px] bg-[#3c3c41]" />
      <button type="button" onClick={onQuit} className="lol-btn absolute left-[1010px] top-[664px] h-[37px] w-[124px] justify-center">
        {quitLabel === t("Quit") ? null : <DoorOpen size={13} />}
        {quitLabel}
      </button>
      <div className="absolute left-[1146px] top-[664px] flex h-[37px] border border-[#785a28] bg-[#1e2328]/90">
        <BarIcon label={t("Hexcore tools")} active={toolsOpen} onClick={onTools}>
          <Sparkles size={16} />
        </BarIcon>
        <span aria-hidden className="w-px bg-[#785a28]" />
        <BarIcon label={t("Back to Hexcore")} onClick={onLeave}>
          <ArrowLeftToLine size={16} />
        </BarIcon>
      </div>
    </>
  );
}

function BarIcon({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} onClick={onClick} className={`flex w-[55px] items-center justify-center transition-colors duration-200 ${active ? "bg-[#c8aa6e]/20 text-[#f0e6d2]" : "text-[#cdbe91] hover:text-[#f0e6d2]"}`}>
      {children}
    </button>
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
export interface Message {
  id: string;
  body: string;
  fromId: string;
  fromSummonerId?: number;
  type: string;
}

/**
 * A group room's chat (champion select, the party lobby): the room's last lines over the
 * client's input box. `pick` finds the room among the client's conversations.
 */
export function RoomChat({
  sample = false,
  senderName,
  pick,
  className,
  placeholder,
  prompt,
  lead,
  notes = [],
}: {
  sample?: boolean;
  senderName: (m: Message) => string;
  pick: (c: Conversation) => boolean;
  className: string;
  /** The box's prompt, shown even before the room is found (the lobby's "Type here..."). */
  placeholder?: string;
  /** Drawn in place of the placeholder while the box is empty and not focused (rich prompts). */
  prompt?: ReactNode;
  /** Shown before the box (the end-of-game screen's chat icon). */
  lead?: ReactNode;
  /** Lines the app adds under the messages (the end-of-game screen's grades). */
  notes?: string[];
}) {
  const { data: convs } = useLcuQuery<Conversation[]>(sample ? null : "/lol-chat/v1/conversations", { refetchOn: ["/lol-chat/v1/conversations"], retry: false });
  const room = (convs ?? []).find(pick);
  const path = room ? `/lol-chat/v1/conversations/${encodeURIComponent(room.id)}/messages` : null;
  const { data: messages } = useLcuQuery<Message[]>(path, { refetchOn: ["/lol-chat/v1/conversations"], retry: false });
  const { data: me } = useLcuQuery<{ id: string; gameName?: string }>("/lol-chat/v1/me");
  const lines = (messages ?? []).filter((m) => m.type === "groupchat" || m.type === "chat").slice(-7);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [focused, setFocused] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [lines.length, notes.length]);

  async function send() {
    const body = text.trim();
    if (!body || !path || sending) return;
    setSending(true);
    try {
      await lcu.post(path, { body, type: "groupchat" });
      setText("");
    } catch (e) {
      notify.error(t("Could not send the message"), errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={`flex flex-col ${className}`}>
      <div ref={scroller} className="flex h-[118px] flex-col justify-end overflow-hidden pb-[6px] text-[12px] leading-[16px]" style={{ WebkitMaskImage: "linear-gradient(180deg,transparent 0,#000 35%)" }}>
        <AnimatePresence initial={false}>
          {lines.map((m) => (
            <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE }} className="truncate text-[#a09b8c]">
              {(() => {
                const who = m.fromId === me?.id ? (me?.gameName ?? "") : senderName(m);
                return who ? <span className={m.fromId === me?.id ? "text-[#c8aa6e]" : "text-[#cdbe91]"}>{who}: </span> : null;
              })()}
              <span className="text-[#f0e6d2]">{m.body}</span>
            </motion.div>
          ))}
          {notes.map((n) => (
            <motion.div key={n} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE }} className="truncate text-[#fabe0a]">
              {n}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <label className={`relative flex h-[34px] items-center border bg-[#010a13]/85 px-[10px] ${lead ? "border-[#785a28]/70 focus-within:border-[#c8aa6e]" : "border-[#463714] focus-within:border-[#785a28]"}`}>
        {lead}
        <span className="relative flex h-full min-w-0 flex-1 items-center">
          {prompt && !text && (
            <span aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 flex items-center transition-opacity duration-150 ${focused ? "opacity-0" : "opacity-100"}`}>
              {prompt}
            </span>
          )}
          <input
            value={text}
            disabled={!path}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void send()}
            placeholder={prompt ? undefined : (placeholder ?? (path ? t("Type a message…") : sample ? t("Chat (not in the sample)") : ""))}
            className="h-full min-w-0 flex-1 bg-transparent text-[12px] text-[#f0e6d2] outline-none placeholder:text-[#5b5a56]"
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
