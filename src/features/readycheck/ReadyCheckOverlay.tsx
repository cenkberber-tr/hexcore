// The client's Match Found screen (rcp-fe-lol-navigation ready-check-root): over the whole window
// while the client's ready check runs. A 530px ring at the window's centre: the queue's map
// picture in a 410px circle, the client's frame, its timer ring (a video the client speeds up to
// end with the check), the mode icon, "MATCH FOUND" with map · queue · team sizes, and under it
// ACCEPT! and DECLINE. After a reply the ring plays the client's accepted or declined video and
// the text says so.
//
// Sizes and art are the client's own (CSS and files from its navigation and static-assets
// plugins). Match Found, hover and the two buttons sound from here (lib/sounds.ts; the plugin keeps
// the client from playing Match Found twice); the ring's own sounds come from the client underneath.
//
// All of it is fetched ahead (art.ts); what still isn't here has a plain ring and button in its place.
//
// Motion: the screen fades in and out, the page behind it dimmed and slightly blurred (the blur
// fades with it); the ring's videos come from the client.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { create } from "zustand";
import { DURATION, EASE, useReduceMotion, ScreenPresence } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import type { GameflowSession } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { ART, loadReadyArt, loadReadyCheck, readyFilm, useReadyArt, type Film } from "./art";

interface ReadyCheck {
  state: string; // "InProgress" | "EveryoneReady" | "StrangerNotReady" | "PartyNotReady" | "Invalid"
  playerResponse: string; // "None" | "Accepted" | "Declined"
  /** Seconds since the check started. */
  timer: number;
  suppressUx?: boolean;
}

interface Session extends GameflowSession {
  gameData?: GameflowSession["gameData"] & { queue?: { id: number; description: string; gameMode: string; type?: string; maximumParticipantListSize?: number } };
}

/** Where a match can be found from: its map's pictures are fetched here. */
const SOON = new Set(["Lobby", "Matchmaking", "ReadyCheck"]);
const AFTER_START_MS = 6000;

const asset = (raw?: string) => lcuAssetUrl(raw && !raw.startsWith("/") ? `/${raw}` : raw);

export function ReadyCheckOverlay() {
  const { data: phase } = useLcuQuery<string>("/lol-gameflow/v1/gameflow-phase", { refetchOn: ["/lol-gameflow/v1/gameflow-phase"] });
  const live = phase === "ReadyCheck";
  const { data: check } = useLcuQuery<ReadyCheck>(live ? "/lol-matchmaking/v1/ready-check" : null, {
    refetchOn: ["/lol-matchmaking/v1/ready-check"],
    retry: false,
    anew: true,
  });
  const { data: liveSession } = useLcuQuery<Session>(SOON.has(phase ?? "") ? "/lol-gameflow/v1/session" : null, { refetchOn: ["/lol-gameflow/v1/session"], retry: false, anew: true });
  const soon = SOON.has(phase ?? "");
  useEffect(() => {
    if (soon) return loadReadyCheck();
    // Not during the opening.
    const id = window.setTimeout(loadReadyCheck, AFTER_START_MS);
    return () => window.clearTimeout(id);
  }, [soon]);
  const maps = liveSession?.map?.assets;
  const mapArt = [maps?.["ready-check-background"], maps?.["game-select-icon-hover"], maps?.["game-select-icon-default"]].join(" ");
  useEffect(() => loadReadyArt(mapArt.split(" ").map((x) => asset(x))), [mapArt]);
  const reduce = useReduceMotion();
  const sample = useSample();
  const shownCheck = sample?.check ?? check;
  const session = sample?.session ?? liveSession;
  const show = !!sample || (live && !!check && check.state === "InProgress" && !check.suppressUx);

  return createPortal(
    <ScreenPresence shown={show && !!shownCheck}>
      {show && shownCheck && (
        <motion.div
          key="ready-check"
          role="dialog"
          aria-modal="true"
          aria-label={t("Match Found")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : DURATION.modal, ease: EASE }}
          className="fixed inset-0 z-[120] flex select-none items-center justify-center bg-black/60 backdrop-blur-[4px]"
        >
          <Ring check={shownCheck} session={session} onReply={sample?.reply} />
        </motion.div>
      )}
    </ScreenPresence>,
    document.body,
  );
}

/** The timer videos at their own size; what overflows the 530px frame is meant to. */
const RING_VIDEO = "absolute h-[554px] w-[552px] max-w-none";

