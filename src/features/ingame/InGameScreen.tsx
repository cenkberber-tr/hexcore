// While a game runs, the live game panel (features/livegame) fills it, so it is there the moment you switch
// back from the game; without it (turned off, or nobody to show) it is the client's plain screen.
//
// The client's game-in-progress, reconnect, failed-to-launch and waiting-for-stats screens:
// occupies the main column left of SocialPanel (TopNav fades down to only the player card).
// "Back to Hexcore" lets the player browse Hexcore while a match is running; Play brings it back.

import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftToLine } from "lucide-react";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { AppLogo } from "@/components/layout/AppLogo";
import { useQueueName } from "@/components/league";
import { FadeSwitch, useReduceMotion } from "@/components/motion";
import { GameImage, Select, Spinner } from "@/components/ui";
import { LiveGameBoard } from "@/features/livegame/LiveGameBoard";
import { LiveScopeBar } from "@/features/livegame/liveScope";
import { sampleArena, sampleLiveGame } from "@/features/livegame/sample";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { formatElapsed, skipDelayMs, skipLabelKey, type InGameMode } from "@/lib/inGame";
import { isTauri, lcu } from "@/lib/lcu";
import { isArena, type LivePlayer } from "@/lib/liveGame";
import type { GameflowSession } from "@/lib/types";
import { useInGame } from "@/stores/inGame";
import { clientPlatform, useLiveGames } from "@/stores/liveGames";
import { useNav } from "@/stores/navigation";
import { useSettings } from "@/stores/settings";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

interface LiveGameStats {
  gameMode: string;
  gameTime: number;
  kills: number;
  deaths: number;
  assists: number;
  creepScore: number;
  level: number;
  skinNum: number;
}

const SAMPLE_LIVE: LiveGameStats = {
  gameMode: "CLASSIC",
  gameTime: 1124,
  kills: 6,
  deaths: 2,
  assists: 8,
  creepScore: 158,
  level: 13,
  skinNum: 0,
};

const SAMPLE_MODES: { mode: InGameMode; label: string }[] = [
  { mode: "loading", label: "Loading" },
  { mode: "in-progress", label: "In Game" },
  { mode: "reconnect", label: "Reconnect" },
  { mode: "waiting-stats", label: "Waiting for Stats" },
];

