// The client's opening of a draft with assigned positions: Summoner's Rift lights up from your
// side, then one after the other each teammate's path runs out and their pin drops on it, with a
// sound each. Same videos, places and times as the client's (position-assignment-intro). The map
// and pins then stay, dimmed, behind the grid until a champion takes the background.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { GameImage } from "@/components/ui";
import { EASE, useReduceMotion } from "@/components/motion";
import { playSound, type SoundName } from "@/lib/sounds";
import type { ChampSelectPlayer } from "@/lib/types";
import { t } from "@/i18n";
import { CS_ART } from "./art";
import { introLength, pinDelay, pinsOf, type MapSide, type Pin } from "./positionPins";
import { laneName } from "./TeamColumn";

/** Where each pin stands: middle and top of its box, at 1280x720. */
const PIN_AT: Record<MapSide, Record<string, [left: number, top: number]>> = {
  blue: { top: [422, -217], jungle: [494, -180], middle: [561, -125], bottom: [679, -24], bottom2: [736, -16] },
  red: { top: [533, -273], jungle: [620, -246], middle: [662, -185], bottom: [838, -145], bottom2: [845, -108] },
};
const PATH_AT: Record<MapSide, Record<string, [left: number, top: number]>> = {
  blue: { top: [314, 136], jungle: [314, 212], middle: [314, 236], bottom: [312, 368] },
  red: { top: [445, 136], jungle: [580, 137], middle: [600, 127], bottom: [762, 140] },
};
const LANES = ["top", "jungle", "middle", "bottom"];

let ahead: HTMLVideoElement[] = [];
/** Loads the videos and map before a draft (3 MB once), so the opening starts on time. */
export function loadPositionIntro() {
  if (ahead.length) return;
  ahead = (["blue", "red"] as const).flatMap((side) => {
    new Image().src = CS_ART.positionMap(side);
    return [CS_ART.mapIntro(side), ...LANES.map((lane) => CS_ART.lanePath(side, lane))];
  }).concat(CS_ART.pinIntro(true), CS_ART.pinIntro(false)).map((src) => {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.src = src;
    return v;
  });
}

/** A video not loaded by its time may still come this much late. */
const GRACE_MS = 700;

/**
 * Plays from `delay` ms on and keeps its last frame; nothing shows before. `onMissing` is called
 * if it still can't play a moment later, so something still can stand in for it.
 */
function Clip({ src, delay, className, style, onMissing }: { src: string; delay: number; className?: string; style?: React.CSSProperties; onMissing?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const missing = useRef(onMissing);
  missing.current = onMissing;
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let late = 0;
    const start = () => {
      window.clearTimeout(late);
      setOn(true);
      v.play().catch(() => missing.current?.());
    };
    const id = window.setTimeout(() => {
      if (v.readyState >= 2) return start();
      v.addEventListener("loadeddata", start, { once: true });
      late = window.setTimeout(() => {
        v.removeEventListener("loadeddata", start);
        missing.current?.();
      }, GRACE_MS);
    }, Math.max(0, delay));
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(late);
      v.removeEventListener("loadeddata", start);
    };
  }, [delay]);
  return <video ref={ref} src={src} muted playsInline preload="auto" disablePictureInPicture className={`absolute max-w-none ${className ?? ""}`} style={{ ...style, visibility: on ? "visible" : "hidden" }} />;
}

function PinMark({ pin, side, animate, behind }: { pin: Pin; side: MapSide; animate: boolean; behind: number }) {
  const [still, setStill] = useState(!animate);
  const [left, top] = PIN_AT[side][pin.lane === "bottom" && pin.lanePosition % 2 === 0 ? "bottom2" : pin.lane]!;
  const [w, h] = pin.me ? [138, 532] : [86, 506];
  const at = Math.max(0, pinDelay(pin.slot) - behind);
  return (
    <div className="absolute" style={{ left, top, width: w, height: h, zIndex: pin.me ? 1 : 0, transform: pin.me ? "translate(-50%,-4%)" : "translateX(-50%)" }}>
      {animate && !still && <Clip src={CS_ART.pinIntro(pin.me)} delay={at + 130} className="inset-0" onMissing={() => setStill(true)} />}
      <div className="absolute inset-x-0 top-[97%] flex -translate-y-full justify-center">
        <motion.img
          src={CS_ART.pin(pin.me)}
          alt=""
          initial={{ opacity: 0 }}
          animate={{ opacity: still ? 1 : 0 }}
          transition={{ duration: 0.2 }}
          className={pin.me ? "h-[116px] w-[66px]" : "relative top-[3px] h-[64px] w-[46px]"}
        />
        <motion.img
          src={CS_ART.position(pin.position)}
          alt=""
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.1, delay: animate ? (at + 130 + 350) / 1000 : 0 }}
          className={`absolute ${pin.me ? "top-[17px] h-[29px] w-[29px]" : "top-[13px] h-[16px] w-[16px]"}`}
        />
      </div>
    </div>
  );
}

