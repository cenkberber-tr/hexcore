// The end-of-game screen's frame: the result and the match in the header, the scoreboard or the
// advanced details under it, and the footer with the game's chat, ×, Play Again and how many of
// the party are ready. × and Play Again are the client's own requests.

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, MessageSquareOff, X } from "lucide-react";
import { DURATION, EASE, FadeSwitch } from "@/components/motion";
import { useQueueName } from "@/components/league";
import { GameImage } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import type { ReplayGame } from "@/hooks/useReplay";
import { lcuAssetUrl } from "@/lib/assets";
import { duration, errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { LpChange as Change } from "@/lib/lpChange";
import { playersOf, type PostGame, type PostResult } from "@/lib/postGame";
import type { ReplayConfiguration } from "@/lib/replays";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { usePostGame, type PostGamePlace } from "@/stores/postGame";
import { t, tk } from "@/i18n";
import { RoomChat } from "../champselect/BottomBar";
import { FindMatchButton } from "../client-tools/PlayScreen";
import { AdvancedDetails } from "./AdvancedDetails";
import { LpChange } from "./LpChange";
import { ReplayRound, RoundButton } from "./RoundButton";
import { Scoreboard } from "./Scoreboard";

const RESULT: Record<Exclude<PostResult, "place">, string> = {
  victory: tk("Victory"),
  defeat: tk("Defeat"),
  remake: tk("Remake"),
  "remake-loss": tk("Loss (remake)"),
  "remake-leaver": tk("Leaver (remake)"),
};
const PLACES = [tk("First place"), tk("Second place"), tk("Third place"), tk("Fourth place"), tk("Fifth place"), tk("Sixth place"), tk("Seventh place"), tk("Eighth place")];

function CopyId({ id }: { id: number }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={t("Copy game ID")}
      title={`${t("Copy game ID")}: ${id}`}
      onClick={() =>
        void navigator.clipboard
          .writeText(String(id))
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
          .catch(() => notify.error(t("Couldn't access the clipboard")))
      }
      className="flex items-center gap-[4px] text-[#a09b8c] transition-colors duration-150 hover:text-[#f0e6d2]"
    >
      {t("Game ID")}
      <span className="relative flex h-[14px] w-[12px] items-center justify-center">
        <AnimatePresence initial={false}>
          <motion.span key={done ? "done" : "copy"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.micro }} className="absolute">
            {done ? <Check size={12} /> : <Copy size={12} />}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}

const Dot = () => <span aria-hidden className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#3c3c41]" />;

/** The client's chat prompt: "Click or [Enter] to view", the key drawn as a key. */
function EnterPrompt() {
  const [before, after = ""] = t("Click or {key} to view").split("{key}");
  return (
    <span className="flex items-center whitespace-nowrap text-[12px] text-[#5b5a56]">
      {before}
      <kbd className="mx-[3px] rounded-[2px] bg-[#3c3c41] px-[4px] font-sans text-[11px] leading-[16px] text-[#a09b8c]">Enter</kbd>
      {after}
    </span>
  );
}

interface EogStatus {
  readyPlayers?: string[];
  partySize?: number;
}
interface MasteryUpdates {
  memberGrades?: { puuid: string; championId: number; grade: string }[];
}

