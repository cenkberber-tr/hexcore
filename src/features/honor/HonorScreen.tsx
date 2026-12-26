// The client's post-game honor voting ceremony (phase PreEndOfGame, sequence "honor-vote").
// Measured from rcp-fe-lol-postgame at 1280×720: title + vote tooltip, remaining heart/diamond
// slots, 206×288 ally cards (teal-gold border) above 162×228 opponent cards (crimson-grey border),
// and the round Next button with countdown below.

import { ClientBackground } from "@/components/layout/ClientBackground";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { EASE, Pop, useReduceMotion } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { RoundButton } from "@/features/postgame/RoundButton";
import { useChampions, useSummoners } from "@/hooks/useGameData";
import { errorMessage } from "@/lib/format";
import {
  candidateSplashUrl,
  cardEntranceDelay,
  DEFAULT_TIME_TO_VOTE_MS,
  formatCountdown,
  HONOR_ASSETS,
  POST_VOTING_DELAY_MS,
  POST_VOTING_DELAY_REDUCED_MS,
  votesRemaining,
  votingSlots,
  type HonorBallot,
  type HonorCandidate,
} from "@/lib/honor";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import { WindowControls } from "@/shell/ShellParts";
import { useHonor } from "@/stores/honor";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

function HonorTooltip() {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="relative ml-[6px] flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={t("HONOR VOTES UPDATE")}
        className="flex h-[20px] w-[20px] items-center justify-center opacity-85 transition-opacity hover:opacity-100"
      >
        <img src={HONOR_ASSETS.tooltipIcon} alt="" className="h-[20px] w-[20px]" draggable={false} />
      </button>
      <Pop
        show={open}
        className="pointer-events-none absolute left-1/2 top-[28px] z-[150] w-[260px] -translate-x-1/2 border border-gold-4 bg-hex-black/95 p-3 text-left shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
      >
        <div className="font-display text-[12px] font-bold uppercase tracking-[0.06em] text-gold-1">
          {t("HONOR VOTES UPDATE")}
        </div>
        <div className="mt-1.5 space-y-2 font-body text-[12px] leading-[17px] text-[#a09b8c]">
          <p>{t("You earn 1 honor vote each game and can store up to 4 total. Unused votes are available next game.")}</p>
          <div>
            <p className="text-gold-soft">{t("Earn additional votes from:")}</p>
            <ul className="mt-1 list-disc pl-5 text-[#a09b8c]">
              <li>{t("Being Honored Last Game")}</li>
              <li>{t("Being Honor Level 5")}</li>
            </ul>
          </div>
        </div>
      </Pop>
    </div>
  );
}