/**
 * Whether the opening is playing. Decided once, at the first timer the client gives: only at the
 * start of planning, so coming back to the page (or a reload) goes straight to the grid.
 */
export function usePositionIntro(hasPosition: boolean, phase: string, timeLeft: number, total: number) {
  const reduce = useReduceMotion();
  const plan = useRef<ReturnType<typeof introLength> | null>(null);
  if (!plan.current && phase && total > 0) plan.current = introLength({ hasPosition, phase, timeLeft, total, reduce });
  const { animate, length, behind } = plan.current ?? { animate: false, length: 0, behind: 0 };
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (length === 0) return;
    const id = window.setTimeout(() => setDone(true), length);
    return () => window.clearTimeout(id);
  }, [length]);
  return { playing: length > 0 && !done && phase === "PLANNING", animate, behind, skip: () => setDone(true) };
}

/**
 * The map and its pins. The videos play only if it is first shown during the opening: hidden by a
 * champion and back again (as when the bans start), it comes back still.
 */
function MapArt({ side, pins, opening, behind }: { side: MapSide; pins: Pin[]; opening: boolean; behind: number }) {
  const [animate] = useState(opening);
  return (
    <>
      <GameImage src={CS_ART.positionMap(side)} alt="" className="absolute inset-0 h-full w-full" />
      {animate && (
        <>
          <Clip src={CS_ART.mapIntro(side)} delay={0} className="inset-0 h-full w-full" />
          {pins.map((p) => {
            const [left, top] = PATH_AT[side][p.lane]!;
            return <Clip key={p.slot} src={CS_ART.lanePath(side, p.lane)} delay={pinDelay(p.slot) - behind} style={{ left, top }} />;
          })}
        </>
      )}
      {pins.map((p) => (
        <PinMark key={p.slot} pin={p} side={side} animate={animate} behind={behind} />
      ))}
    </>
  );
}

export function PositionMap({ team, local, shown, intro }: { team: ChampSelectPlayer[]; local: number; shown: boolean; intro: { playing: boolean; animate: boolean; behind: number; skip: () => void } }) {
  const me = team.find((p) => p.cellId === local);
  const side: MapSide = me?.team === 2 ? "red" : "blue";
  const pins = pinsOf(team, local);
  const mine = pins.find((p) => p.me);
  const { playing, animate, behind } = intro;

  // Each pin's sound as it drops. The client plays the same ones; the plugin lets one of them be heard.
  const slots = pins.map((p) => (p.me ? `${p.slot}m` : p.slot)).join(",");
  const sounding = playing && animate;
  useEffect(() => {
    if (!sounding) return;
    const ids = slots.split(",").map((s) => {
      const slot = parseInt(s, 10);
      const name = (s.endsWith("m") ? "pinMe" : `pinAlly${slot}`) as SoundName;
      return window.setTimeout(() => playSound(name), Math.max(0, pinDelay(slot) - behind) + 130);
    });
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [sounding, slots, behind]);

  if (!mine) return null;
  return (
    <>
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div
            key="map"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, filter: playing ? "brightness(1)" : "brightness(0.35)" }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: EASE }}
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <MapArt side={side} pins={pins} opening={playing && animate} behind={behind} />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {playing && (
          // A click goes on to the grid at once.
          <motion.div key="text" exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={intro.skip} className="absolute bottom-[110px] left-[304px] right-[304px] top-[96px] z-10">
            {[
              { text: me?.isAutofilled ? t("Autofill") : t("You were assigned"), className: "text-[18px] font-medium italic leading-[22px]", after: 90 },
              { text: laneName(mine.position), className: "text-[30px] font-bold uppercase leading-[32px]", after: 220 },
            ].map((line, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, scale: 2 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2, delay: animate ? (Math.max(0, pinDelay(mine.slot) - behind) + line.after) / 1000 : 0.15 * (i + 1) }}
                className={`absolute inset-x-0 text-center font-display text-[#f0e6d2] ${line.className}`}
                style={{ bottom: i === 0 ? 92 : 60 }}
              >
                {line.text}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