export default function PostGameScreen({ game, place, lp, sample }: { game: PostGame; place: PostGamePlace; lp: Change | null; sample: boolean }) {
  const [details, setDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const champs = useChampions();
  const queueName = useQueueName();
  const { data: config } = useLcuQuery<ReplayConfiguration>("/lol-replays/v1/configuration", { refetchOn: ["/lol-replays/v1/configuration"] });
  const { data: party } = useLcuQuery<EogStatus>(sample ? null : "/lol-lobby/v2/party/eog-status", { refetchOn: ["/lol-lobby/v2/party/eog-status"], retry: false });
  const { data: mastery } = useLcuQuery<MasteryUpdates>(sample ? null : "/lol-end-of-game/v1/champion-mastery-updates", {
    refetchOn: ["/lol-end-of-game/v1/champion-mastery-updates"],
    retry: false,
  });

  // Enter goes to the chat box, as its prompt says.
  const footer = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (e.target as Element).closest?.("input, textarea, button, a, [role=dialog]")) return;
      const box = footer.current?.querySelector<HTMLInputElement>("input:enabled");
      if (!box) return;
      e.preventDefault();
      box.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const players = playersOf(game);
  const title = game.result === "place" ? t(PLACES[(game.place ?? 1) - 1] ?? PLACES[0]!) : t(RESULT[game.result]);
  const queue = place.queueName || (place.queueId !== undefined ? queueName(place.queueId, game.gameMode, game.gameType) : "");
  const parts = [
    ...(game.gameType === "CUSTOM_GAME" ? [t("Custom")] : [place.mapName, queue]),
    game.record ? t("W:{w} - L:{l}", { w: game.record.wins, l: game.record.losses }) : null,
    duration(game.seconds),
  ].filter(Boolean);
  const icon = place.mapIcon ? lcuAssetUrl(place.mapIcon.startsWith("/") ? place.mapIcon : `/${place.mapIcon}`) : null;
  const grades = (mastery?.memberGrades ?? [])
    .filter((g) => g.grade?.startsWith("S"))
    .map((g) => {
      const p = players.find((x) => x.puuid === g.puuid);
      const champion = champs?.get(g.championId)?.name ?? "";
      return p?.local ? t("You earned an {grade} on {champion}!", { grade: g.grade, champion }) : t("{name} earned an {grade} on {champion}!", { name: p?.name ?? "", grade: g.grade, champion });
    });
  const replayGame: ReplayGame | null = config
    ? { gameId: game.gameId, gameVersion: config.gameVersion, gameType: game.gameType, queueId: place.queueId ?? 0, gameCreation: game.endedAt - game.seconds * 1000, gameDuration: game.seconds }
    : null;

  async function leave(again: boolean) {
    if (sample) return usePostGame.getState().setSample(null);
    setBusy(true);
    try {
      if (again) {
        try {
          await lcu.post("/lol-lobby/v2/play-again");
        } catch {
          // As the client does: without a party to go back to, just leave the screen.
          await lcu.post("/lol-end-of-game/v1/state/dismiss-stats");
        }
        useNav.getState().go("lobby");
      } else {
        await lcu.post("/lol-end-of-game/v1/state/dismiss-stats");
      }
    } catch (e) {
      notify.error(t("Couldn't leave the end-of-game screen"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative h-full w-full" style={{ background: "radial-gradient(900px 500px at 50% 0%, #0a1c2b, transparent 70%), #010a13" }}>
      {/* With the details open the header is a dark band over a double gold line, as in the client. */}
      <span aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-[80px] bg-black transition-opacity duration-200 ${details ? "opacity-60" : "opacity-0"}`} />
      <header data-tauri-drag-region className="absolute inset-x-[24px] top-0 flex h-[80px] items-center">
        {icon ? <GameImage src={icon} alt="" className="h-[42px] w-[42px] shrink-0 object-contain" /> : <span className="w-[42px]" />}
        <div className="ml-[12px] min-w-0 flex-1">
          <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-[#f0e6d2]">{title}</h2>
          <p className="flex items-center gap-[10px] whitespace-nowrap text-[12px] leading-[16px] text-[#a09b8c]">
            {parts.map((x, i) => (
              <span key={i} className="flex items-center gap-[10px]">
                {i > 0 && <Dot />}
                {x}
              </span>
            ))}
            <Dot />
            <CopyId id={game.gameId} />
          </p>
        </div>
        {lp && <LpChange change={lp} />}
        <div className="ml-[12px] flex shrink-0 items-center">
          {config && replayGame && config.isReplaysEnabled && <ReplayRound game={replayGame} config={config} />}
          <AnimatePresence initial={false}>
            {!details && (
              <motion.div
                key="details"
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 329 }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: DURATION.fade, ease: EASE }}
                className="flex justify-end overflow-hidden"
              >
                <button type="button" onClick={() => setDetails(true)} className="lol-btn h-[32px] min-w-[307px] whitespace-nowrap border-[#c8aa6e] bg-[#1e2328] bg-none text-[14px] font-bold tracking-[0.05em] text-[#cdbe91] hover:bg-[#1e2328]">
                  {t("View advanced details")}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>
      <span aria-hidden className={`absolute inset-x-[24px] top-[80px] h-px transition-colors duration-200 ${details ? "bg-[#785a28]" : "bg-[#3c3c41]"}`} />
      <span aria-hidden className={`absolute inset-x-[24px] top-[83px] h-px bg-[#463714] transition-opacity duration-200 ${details ? "opacity-100" : "opacity-0"}`} />
      <AnimatePresence initial={false}>
        {details && (
          <motion.div key="close" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.fade, ease: EASE }} className="absolute left-[1000px] top-[59px] z-10 flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[#785a28] bg-[#010a13]">
            <RoundButton label={t("Back to the scoreboard")} size={32} onClick={() => setDetails(false)}>
              <X size={14} />
            </RoundButton>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute inset-x-0 bottom-0 top-[81px] overflow-clip">
        <FadeSwitch id={details ? "details" : "board"} className="relative h-full">
        {details ? (
            <AdvancedDetails game={game} />
        ) : (
          <>
            <h3 className="absolute left-[29px] top-[14px] px-[8px] pb-[5px] font-display text-[12px] font-bold tracking-[0.025em] text-[#f0e6d2]">
              {t("Scoreboard")}
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,#c8aa6e,rgba(200,170,110,.35)_70%,transparent)]" />
            </h3>
            <div className="absolute bottom-[68px] left-[50px] right-0 top-[37px] overflow-y-auto overflow-x-hidden">
              <Scoreboard game={game} queueId={place.queueId} />
            </div>
            <footer ref={footer}>
              <RoomChat
                sample={sample}
                pick={(c) => c.type === "postGame"}
                senderName={(m) => players.find((p) => p.summonerId === m.fromSummonerId || m.fromId.startsWith(p.puuid))?.name ?? ""}
                notes={grades}
                prompt={<EnterPrompt />}
                log={{ rest: 50, open: 220 }}
                lead={
                  <span aria-hidden className="mr-[8px] flex h-[18px] items-center border-r border-[#3c3c41] pr-[8px] text-[#5b5a56]">
                    <MessageSquareOff size={14} />
                  </span>
                }
                className="pointer-events-none absolute bottom-[27px] left-[37px] z-10 w-[318px] [&>label]:pointer-events-auto"
              />
              <div className="absolute bottom-[28px] left-[389px]">
                <RoundButton label={t("Leave")} size={28} disabled={busy} onClick={() => void leave(false)}>
                  <X size={13} />
                </RoundButton>
              </div>
              <div className="absolute bottom-[18px] left-[434px]">
                <FindMatchButton enabled={!busy} busy={busy} label={t("Play Again")} onClick={() => void leave(true)} />
              </div>
              {party?.partySize && party.partySize > 1 ? (
                <span title={t("Ready to play")} className="absolute bottom-[34px] left-[642px] font-display text-[13px] font-bold tabular-nums text-[#a09b8c]">
                  {party.readyPlayers?.length ?? 0}/{party.partySize}
                </span>
              ) : null}
            </footer>
          </>
        )}
        </FadeSwitch>
      </div>
    </div>
  );
}
