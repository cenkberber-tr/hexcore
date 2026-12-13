// The end-of-game screen's frame: the result and the match in the header, the scoreboard or the
// advanced details under it, and the footer with the game's chat, ×, Play Again and how many of
// the party are ready. × and Play Again are the client's own requests.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Download, Play, X } from "lucide-react";
import { DURATION, EASE, FadeSwitch } from "@/components/motion";
import { useQueueName } from "@/components/league";
import { GameImage, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useReplay, type ReplayGame } from "@/hooks/useReplay";
import { lcuAssetUrl } from "@/lib/assets";
import { duration, errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { playersOf, type PostGame, type PostResult } from "@/lib/postGame";
import type { ReplayConfiguration } from "@/lib/replays";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { usePostGame, type PostGamePlace } from "@/stores/postGame";
import { t, tk } from "@/i18n";
import { RoomChat } from "../champselect/BottomBar";
import { FindMatchButton } from "../client-tools/PlayScreen";
import { AdvancedDetails } from "./AdvancedDetails";
import { PG } from "./art";
import { Scoreboard } from "./Scoreboard";

const RESULT: Record<Exclude<PostResult, "place">, string> = {
  victory: tk("Victory"),
  defeat: tk("Defeat"),
  remake: tk("Remake"),
  "remake-loss": tk("Loss (remake)"),
  "remake-leaver": tk("Leaver (remake)"),
};
const PLACES = [tk("First place"), tk("Second place"), tk("Third place"), tk("Fourth place"), tk("Fifth place"), tk("Sixth place"), tk("Seventh place"), tk("Eighth place")];

function RoundButton({ label, size, onClick, disabled, children }: { label: string; size: number; onClick: (e: React.MouseEvent) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="group/round relative flex shrink-0 items-center justify-center text-[#cdbe91] transition-colors duration-150 enabled:hover:text-[#f0e6d2] disabled:opacity-50"
      style={{ width: size, height: size }}
    >
      <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PG}/buttonframe_smallcircle_default.png)` }} />
      <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-enabled/round:group-hover/round:opacity-100" style={{ backgroundImage: `url(${PG}/buttonframe_smallcircle_hover.png)` }} />
      <span className="relative flex">{children}</span>
    </button>
  );
}

function ReplayRound({ game, config }: { game: ReplayGame; config: ReplayConfiguration }) {
  const { state, progress, busy, blockedReason, onDownload, onWatch } = useReplay(game, config, true);
  const gone = state === "lost" || state === "incompatible" || state === "unsupported";
  if (state === "watch") {
    return (
      <RoundButton label={blockedReason ?? t("Watch replay")} size={32} disabled={busy || !!blockedReason} onClick={(e) => void onWatch(e)}>
        <Play size={13} />
      </RoundButton>
    );
  }
  const loading = busy || state === "checking" || state === "downloading";
  return (
    <RoundButton
      label={gone ? t("No replay for this match") : (blockedReason ?? (state === "downloading" ? `%${Math.round(progress)}` : t("Download replay")))}
      size={32}
      disabled={loading || gone || !!blockedReason}
      onClick={(e) => void onDownload(e)}
    >
      {loading ? <Spinner size={13} /> : <Download size={14} />}
    </RoundButton>
  );
}

function CopyId({ id }: { id: number }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={t("Copy game ID")}
      title={t("Copy game ID")}
      onClick={() =>
        void navigator.clipboard
          .writeText(String(id))
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
          .catch(() => notify.error(t("Couldn't access the clipboard")))
      }
      className="relative flex h-[16px] w-[16px] items-center justify-center text-[#a09b8c] transition-colors duration-150 hover:text-[#f0e6d2]"
    >
      <AnimatePresence initial={false}>
        <motion.span key={done ? "done" : "copy"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.micro }} className="absolute">
          {done ? <Check size={12} /> : <Copy size={12} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

interface EogStatus {
  readyPlayers?: string[];
  partySize?: number;
}
interface MasteryUpdates {
  memberGrades?: { puuid: string; championId: number; grade: string }[];
}

export default function PostGameScreen({ game, place, sample }: { game: PostGame; place: PostGamePlace; sample: boolean }) {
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
    place.mapName,
    queue,
    game.record ? t("W:{w} L:{l}", { w: game.record.wins, l: game.record.losses }) : null,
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
      <header data-tauri-drag-region className="absolute inset-x-[24px] top-0 flex h-[80px] items-center">
        {icon ? <GameImage src={icon} alt="" className="h-[42px] w-[42px] shrink-0 object-contain" /> : <span className="w-[42px]" />}
        <div className="ml-[12px] min-w-0 flex-1">
          <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-[#f0e6d2]">{title}</h2>
          <p className="flex items-center gap-[6px] whitespace-nowrap text-[12px] leading-[16px] text-[#a09b8c]">
            {parts.map((x, i) => (
              <span key={i} className="flex items-center gap-[6px]">
                {i > 0 && <span aria-hidden>•</span>}
                {x}
              </span>
            ))}
            <span aria-hidden>•</span>
            <span className="select-text">{t("Game ID: {id}", { id: game.gameId })}</span>
            <CopyId id={game.gameId} />
          </p>
        </div>
        <AnimatePresence initial={false}>
          {!details && (
            <motion.div key="actions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.fade, ease: EASE }} className="ml-[12px] flex shrink-0 items-center gap-[22px]">
              {config && replayGame && config.isReplaysEnabled && <ReplayRound game={replayGame} config={config} />}
              <button type="button" onClick={() => setDetails(true)} className="lol-btn h-[32px] min-w-[307px] whitespace-nowrap">
                {t("View advanced details")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </header>
      <span aria-hidden className={`absolute inset-x-[24px] top-[80px] h-px transition-colors duration-200 ${details ? "bg-[#785a28]" : "bg-[#3c3c41]"}`} />
      <AnimatePresence initial={false}>
        {details && (
          <motion.div key="close" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.fade, ease: EASE }} className="absolute left-[1006px] top-[64px] z-10 rounded-full bg-[#010a13]">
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
            <h3 className="absolute left-[50px] top-[14px] border-b-2 border-[#c8aa6e] pb-[4px] font-display text-[13px] font-bold uppercase tracking-[0.075em] text-[#f0e6d2]">{t("Scoreboard")}</h3>
            <div className="absolute bottom-[68px] left-[50px] right-0 top-[46px] overflow-y-auto overflow-x-hidden">
              <Scoreboard game={game} queueId={place.queueId} />
            </div>
            <footer ref={footer}>
              <RoomChat
                sample={sample}
                pick={(c) => c.type === "postGame"}
                senderName={(m) => players.find((p) => p.summonerId === m.fromSummonerId || m.fromId.startsWith(p.puuid))?.name ?? ""}
                notes={grades}
                placeholder={t("Click or press Enter to view")}
                className="pointer-events-none absolute bottom-[27px] left-[37px] w-[318px] [&>div]:h-[50px] [&>label]:pointer-events-auto"
              />
              <div className="absolute bottom-[28px] left-[389px]">
                <RoundButton label={t("Leave")} size={28} disabled={busy} onClick={() => void leave(false)}>
                  <X size={13} />
                </RoundButton>
              </div>
              <div className="absolute bottom-[18px] left-[434px]">
                <FindMatchButton enabled={!busy} busy={busy} label={t("Play Again")} onClick={() => void leave(true)} />
              </div>
              {party?.partySize ? (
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