/** The match's clock: it alone is drawn every second, not the whole screen with everyone's numbers. */
function MatchClock({ from, readAt }: { from: number; readAt: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <>{formatElapsed(from + Math.max(0, (performance.now() - readAt) / 1000))}</>;
}

export default function InGameScreen({
  mode,
  session,
  sequenceName,
  sample,
  sampleMeta,
  onSampleMode,
}: {
  mode: InGameMode;
  session?: GameflowSession;
  sequenceName?: string;
  sample: boolean;
  sampleMeta?: { mapName?: string; mapBg?: string; mapIcon?: string; queueName?: string; arena?: boolean };
  onSampleMode?: (m: InGameMode) => void;
}) {
  const reduceMotion = useReduceMotion();
  const queueName = useQueueName();

  const { data: spectating } = useLcuQuery<boolean>(
    sample ? null : "/lol-gameflow/v1/spectate",
    { refetchOn: ["/lol-gameflow/v1/spectate"], retry: false },
  );
  const { data: earlyExitEnabled } = useLcuQuery<boolean>(
    sample ? null : "/lol-gameflow/v1/early-exit-enabled",
    { refetchOn: ["/lol-gameflow/v1/early-exit-enabled"], retry: false },
  );
  const { data: earlyExitQuitEnabled } = useLcuQuery<boolean>(
    sample ? null : "/lol-gameflow/v1/early-exit-quit-enabled",
    { refetchOn: ["/lol-gameflow/v1/early-exit-quit-enabled"], retry: false },
  );

  // Live game stats via Riot's local Live Client Data API (127.0.0.1:2999), polled every 5 s.
  const [live, setLive] = useState<LiveGameStats | null>(sample && mode === "in-progress" ? SAMPLE_LIVE : null);
  /** When `live` was read (performance.now). */
  const [readAt, setReadAt] = useState(0);

  useEffect(() => {
    if (mode !== "in-progress") {
      setLive(null);
      return;
    }
    if (sample) {
      setLive(SAMPLE_LIVE);
      setReadAt(performance.now());
      return;
    }
    if (!isTauri()) return;
    let alive = true;
    const poll = () => {
      void invoke<LiveGameStats | null>("live_game")
        .then((res) => {
          if (!alive) return;
          setLive(res);
          setReadAt(performance.now());
        })
        .catch(() => undefined);
    };
    poll();
    const pollId = window.setInterval(poll, 5000);
    return () => {
      alive = false;
      window.clearInterval(pollId);
    };
  }, [mode, sample]);

  // Timed Skip button in WaitingForStats / PreEndOfGame (5 s or 2 s depending on step).
  const [skipReady, setSkipReady] = useState(false);
  useEffect(() => {
    const delay = skipDelayMs(mode, sequenceName);
    if (delay <= 0) {
      setSkipReady(false);
      return;
    }
    if (sample) {
      setSkipReady(true);
      return;
    }
    setSkipReady(false);
    const id = window.setTimeout(() => setSkipReady(true), delay);
    return () => window.clearTimeout(id);
  }, [mode, sequenceName, sample]);

  const [reconnecting, setReconnecting] = useState(false);
  const [quittingEarly, setQuittingEarly] = useState(false);
  const [skipping, setSkipping] = useState(false);

  const bgRaw = sampleMeta?.mapBg ?? session?.map?.assets?.["gameflow-background"];
  const bgUrl = bgRaw ? lcuAssetUrl(bgRaw.startsWith("/") ? bgRaw : `/${bgRaw}`) : null;
  const mapIconRaw = sampleMeta?.mapIcon ?? session?.map?.assets?.["icon-empty"];
  const mapIconUrl = mapIconRaw ? lcuAssetUrl(mapIconRaw.startsWith("/") ? mapIconRaw : `/${mapIconRaw}`) : null;

  const mapLabel = sampleMeta?.mapName ?? session?.map?.name ?? "";
  const q = session?.gameData?.queue;
  const queueLabel =
    sampleMeta?.queueName ||
    q?.description ||
    (q?.id !== undefined ? queueName(q.id, q.gameMode, undefined) : "");
  const subtitle = [mapLabel, queueLabel].filter(Boolean).join(" · ");

  async function onReconnect() {
    if (sample) return;
    setReconnecting(true);
    try {
      await lcu.post("/lol-gameflow/v1/reconnect");
    } catch (e) {
      notify.error(t("Could not reconnect to the game"), errorMessage(e));
    } finally {
      setReconnecting(false);
    }
  }

  async function onDismissFailed() {
    if (sample) return useInGame.getState().setSample(null);
    try {
      await lcu.post("/lol-gameflow/v1/ack-failed-to-launch");
    } catch (e) {
      notify.error(t("Could not leave the game"), errorMessage(e));
    }
  }

  async function onQuitSpectate() {
    if (sample) return useInGame.getState().setSample(null);
    try {
      await lcu.post("/lol-gameflow/v1/spectate/quit");
    } catch (e) {
      notify.error(t("Could not leave the game"), errorMessage(e));
    }
  }

  async function onEarlyExit() {
    if (sample || quittingEarly) return;
    setQuittingEarly(true);
    const reset = window.setTimeout(() => setQuittingEarly(false), 5000);
    try {
      await lcu.post("/lol-gameflow/v1/early-exit");
      window.clearTimeout(reset);
    } catch (e) {
      notify.error(t("Could not leave the game"), errorMessage(e));
    }
  }

  async function onSkipWaiting() {
    if (sample) return useInGame.getState().setSample(null);
    setSkipping(true);
    try {
      if (mode === "waiting-stats") {
        await lcu.post("/lol-end-of-game/v1/state/dismiss-stats");
      } else {
        await lcu.post("/lol-pre-end-of-game/v1/skip-pre-end-of-game");
      }
    } catch (e) {
      notify.error(t("Could not skip waiting"), errorMessage(e));
      setSkipping(false);
    }
  }

  const withPanel = useSettings((s) => s.liveGame);
  const mine = useLiveGames((s) => s.mine);
  const made = useMemo(() => (sample ? (sampleMeta?.arena ? sampleArena() : sampleLiveGame()) : null), [sample, sampleMeta?.arena]);
  const players = withPanel && (mode === "loading" || mode === "in-progress") ? (made ?? mine) : null;

  /** Their profile, with this screen out of the way; Play brings it back. */
  async function openPlayer(p: LivePlayer) {
    if (sample) return;
    const platform = await clientPlatform();
    useInGame.getState().setDismissed(true);
    useNav.getState().go("player-lookup", { lookupRiotId: `${p.gameName}#${p.tagLine}`, lookupPuuid: p.puuid, lookupPlatformId: platform ?? undefined });
  }

  const waiting = mode === "waiting-stats" || mode === "waiting-pre-eog";
  const reconnect = mode === "reconnect" || mode === "failed-to-launch";

  // At the top left in every state; with the players shown it is part of their header.
  const back = (
    <button type="button" onClick={() => (sample ? useInGame.getState().setSample(null) : useInGame.getState().setDismissed(true))} className="lol-btn-ghost lol-btn-sm !h-[30px] shrink-0">
      <ArrowLeftToLine size={13} />
      {t("Back to Hexcore")}
    </button>
  );

  const emblem = (
    <div className="relative mb-5 flex h-[84px] w-[84px] items-center justify-center rounded-full border border-gold-4/80 bg-hex-black/75 shadow-[0_0_28px_rgb(var(--teal-2)/0.12)]">
      {!reduceMotion && mode === "in-progress" && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-[-5px] animate-pulse rounded-full border border-[rgb(var(--cool-lit)/0.25)]"
        />
      )}
      {mapIconUrl ? (
        <GameImage src={mapIconUrl} alt="" className="h-[54px] w-[54px] object-contain opacity-90" />
      ) : (
        <AppLogo size={50} />
      )}
    </div>
  );

  return (
    <div className="relative h-full w-full select-none overflow-hidden bg-hex-black">
      {/* Drag strip at top. With the players shown only over their header, which drags by itself: over its buttons it took their clicks. */}
      <div data-tauri-drag-region className={`absolute inset-x-0 top-0 z-20 ${players ? "h-[12px]" : "h-[40px]"}`} />

      {/* Map background + vignette */}
      {bgUrl && !waiting && (
        <ClientBackground covering>
          <GameImage src={bgUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55" />
        </ClientBackground>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: waiting
            ? "radial-gradient(600px 400px at 50% 45%, rgba(10, 28, 43, 0.45), rgb(var(--hex-black)/0.96) 75%)"
            : "radial-gradient(620px 420px at 50% 48%, rgb(var(--hex-black)/0.45), rgb(var(--hex-black)/0.92) 80%)",
        }}
      />

      {/* Centered status / controls */}
      <FadeSwitch id={players ? "players" : mode} className={`relative z-10 flex h-full w-full flex-col ${players ? "px-[16px] pt-[12px]" : "items-center justify-center px-8 text-center"}`}>
        {players ? (
          <>
            <header data-tauri-drag-region className="flex h-[38px] shrink-0 items-start gap-[12px]">
              {back}
              {mapIconUrl ? <GameImage src={mapIconUrl} alt="" className="h-[30px] w-[30px] object-contain" /> : <AppLogo size={30} />}
              <div className="pointer-events-none min-w-0">
                <h2 className="truncate font-display text-[16px] font-bold leading-[18px] tracking-[0.03em] text-gold-1">{queueLabel || mapLabel}</h2>
                <p className="text-[12px] leading-[15px] text-grey-1">{mode === "loading" ? t("Game is loading") : mapLabel}</p>
              </div>
              <div className="ml-auto flex h-[30px] shrink-0 items-center whitespace-nowrap gap-[14px] text-[13px] tabular-nums text-gold-soft">
                {sample && onSampleMode && <Select value={mode} onChange={(m) => onSampleMode(m as InGameMode)} options={SAMPLE_MODES.map((m) => ({ value: m.mode, label: t(m.label) }))} className="w-[110px]" />}
                <LiveScopeBar game={players} />
                {live && (
                  <>
                    <span>{t("Lv {level}", { level: live.level })}</span>
                    <span>
                      {live.kills} / {live.deaths} / {live.assists}
                    </span>
                    <span>{t("{cs} CS", { cs: live.creepScore })}</span>
                    <span className="font-display text-[18px] font-bold text-gold-1"><MatchClock from={live.gameTime} readAt={readAt} /></span>
                  </>
                )}
                {spectating && (
                  <button type="button" onClick={() => void onQuitSpectate()} className="lol-btn-ghost lol-btn-sm">
                    {t("Quit")}
                  </button>
                )}
              </div>
            </header>
            {/* Arena's players take four rows: only there it scrolls, and shows that it does. */}
            <div className={`h-[656px] shrink-0 overflow-y-auto overflow-x-hidden ${isArena(players) ? "mr-[-12px] pr-[4px] [scrollbar-gutter:stable]" : "[scrollbar-width:none]"}`}>
              <LiveGameBoard tall game={players} onOpen={(p) => void openPlayer(p)} />
            </div>
          </>
        ) : waiting ? (
          <div className="relative flex h-full w-full flex-col items-center justify-center">
            <Spinner size={36} />
            <h2 className="mt-5 font-display text-[18px] font-bold tracking-[0.04em] text-gold-1">
              {mode === "waiting-stats" ? t("Waiting for Stats") : t("Waiting for post-game…")}
            </h2>
            {subtitle && <p className="mt-1.5 text-[12px] text-grey-1">{subtitle}</p>}

            {skipReady && (
              <div className="absolute top-[80%]">
                <button
                  type="button"
                  disabled={skipping}
                  onClick={() => void onSkipWaiting()}
                  className="lol-btn-ghost"
                >
                  {skipping && <Spinner size={13} />}
                  {t(skipLabelKey(mode, sequenceName))}
                </button>
              </div>
            )}
          </div>
        ) : reconnect ? (
          <div className="flex flex-col items-center">
            {emblem}
            <h2 className="font-display text-[20px] font-bold tracking-[0.04em] text-gold-1">
              {mode === "failed-to-launch" ? t("The game failed to launch.") : t("Game is still in progress…")}
            </h2>
            {subtitle && <p className="mt-1.5 text-[13px] text-grey-1">{subtitle}</p>}

            <div className="mt-6 flex items-center gap-[10px]">
              <button
                type="button"
                disabled={reconnecting}
                onClick={() => void onReconnect()}
                className="lol-btn-play"
              >
                {reconnecting && <Spinner size={13} />}
                {t("Reconnect")}
              </button>

              {mode === "failed-to-launch" && (
                <button type="button" onClick={() => void onDismissFailed()} className="lol-btn-ghost">
                  {t("Dismiss")}
                </button>
              )}

              {spectating && (
                <button type="button" onClick={() => void onQuitSpectate()} className="lol-btn-ghost">
                  {t("Quit")}
                </button>
              )}

              {earlyExitEnabled && earlyExitQuitEnabled && (
                <button
                  type="button"
                  disabled={quittingEarly}
                  onClick={() => void onEarlyExit()}
                  className="lol-btn-ghost"
                >
                  {t("Quit")}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center">
            {emblem}
            <h2 className="font-display text-[20px] font-bold tracking-[0.04em] text-gold-1">
              {mode === "loading" ? t("Game is loading") : t("Game is still in progress…")}
            </h2>
            {subtitle && <p className="mt-1.5 text-[13px] text-grey-1">{subtitle}</p>}

            {live && (
              <div className="mt-5 flex items-center gap-4 border border-gold-4/70 bg-hex-black/85 px-4 py-2 text-[12px] text-gold-soft tabular-nums">
                <span className="font-display font-bold text-gold-1">
                  <MatchClock from={live.gameTime} readAt={readAt} />
                </span>
                <span className="h-3 w-px bg-grey-3" />
                <span>{t("Lv {level}", { level: live.level })}</span>
                <span className="h-3 w-px bg-grey-3" />
                <span>
                  {live.kills} / {live.deaths} / {live.assists}
                </span>
                <span className="h-3 w-px bg-grey-3" />
                <span>{t("{cs} CS", { cs: live.creepScore })}</span>
              </div>
            )}

            {spectating && (
              <div className="mt-6">
                <button type="button" onClick={() => void onQuitSpectate()} className="lol-btn-ghost">
                  {t("Quit")}
                </button>
              </div>
            )}
          </div>
        )}
      </FadeSwitch>

      {!players && <div className="absolute left-[16px] top-[12px] z-20">{back}</div>}

      {/* The sample's states; beside the players they are a list in the header. */}
      <div className="absolute bottom-[20px] left-[24px] z-20 flex items-center gap-2">
        {sample && onSampleMode && !players && (
          <div className="flex items-center gap-1 border border-grey-3 bg-hex-black/85 p-1">
            {SAMPLE_MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                onClick={() => onSampleMode(m.mode)}
                className={`px-2 py-0.5 text-[11px] transition-colors ${
                  mode === m.mode
                    ? "bg-grey-4 font-semibold text-gold-1"
                    : "text-grey-1 hover:text-gold-1"
                }`}
              >
                {t(m.label)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