/** One of the ring's films, from its start; the element is the one loaded ahead. */
function RingFilm({ name, film, onEnded }: { name: Film; film?: (v: HTMLVideoElement | null) => void; onEnded?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const given = useRef(film);
  given.current = film;
  useEffect(() => {
    const v = readyFilm(name);
    const done = () => ended.current?.();
    v.className = RING_VIDEO;
    v.playbackRate = 1;
    if (v.currentTime > 0) v.currentTime = 0;
    v.addEventListener("ended", done);
    box.current!.append(v);
    given.current?.(v);
    void v.play().catch(() => undefined);
    return () => {
      v.removeEventListener("ended", done);
      v.pause();
      v.remove();
      given.current?.(null);
    };
  }, [name]);
  return <div ref={box} className="flex h-full w-full items-center justify-center" />;
}

/** The dev app's sample Match Found screen (Debug window); its buttons answer the sample, never the client. */
export const useReadyCheckSample = create<{ on: boolean; check: ReadyCheck; start(): void; stop(): void; reply(accept: boolean): void; tick(): void }>((set) => ({
  on: false,
  check: { state: "InProgress", playerResponse: "None", timer: 0 },
  start: () => set({ on: true, check: { state: "InProgress", playerResponse: "None", timer: 0 } }),
  stop: () => set({ on: false }),
  reply: (accept) => set((s) => ({ check: { ...s.check, playerResponse: accept ? "Accepted" : "Declined" } })),
  tick: () => set((s) => ({ check: { ...s.check, timer: s.check.timer + 1 } })),
}));

/** The sample with ARAM: Mayhem's art, while the dev app shows it. */
function useSample(): { check: ReadyCheck; session: Session | undefined; reply: (accept: boolean) => void } | null {
  const on = useReadyCheckSample((s) => s.on);
  const check = useReadyCheckSample((s) => s.check);
  const { data: maps } = useLcuQuery<{ id: number; gameMode: string; name: string; assets: Record<string, string> }[]>(on ? "/lol-maps/v2/maps" : null);
  const { data: queue } = useLcuQuery<{ id: number; description: string; gameMode: string; maximumParticipantListSize: number }>(on ? "/lol-game-queues/v1/queues/2400" : null, { retry: false });
  // Like the real check it ends on its own: 12 s without a reply, or a few seconds after one.
  useEffect(() => {
    if (!on) return;
    if (check.playerResponse !== "None") {
      const id = window.setTimeout(() => useReadyCheckSample.getState().stop(), 3000);
      return () => window.clearTimeout(id);
    }
    const id = window.setInterval(() => {
      const { check, tick, stop } = useReadyCheckSample.getState();
      if (check.timer >= 12) stop();
      else tick();
    }, 1000);
    return () => window.clearInterval(id);
  }, [on, check.playerResponse]);
  if (!on) return null;
  const map = maps?.find((m) => m.id === 12 && m.gameMode === (queue?.gameMode ?? "KIWI")) ?? maps?.find((m) => m.id === 12);
  return {
    check,
    session: map ? { phase: "ReadyCheck", map, gameData: { queue: queue ?? undefined } } : undefined,
    reply: (accept) => useReadyCheckSample.getState().reply(accept),
  };
}

function Ring({ check, session, onReply }: { check: ReadyCheck; session: Session | undefined; onReply?: (accept: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const response = check.playerResponse;
  const accepted = response === "Accepted";
  const declined = response === "Declined";
  const responded = accepted || declined;
  const [ring, setRing] = useState<Film>(accepted ? "accepted-idle" : declined ? "declined" : "countdown");
  useEffect(() => {
    if (accepted) setRing((r) => (r === "countdown" ? "accepted-intro" : r));
    else if (declined) setRing("declined");
  }, [accepted, declined]);

  // The client's timer: the countdown video is sped up so that it ends with the check.
  const countdown = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = countdown.current;
    if (!v || !check.timer) return;
    const rate = (v.duration - v.currentTime) / (v.duration - check.timer);
    v.playbackRate = Number.isFinite(rate) && rate > 0.0625 ? rate : 1;
  }, [check.timer]);

  const assets = session?.map?.assets ?? {};
  const background = asset(assets["ready-check-background"]);
  const icon = asset(declined ? assets["game-select-icon-default"] : assets["game-select-icon-hover"]);
  const art = useReadyArt();
  const [frame, map, mode, plate, plateHover] = [art[ART.frame], (background && art[background]) || art[ART.background], icon && art[icon], art[responded ? ART.acceptDisabled : ART.accept], art[ART.acceptHover]];
  // The sample's map isn't known before.
  useEffect(() => loadReadyArt([background, icon]), [background, icon]);
  const queue = session?.gameData?.queue;
  const perTeam = queue?.maximumParticipantListSize;

  useEffect(() => playSound("matchFound"), []);

  const reply = async (accept: boolean) => {
    playSound(accept ? "accept" : "decline");
    if (onReply) return onReply(accept);
    setBusy(true);
    try {
      await lcu.post(`/lol-matchmaking/v1/ready-check/${accept ? "accept" : "decline"}`);
    } catch (e) {
      notify.error(t("Could not reply to the ready check"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex h-[530px] w-[530px] flex-col items-center justify-center text-gold-1">
      {/* The map, in the client's circle. */}
      <div
        className={`absolute left-[calc(50%-205px)] top-[calc(50%-205px)] h-[410px] w-[410px] overflow-hidden rounded-full bg-hex-black bg-cover [clip-path:inset(0_0_8px_0)] bg-center transition-[filter] duration-300 ${declined ? "grayscale" : ""}`}
        style={map ? { backgroundImage: `url("${map}")` } : undefined}
      />
      {frame ? (
        <div className="absolute inset-0 bg-no-repeat" style={{ backgroundImage: `url("${frame}")` }} />
      ) : (
        <div className="absolute left-[calc(50%-211px)] top-[calc(50%-211px)] h-[422px] w-[422px] rounded-full border-[3px] border-gold-4" />
      )}
      {/* The timer ring: one video per state, as the client's state machine plays them, at their
          own 552×554 size centred on the 530px frame (Tailwind's base style would shrink a video
          to its box, which pulled the ring inside the frame). */}
      <div className="pointer-events-none absolute inset-0 top-[2px] flex items-center justify-center">
        <RingFilm key={ring} name={ring} film={(v) => void (countdown.current = ring === "countdown" ? v : null)} onEnded={() => setRing((r) => (r === "accepted-intro" ? "accepted-idle" : r))} />
      </div>

      <div className="relative flex flex-col items-center">
        <div className="relative h-[92px] w-[92px]">{mode && <img src={mode} alt="" draggable={false} className="w-full" />}</div>
        <div className="relative h-[80px] w-[300px] text-center">
          {!responded ? (
            <>
              <div className="mx-auto mt-[10px] font-display text-[30px] font-bold uppercase leading-[32px] tracking-[0.05em] text-gold-1">{t("Match Found")}</div>
              <div className="mt-[5px] text-[12px] leading-[16px] tracking-[0.1em] text-grey-1">
                {session?.map?.name}
                {queue?.description && (
                  <>
                    <span className="mx-[0.3em] inline-block">•</span>
                    {queue.description}
                  </>
                )}
                {!!perTeam && (
                  <>
                    <span className="mx-[0.3em] inline-block">•</span>
                    {t("{n} - {n}", { n: perTeam })}
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="mx-auto mt-[10px] font-display text-[30px] font-bold uppercase leading-[32px] tracking-[0.05em] text-gold-1">
                {accepted ? t("Accepted!") : t("Declined")}
              </div>
              {accepted && <div className="mt-[5px] text-[12px] leading-[16px] tracking-[0.1em] text-grey-1">{t("Waiting for other players…")}</div>}
            </>
          )}
        </div>
      </div>

      {/* ACCEPT! and DECLINE, over the ring's bottom edge. The client's accept is a div: its text
          starts 20px down; a button centres its content, so it is aligned to the top here. DECLINE is
          the client's 32px flat button: the pair is placed from the bottom, so a taller one lifted
          ACCEPT! out of the frame's plate (its gold top line is at 432px). */}
      <div data-sound="none" className="absolute bottom-[-11px] left-[calc(50%-150px)] flex w-[300px] flex-col items-center">
        <button
          type="button"
          disabled={responded || busy}
          onClick={() => void reply(true)}
          onMouseEnter={() => !responded && !busy && playSound("acceptHover")}
          className="group relative flex h-[70px] w-[212px] items-start justify-center pt-[20px] text-center font-display text-[18px] font-bold uppercase leading-[22px] tracking-[0.05em] text-[rgb(var(--cool-text))] enabled:hover:text-teal-1 disabled:cursor-default disabled:text-grey-2"
        >
          <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={plate ? { backgroundImage: `url("${plate}")` } : undefined} />
          {!plate && <span aria-hidden className="absolute inset-x-[6px] bottom-[14px] top-[8px] border-2 border-gold-4 bg-hex-black" />}
          {!responded && plateHover && <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover:opacity-100" style={{ backgroundImage: `url("${plateHover}")` }} />}
          <span className="relative">{t("Accept!")}</span>
        </button>
        <button
          type="button"
          disabled={responded || busy}
          onClick={() => void reply(false)}
          className={`mt-[8px] h-[32px] w-[120px] border border-gold-2 bg-grey-4 font-display text-[14px] font-bold uppercase tracking-[0.075em] text-gold-soft transition-[opacity,color,border-color] duration-100 enabled:hover:border-gold-1 enabled:hover:text-gold-1 ${responded ? "opacity-0" : ""}`}
        >
          {t("Decline")}
        </button>
      </div>
    </div>
  );
}