function HonorCard({
  candidate,
  variant,
  index,
  total,
  selected,
  disabled,
  playerName,
  championName,
  reduceMotion,
  onSelect,
}: {
  candidate: HonorCandidate;
  variant: "ally" | "opponent";
  index: number;
  total: number;
  selected: boolean;
  disabled: boolean;
  playerName: string;
  championName: string;
  reduceMotion: boolean;
  onSelect: () => void;
}) {
  const ally = variant === "ally";
  const [videoFailed, setVideoFailed] = useState(false);
  const stillHeart = reduceMotion || videoFailed;
  const roleIcon = HONOR_ASSETS.roleIcon(candidate.role);
  const borderGradient = ally
    ? "linear-gradient(180deg, #16cae5 0%, #3c3c41 100%) 1"
    : "linear-gradient(180deg, #ff2345 0%, #3c3c41 100%) 1";

  return (
    <motion.button
      type="button"
      data-sound="none"
      disabled={disabled || selected}
      onClick={onSelect}
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.36, delay: reduceMotion ? 0 : cardEntranceDelay(index, total, !ally), ease: EASE }}
      className={`group relative flex shrink-0 justify-center bg-[#181e1e] text-center [border-style:solid] [border-width:2px] ${
        ally ? "h-[288px] w-[206px]" : "h-[228px] w-[162px]"
      } ${selected || disabled ? "cursor-default" : "cursor-pointer"} ${selected ? "z-[2]" : "z-[1]"}`}
      style={{ borderImage: borderGradient }}
    >
      {/* Centered skin splash, zoomed by a box with a colour of its own (see "Hover zooms" in index.css). */}
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="absolute inset-0 bg-[#181e1e] transition-transform duration-300 group-enabled:group-hover:scale-[1.03]">
          <GameImage src={candidateSplashUrl(candidate)} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
        </span>
      </span>

      {/* Resting / selected veil */}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-200 ${
          selected ? "opacity-70" : "opacity-20 group-enabled:group-hover:opacity-0"
        }`}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[96px] bg-gradient-to-t from-hex-black/95 via-hex-black/55 to-transparent"
      />

      {/* Hover silver-teal frame */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 [border-style:solid] [border-width:2px] opacity-0 transition-opacity duration-200 group-enabled:group-hover:opacity-100"
        style={{ borderImage: "linear-gradient(180deg, #b2d9db 0%, #5b5a56 100%) 1" }}
      />

      {/* Top-left role badge */}
      {roleIcon && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 z-10 h-[60px] w-[60px]"
          style={{ backgroundImage: "linear-gradient(135deg, rgba(0,0,0,0.3), rgba(0,0,0,0.2) 45%, transparent 60%)" }}
        >
          <img src={roleIcon} alt="" className="absolute left-[8px] top-[8px] h-[20px] w-[20px]" draggable={false} />
        </span>
      )}

      {/* Selected celebration. The video ends on the heart and stays there, so the still heart is
          only for Reduce motion (as the client's low-spec mode) or a video that won't play. It plays
          at its own size (400px) around the card's centre and is free to spill over the edges. */}
      {selected && (
        <span aria-hidden className="pointer-events-none absolute inset-0 z-20">
          {stillHeart ? (
            <img
              src={HONOR_ASSETS.heartMini}
              alt=""
              className={`absolute left-1/2 -translate-x-1/2 ${
                ally ? "top-[170px] h-[64px] w-[64px]" : "top-[136px] h-[48px] w-[48px]"
              }`}
              draggable={false}
            />
          ) : (
            <>
              <span className="honor-card-glow" />
              <video
                src={HONOR_ASSETS.celebrationVideo}
                autoPlay
                muted
                playsInline
                onError={() => setVideoFailed(true)}
                className={`absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 ${
                  ally ? "h-[400px] w-[400px]" : "h-[340px] w-[340px]"
                }`}
              />
            </>
          )}
        </span>
      )}

      {/* Player and champion names */}
      <span className={`pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center px-2 ${ally ? "bottom-[12px]" : "bottom-[6px]"}`}>
        <span
          className={`max-w-full truncate font-display font-bold tracking-[0.03em] transition-colors duration-200 ${
            ally ? "text-[14px] leading-[18px]" : "text-[12px] leading-[16px]"
          } ${selected ? "text-gold-1" : "text-[#a09b8c] group-enabled:group-hover:text-gold-1"}`}
        >
          {playerName}
        </span>
        <span
          className={`max-w-full truncate font-body text-[12px] leading-[18px] transition-colors duration-200 ${
            selected ? "text-[#a09b8c]" : "text-[#7a766e] group-enabled:group-hover:text-[#a09b8c]"
          }`}
        >
          {championName}
        </span>
      </span>
    </motion.button>
  );
}

export default function HonorScreen({
  ballot,
  secondsToVote,
  sample,
}: {
  ballot: HonorBallot;
  secondsToVote?: number;
  sample: boolean;
}) {
  const reduceMotion = useReduceMotion();
  const champs = useChampions();
  const [videoFailed, setVideoFailed] = useState(false);

  const summonerIds = useMemo(
    () => [...ballot.allies, ...ballot.opponents].map((c) => c.summonerId ?? 0).filter((id) => id > 0),
    [ballot],
  );
  const summoners = useSummoners(summonerIds);

  const [localHonored, setLocalHonored] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const initialMs = (secondsToVote && secondsToVote > 0 ? secondsToVote * 1000 : DEFAULT_TIME_TO_VOTE_MS);
  const [timeRemainingMs, setTimeRemainingMs] = useState(initialMs);
  const delayTimer = useRef<number>();
  const finishedRef = useRef(false);
  /** The time ran out and the vote was sent for it: once, a refusal isn't tried again every moment. */
  const timedOut = useRef(false);

  // Reset local vote state when a new game's ballot arrives.
  useEffect(() => {
    setLocalHonored([]);
    setSubmitting(false);
    setTimeRemainingMs(initialMs);
    finishedRef.current = false;
    timedOut.current = false;
    return () => window.clearTimeout(delayTimer.current);
  }, [ballot.gameId, initialMs]);

  const honoredSet = useMemo(() => {
    const s = new Set(ballot.honoredPuuids);
    for (const p of localHonored) s.add(p);
    return s;
  }, [ballot.honoredPuuids, localHonored]);

  const remaining = votesRemaining(ballot.totalVotes, honoredSet.size);
  const slots = votingSlots(ballot.totalVotes, remaining);

  const submitBallot = useCallback(async () => {
    if (sample) {
      useHonor.getState().setSample(null);
      return;
    }
    try {
      await lcu.post("/lol-honor/v1/ballot");
    } catch (firstErr) {
      try {
        await lcu.post("/lol-pre-end-of-game/v1/skip-pre-end-of-game");
      } catch {
        finishedRef.current = false;
        setSubmitting(false);
        notify.error(t("Could not submit honor vote"), errorMessage(firstErr));
      }
    }
  }, [sample]);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setSubmitting(true);
    window.clearTimeout(delayTimer.current);
    void submitBallot();
  }, [submitBallot]);

  useEffect(() => {
    if (sample) playSound("honorIntro");
  }, [sample]);

  // Countdown tick (1 s steps, submits on 0).
  useEffect(() => {
    if (submitting) return;
    if (timeRemainingMs <= 0) {
      if (timedOut.current) return;
      timedOut.current = true;
      finish();
      return;
    }
    const timer = window.setTimeout(() => {
      setTimeRemainingMs((ms) => Math.max(0, ms - 1000));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [submitting, timeRemainingMs, finish]);

  async function honorPlayer(c: HonorCandidate) {
    if (submitting || remaining <= 0 || honoredSet.has(c.puuid)) return;
    playSound(reduceMotion ? "honorVoteShort" : "honorVote");
    const nextCount = honoredSet.size + 1;
    const nextRemaining = votesRemaining(ballot.totalVotes, nextCount);
    setLocalHonored((prev) => (prev.includes(c.puuid) ? prev : [...prev, c.puuid]));

    if (!sample) {
      try {
        await lcu.post("/lol-honor/v1/honor", { recipientPuuid: c.puuid, honorType: "HEART" });
      } catch (e) {
        setLocalHonored((prev) => prev.filter((p) => p !== c.puuid));
        notify.error(t("Could not honor player"), errorMessage(e));
        return;
      }
    }

    if (nextRemaining === 0 && !finishedRef.current) {
      finishedRef.current = true;
      setSubmitting(true);
      const wait = reduceMotion ? POST_VOTING_DELAY_REDUCED_MS : POST_VOTING_DELAY_MS;
      delayTimer.current = window.setTimeout(() => void submitBallot(), wait);
    }
  }

  const nameOf = (c: HonorCandidate) =>
    c.riotIdGameName ||
    c.summonerName ||
    (c.summonerId ? summoners.get(c.summonerId)?.gameName : undefined) ||
    "";

  const champOf = (c: HonorCandidate) => c.championName || champs?.get(c.championId)?.name || "";

  return (
    <div className="relative flex h-full w-full select-none flex-col items-center overflow-hidden bg-hex-black text-gold-2">
      {/* Drag strip & window controls */}
      <div data-tauri-drag-region className="absolute inset-x-0 top-0 z-20 h-[28px]" />
      <div className="absolute right-[4px] top-[4px] z-30">
        <WindowControls />
      </div>

      {/* Ceremony background: the video plays once and stays on its last frame, as in the client. */}
      <ClientBackground covering>
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {!reduceMotion && !videoFailed ? (
            <video
              src={HONOR_ASSETS.bgVideo}
              poster={HONOR_ASSETS.bgStatic}
              autoPlay
              muted
              playsInline
              onError={() => setVideoFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <img src={HONOR_ASSETS.bgStatic} alt="" className="h-full w-full object-cover" draggable={false} />
          )}
        </div>
      </ClientBackground>

      {/* Loaded ahead, so the first vote's celebration starts at once. */}
      {!reduceMotion && <video src={HONOR_ASSETS.celebrationVideo} preload="auto" muted className="hidden" />}

      {/* Header */}
      <div className="relative z-20 mt-[24px] flex items-center justify-center">
        <h1 className="font-display text-[24px] font-bold uppercase leading-[36px] tracking-[0.05em] text-gold-1">
          {t("HONOR PLAYERS")}
        </h1>
        <HonorTooltip />
      </div>

      {/* Votes remaining */}
      <div
        className="relative z-10 mt-[4px] flex h-[24px] items-center justify-center"
        title={t("Honor players who made a positive impact, displayed great resilience, or were just fun to play with.")}
      >
        {/* Both at their own size: the heart's picture is mostly its glow, wider than the slot. */}
        {slots.map((available, idx) => (
          <span key={idx} className="relative mx-[2px] flex h-[24px] w-[24px] items-center justify-center">
            <img
              src={HONOR_ASSETS.diamond}
              alt=""
              className={`absolute h-[20px] w-[21px] max-w-none transition-opacity duration-150 ${available ? "opacity-0" : "opacity-100"}`}
              draggable={false}
            />
            <img
              src={HONOR_ASSETS.heart}
              alt=""
              className={`absolute h-[46px] w-[49px] max-w-none transition-opacity duration-300 ${available ? "opacity-100" : "opacity-0"}`}
              draggable={false}
            />
          </span>
        ))}
      </div>

      {/* Allies (team-1) */}
      <div className="relative flex w-[878px] justify-center gap-[18px] pt-[12px]">
        {ballot.allies.map((c, i) => (
          <HonorCard
            key={c.puuid}
            candidate={c}
            variant="ally"
            index={i}
            total={ballot.allies.length}
            selected={honoredSet.has(c.puuid)}
            disabled={submitting || remaining <= 0}
            playerName={nameOf(c)}
            championName={champOf(c)}
            reduceMotion={reduceMotion}
            onSelect={() => void honorPlayer(c)}
          />
        ))}
      </div>

      {/* Opponents (team-2) */}
      {ballot.opponents.length > 0 && (
        <div className="relative flex w-[878px] justify-center gap-[17px] pt-[12px]">
          {ballot.opponents.map((c, i) => (
            <HonorCard
              key={c.puuid}
              candidate={c}
              variant="opponent"
              index={i}
              total={ballot.opponents.length}
              selected={honoredSet.has(c.puuid)}
              disabled={submitting || remaining <= 0}
              playerName={nameOf(c)}
              championName={champOf(c)}
              reduceMotion={reduceMotion}
              onSelect={() => void honorPlayer(c)}
            />
          ))}
        </div>
      )}

      {/* Footer: Next button + countdown */}
      <div className="relative z-10 mt-[14px] flex flex-col items-center">
        <RoundButton label={t("Continue")} size={36} disabled={submitting} onClick={finish}>
          <ChevronRight size={18} />
        </RoundButton>
        <div
          className={`mt-[4px] font-body text-[14px] leading-[20px] text-[#a09b8c] tabular-nums transition-opacity duration-300 ${
            submitting ? "opacity-0" : "opacity-100"
          }`}
        >
          {formatCountdown(timeRemainingMs)}
        </div>
      </div>

      {sample && (
        <div className="pointer-events-none absolute bottom-[12px] left-[20px] z-20 text-[11px] text-[#7a766e]">
          {t("Sample honor voting")}
        </div>
      )}
    </div>
  );
}
