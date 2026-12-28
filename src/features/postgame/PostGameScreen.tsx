// The end-of-game screen's frame, as the client's: the result and the match in the header; under it
// the Progression and Scoreboard tabs, or the advanced details; and the footer with the game's
// chat, ×, the big button (Continue on Progression, then Play Again), who of the party is ready and
// the honors received. × and Play Again are the client's own requests.
//
// It opens on Progression, where there is any, and goes on to the scoreboard by itself after two
// minutes unless a tab is chosen; the line under the button counts them.

import { ArtBack } from "@/components/ArtBack";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ClientBackground, useClientBackgrounds } from "@/components/layout/ClientBackground";
import { XButton } from "@/components/XButton";
import { DURATION, EASE, FadeSwitch, useTransition } from "@/components/motion";
import { useQueueName } from "@/components/league";
import { GameImage } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import type { ReplayGame } from "@/hooks/useReplay";
import { challengeArtUrl, lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { duration, errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { LpChange as Change } from "@/lib/lpChange";
import { playersOf, type PostGame } from "@/lib/postGame";
import { gameMastery, type EogMastery, type MasteryUpdate, type XpBlock } from "@/lib/progression";
import type { ReplayConfiguration } from "@/lib/replays";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { usePostGame, type EogStatus, type PostGamePlace, type ReceivedHonor, type SampleProgress } from "@/stores/postGame";
import { t } from "@/i18n";
import { RoomChat, type Message } from "../champselect/BottomBar";
import { FindMatchButton } from "@/features/client-tools/play/FindMatchButton";
import { AdvancedDetails } from "./AdvancedDetails";
import { HonorNotice } from "./HonorNotice";
import { PartyReady } from "./PartyReady";
import { Progression } from "./Progression";
import { ReplayRound } from "./RoundButton";
import { Scoreboard } from "./Scoreboard";
import { CopyId, Dot, PLACES, RESULT } from "./HeaderParts";
import { PG } from "./art";


type TabId = "progression" | "board";

function Tabs({ tab, onTab }: { tab: TabId; onTab: (id: TabId) => void }) {
  const slide = useTransition(DURATION.size);
  const all: [TabId, string][] = [
    ["progression", t("Progression")],
    ["board", t("Scoreboard")],
  ];
  return (
    <div role="tablist" className="absolute left-[29px] top-[14px] z-10 flex gap-[8px]">
      {all.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={tab === id}
          onClick={() => onTab(id)}
          className={`relative px-[8px] pb-[3px] font-display text-[12px] font-bold leading-[18px] tracking-[0.05em] transition-colors duration-200 ${tab === id ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}
        >
          {label}
          {tab === id && <motion.span layoutId="postgame-tab" transition={slide} aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgb(var(--gold-2))_30%,rgb(var(--gold-2))_70%,transparent)]" />}
        </button>
      ))}
    </div>
  );
}

/** How long Progression stays before the scoreboard, as in the client. */
const STAY_MS = 120_000;

/** The client's line under the button: the time left on Progression. */
function StayMeter() {
  return (
    <span aria-hidden className="absolute bottom-[8px] left-[458px] isolate block h-[3px] w-[140px]">
      <ArtBack src={`${PG}/countdown_meter_bg.svg`} className="bg-[length:100%_100%]" />
      <motion.span className="block h-full w-full bg-[length:100%_100%]" style={{ backgroundImage: `url(${PG}/countdown_meter.svg)` }} initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: STAY_MS / 1000, ease: "linear" }} />
    </span>
  );
}

/** The client's chat mark: crossed out while the chat is put away, plain while it is in use. */
function ChatMark({ open }: { open: boolean }) {
  return (
    <span aria-hidden className="relative mr-[8px] block h-[20px] w-[28px] border-r border-grey-3">
      {(["chat-disabled", "chat-enabled"] as const).map((name) => (
        <img key={name} src={challengeArtUrl(`buttons/${name}.png`)} alt="" className={`absolute left-0 top-0 h-[20px] w-[20px] transition-opacity duration-150 ${(name === "chat-enabled") === open ? "opacity-100" : "opacity-0"}`} />
      ))}
    </span>
  );
}

/** The client's chat prompt: "Click or [Enter] to view", the key drawn as a key. */
function EnterPrompt() {
  const [before, after = ""] = t("Click or {key} to view").split("{key}");
  return (
    <span className="flex items-center whitespace-nowrap text-[12px] text-grey-2">
      {before}
      <kbd className="mx-[3px] rounded-[2px] bg-grey-3 px-[4px] font-sans text-[11px] leading-[16px] text-grey-1">Enter</kbd>
      {after}
    </span>
  );
}

export default function PostGameScreen({
  game,
  place,
  lp,
  xp,
  progress,
  sample,
}: {
  game: PostGame;
  place: PostGamePlace;
  lp: Change | null;
  /** The summoner level's part of the end-of-game block. */
  xp?: XpBlock;
  /** The sample's Progression tab. */
  progress?: SampleProgress;
  sample: boolean;
}) {
  const [details, setDetails] = useState(false);
  // Custom games and Arena have no Progression tab in the client.
  const progresses = game.gameType !== "CUSTOM_GAME" && game.gameMode !== "CHERRY";
  const [tab, setTab] = useState<TabId>(progresses ? "progression" : "board");
  const [stay, setStay] = useState(progresses);
  useEffect(() => {
    if (!stay) return;
    const timer = setTimeout(() => {
      setStay(false);
      setTab("board");
    }, STAY_MS);
    return () => clearTimeout(timer);
  }, [stay]);
  const pick = (id: TabId) => {
    setStay(false);
    setTab(id);
  };
  const [busy, setBusy] = useState(false);
  const champs = useChampions();
  const queueName = useQueueName();
  const { data: config } = useLcuQuery<ReplayConfiguration>("/lol-replays/v1/configuration", { refetchOn: ["/lol-replays/v1/configuration"] });
  const { data: party } = useLcuQuery<EogStatus>(sample ? null : "/lol-lobby/v2/party/eog-status", { refetchOn: ["/lol-lobby/v2/party/eog-status"], retry: false });
  const { data: honors } = useLcuQuery<ReceivedHonor[]>(sample ? null : "/lol-honor-v2/v1/recognition", { refetchOn: ["/lol-honor-v2/v1/recognition"], retry: false });
  // Two notices about the same thing: the second also knows the season milestone and its grades.
  const { data: eogMastery } = useLcuQuery<EogMastery>(sample ? null : "/lol-end-of-game/v1/champion-mastery-updates", {
    refetchOn: ["/lol-end-of-game/v1/champion-mastery-updates"],
    retry: false,
  });
  const { data: notice } = useLcuQuery<MasteryUpdate & { gameId: number }>(sample ? null : "/lol-champion-mastery/v1/notifications", {
    refetchOn: ["/lol-champion-mastery/v1/notifications"],
    retry: false,
  });
  const mastery = sample ? progress?.mastery : gameMastery(game.gameId, notice, eogMastery);

  // Enter goes to the chat box, as its prompt says.
  const footer = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (e.target as Element).closest?.("input, textarea, button, a, [role=dialog]")) return;
      const box = footer.current?.querySelector<HTMLTextAreaElement>("textarea:enabled");
      if (!box) return;
      e.preventDefault();
      box.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const players = playersOf(game);
  const title = lp?.tagline ?? (game.result === "place" ? t(PLACES[(game.place ?? 1) - 1] ?? PLACES[0]!) : t(RESULT[game.result]));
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

  const self = players.find((p) => p.local);
  const senderOf = (m: Message) => players.find((p) => (p.puuid ? m.fromId.startsWith(p.puuid) : false) || (p.summonerId > 0 && p.summonerId === m.fromSummonerId));
  // In the scoreboard's colours: you in yellow, your team in blue, the others in red.
  const senderColour = (m: Message) => {
    const p = senderOf(m);
    if (!p) return "";
    return p.local ? "text-[#fabe0a]" : game.teams.some((x) => x.mine && x.players.includes(p)) ? "text-win" : "text-loss";
  };
  const splash = (self?.splash && lcuAssetUrl(self.splash)) || (self ? skinSplashUrl(self.championId * 1000) : null);
  const mapArt = place.mapArt ? lcuAssetUrl(place.mapArt.startsWith("/") ? place.mapArt : `/${place.mapArt}`) : null;
  const onProgress = tab === "progression" && !details;
  const clientArt = useClientBackgrounds();

  return (
    <div className="relative h-full w-full overflow-clip bg-hex-black">
      {/* The map's picture behind the scoreboard, as wide as the window; your champion's on Progression. */}
      <ClientBackground covering>
        {mapArt && (
          <span aria-hidden className={`absolute left-0 top-0 h-[720px] w-[1280px] bg-cover bg-center transition-opacity duration-500 ${onProgress ? "opacity-0" : "opacity-100"}`} style={{ backgroundImage: `url("${mapArt}")` }} />
        )}
      </ClientBackground>
      <span aria-hidden className={`absolute inset-0 bg-[linear-gradient(180deg,rgb(var(--hex-black)),#01121d)] transition-opacity duration-500 ${onProgress && clientArt ? "opacity-100" : "opacity-0"}`} />
      <AnimatePresence>
        {onProgress && splash && clientArt && (
          <motion.div key="splash" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: EASE }} className="absolute inset-0 overflow-hidden" style={{ WebkitMask: `url(${PG}/postgame-mask.png) 0 0 / 1056px 720px no-repeat` }}>
            <motion.img src={splash} alt="" initial={{ scale: 0.95 }} animate={{ scale: 1 }} transition={{ duration: 1, ease: EASE }} className="absolute left-[240px] top-0 h-[585px] w-[1040px] max-w-none object-cover" />
          </motion.div>
        )}
      </AnimatePresence>
      <span aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-[80px] bg-[linear-gradient(180deg,rgb(var(--hex-black)/.6)_46%,rgb(var(--hex-black)/.25))] transition-opacity duration-300 ${onProgress ? "opacity-100 backdrop-blur-[12px]" : "opacity-0"}`} />
      {/* With the details open the header is a dark band over a double gold line, as in the client. */}
      <span aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-[80px] bg-black transition-opacity duration-200 ${details ? "opacity-60" : "opacity-0"}`} />
      <header data-tauri-drag-region className="absolute inset-x-[24px] top-0 flex h-[80px] items-center">
        {icon ? <GameImage src={icon} alt="" className="h-[42px] w-[42px] shrink-0 object-contain" /> : <span className="w-[42px]" />}
        <div className="ml-[12px] min-w-0 flex-1">
          <h2 className="uppercase whitespace-nowrap mt-[-3px] font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-gold-1">{title}</h2>
          <p className="mt-[3px] flex items-center gap-[10px] whitespace-nowrap text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">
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
        <div className="ml-[12px] flex shrink-0 items-center">
          {config && replayGame && config.isReplaysEnabled && (
            <span className="mr-[20px] flex">
              <ReplayRound plain game={replayGame} config={config} />
            </span>
          )}
          <AnimatePresence initial={false}>
            {!details && (
              <motion.div
                key="details"
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 309 }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: DURATION.fade, ease: EASE }}
                className="flex justify-end overflow-hidden"
              >
                <button type="button" onClick={() => setDetails(true)} className="uppercase h-[32px] min-w-[307px] whitespace-nowrap border-2 border-transparent font-display text-[14px] font-bold tracking-[0.075em] text-gold-soft transition-[color,filter] duration-150 [background:linear-gradient(#1e2328,#1e2328)_padding-box,linear-gradient(180deg,rgb(var(--gold-2)),rgb(var(--gold-4)))_border-box] hover:text-gold-1 hover:brightness-125 active:brightness-75">
                  {t("View advanced details")}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>
      <span aria-hidden className={`absolute inset-x-[24px] top-[80px] h-px transition-colors duration-200 ${details ? "bg-gold-4" : "bg-grey-3"}`} />
      <span aria-hidden className={`absolute inset-x-[24px] top-[83px] h-px bg-gold-5 transition-opacity duration-200 ${details ? "opacity-100" : "opacity-0"}`} />
      <AnimatePresence initial={false}>
        {details && (
          <motion.div key="close" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.fade, ease: EASE }} className="absolute left-[1000px] top-[59px] z-10 flex h-[44px] w-[44px] items-center justify-center rounded-full bg-hex-black">
            <XButton label={t("Back to the scoreboard")} onClick={() => setDetails(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute inset-x-0 bottom-0 top-[81px] overflow-clip">
        <FadeSwitch id={details ? "details" : "board"} className="relative h-full">
        {details ? (
            <AdvancedDetails game={game} />
        ) : (
          <>
            {progresses ? (
              <Tabs tab={tab} onTab={pick} />
            ) : (
              <h3 className="absolute left-[37px] top-[14px] font-display text-[12px] font-bold leading-[18px] tracking-[0.05em] text-gold-1">{t("Scoreboard")}</h3>
            )}
            <FadeSwitch id={tab} className="absolute inset-0">
              {tab === "progression" ? (
                <Progression game={game} lp={lp} mastery={mastery} xp={xp} sample={progress} />
              ) : (
                <div className="absolute bottom-[68px] left-[50px] right-0 top-[37px] overflow-y-auto overflow-x-hidden">
                  <Scoreboard game={game} queueId={place.queueId} live={!sample} />
                </div>
              )}
            </FadeSwitch>
            <footer ref={footer}>
              <RoomChat
                sample={sample}
                pick={(c) => c.type === "postGame"}
                senderName={(m) => senderOf(m)?.name ?? ""}
                senderColour={senderColour}
                notes={grades}
                arrivals
                prompt={<EnterPrompt />}
                log={{ rest: 38, open: 220 }}
                lead={(open) => <ChatMark open={open} />}
                className="pointer-events-none absolute bottom-[27px] left-[37px] z-10 w-[318px] [&>label]:pointer-events-auto"
              />
              <div className="absolute bottom-[26px] left-[387px]">
                <XButton label={t("Leave")} disabled={busy} onClick={() => void leave(false)} />
              </div>
              <div className="absolute bottom-[18px] left-[434px]">
                {tab === "progression" ? (
                  <FindMatchButton enabled busy={false} label={t("Continue")} onClick={() => pick("board")} />
                ) : (
                  <FindMatchButton enabled={!busy} busy={busy} label={t("Play Again")} onClick={() => void leave(true)} />
                )}
              </div>
              {stay && tab === "progression" && <StayMeter />}
              <div className="absolute bottom-[30px] left-[641px]">
                <PartyReady status={sample ? progress?.party : party} game={game} />
              </div>
              <div className="absolute bottom-[27px] left-[757px]">
                <HonorNotice honors={(sample ? progress?.honors : honors) ?? []} game={game} />
              </div>
            </footer>
          </>
        )}
        </FadeSwitch>
      </div>
    </div>
  );
}
