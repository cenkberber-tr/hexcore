// What plays between the banners: the mastery crest changing, the challenge crystal with its five
// categories, the honor emblem. Positions, files and times (seconds) are the client's.
import { ClientBackground } from "@/components/layout/ClientBackground";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { EASE } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { masteryScene, type Category, type ChallengeUp, type HonorUp, type MasteryUp, type RankUp } from "@/lib/celebrations";
import { profileIconUrl, rankEmblemUrl } from "@/lib/assets";
import type { CurrentSummoner } from "@/lib/types";
import { t } from "@/i18n";

export const STATIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default";
const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";

/** A silent video that starts `delay` seconds after it is drawn and stays on its last frame. */
function Clip({ src, delay = 0, loop, className, style, onEnded }: { src: string; delay?: number; loop?: boolean; className?: string; style?: CSSProperties; onEnded?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const id = window.setTimeout(() => void ref.current?.play().catch(() => undefined), delay * 1000);
    return () => window.clearTimeout(id);
  }, [delay, src]);
  return <video ref={ref} src={src} muted playsInline preload="auto" loop={loop} onEnded={onEnded} className={className} style={style} />;
}

// ---------------------------------------------------------------------------
// Champion mastery

const SETS = "/lol-champion-mastery/v1/local-player/champion-mastery-sets-and-rewards";

export function MasteryScene({ c, still }: { c: MasteryUp; still: boolean }) {
  const { data } = useLcuQuery<{ customRewards?: { rewardValue?: string; level?: number | string }[] }>(SETS, { retry: false });
  const title = data?.customRewards?.some((r) => String(r.rewardValue).toUpperCase() === "TITLE" && Number(r.level) === c.level);
  const scene = masteryScene(c.level);
  const plate = "absolute left-[590px] top-[144px] w-[100px] text-center font-display text-[42px] font-bold leading-[28px] text-white [text-shadow:0_2px_18px_rgba(247,126,255,0.95)]";
  return (
    <>
      {still ? (
        <div className="absolute inset-0 mt-[-90px] flex items-center justify-center">
          <img src={`${SHARED}/mastery-${Math.min(c.level, 10)}.png`} alt="" draggable={false} className="w-[355px]" />
        </div>
      ) : (
        <Clip src={`${STATIC}/videos/champion-mastery/cm-celebration-level-${scene.video}.webm`} className="absolute left-0 top-[-35px] h-[720px] w-[1280px] max-w-none" />
      )}
      {!still && scene.plateBefore !== null && (
        <motion.div initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: 2.9, duration: 0.5 }} className={plate}>
          {scene.plateBefore}
        </motion.div>
      )}
      {!still && scene.plateAfter !== null && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: scene.plateAt, duration: 0.5 }} className={plate}>
          {scene.plateAfter}
        </motion.div>
      )}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: still ? 0 : scene.textAt, duration: still ? 0 : 1, ease: "easeOut" }}
        className="absolute inset-x-0 bottom-[130px] flex flex-col items-center px-[40px] text-center"
      >
        <h3 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-soft">{t("Mastery level {n}", { n: c.level })}</h3>
        <p className="mt-[15px] text-[14px] leading-[20px] tracking-[0.025em] text-grey-1">
          {title ? t("You have reached mastery level {n} and unlocked the champion title.", { n: c.level }) : t("You have reached mastery level {n}.", { n: c.level })}
        </p>
        <p className="text-[14px] leading-[20px] tracking-[0.025em] text-grey-1">{c.level < 4 ? t("Keep playing games to level up the crest.") : t("Advance milestones to acquire Marks of Mastery to level up.")}</p>
      </motion.div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Challenges

/** Round the crystal; `at` is when each changes its level. */
const TILES: { name: Category; file: string; left: number; top: number; at: number }[] = [
  { name: "teamwork", file: "teamwork", left: 710, top: 228, at: 2.85 },
  { name: "veterancy", file: "veterancy", left: 431, top: 413, at: 2.89 },
  { name: "imagination", file: "innovation", left: 654, top: 413, at: 2.99 },
  { name: "collection", file: "collection", left: 366, top: 236, at: 3.05 },
  { name: "expertise", file: "expertise", left: 540, top: 99, at: 3.12 },
];
const METAL: Record<string, string> = {
  IRON: "linear-gradient(0deg,#675853,#806f6e)",
  BRONZE: "linear-gradient(0deg,#855f4a,#a77d65)",
  SILVER: "linear-gradient(0deg,#6a878a,#bdd0d4)",
  GOLD: "linear-gradient(12deg,#95712c 37%,#ffe7b8 49%,#d3b683 81%)",
  PLATINUM: "linear-gradient(12deg,#40a09f 37%,#cffdf9 49%,#aad2cf 81%)",
  DIAMOND: "linear-gradient(12deg,#2f4a92 37%,#dce7fd 49%,#c4d7fa 81%)",
  MASTER: "linear-gradient(12deg,#794b85 37%,#e6e1f1 49%,#f5cfff 81%)",
  GRANDMASTER: "linear-gradient(12deg,#ea5a2c 37%,#fefdff 49%,#ead5d0 81%)",
  CHALLENGER: "linear-gradient(12deg,#66a1e5 37%,#e7f1ff 49%,#cbfdff 81%)",
};
/** How far the one flare video's colour is turned for each level. Iron has no videos. */
const FLARE: Record<string, number> = { BRONZE: 150, SILVER: 340, GOLD: 165, PLATINUM: 280, DIAMOND: 10, MASTER: 75, GRANDMASTER: 120, CHALLENGER: 300 };

export function ChallengeScene({ c, still }: { c: ChallengeUp; still: boolean }) {
  const art = `${STATIC}/images/challenges-shared`;
  const level = c.level.toLowerCase();
  const film = !still && c.level in FLARE;
  const fade = (delay: number, duration = 0.4) => (still ? { duration: 0 } : { delay, duration, ease: EASE });
  return (
    <>
      <ClientBackground>
        <motion.img initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade(2)} src={`${art}/vgn_crs_bg_squarebg.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
      </ClientBackground>
      <div className="absolute inset-0 flex items-center justify-center">
        <motion.img
          initial={{ opacity: 0, rotate: 0 }}
          animate={{ opacity: 1, rotate: still ? 0 : 360 }}
          transition={{ opacity: fade(2), rotate: still ? { duration: 0 } : { duration: 60, ease: "linear", repeat: Infinity } }}
          src={`${art}/vgn_crs_tick_intro.png`}
          alt=""
          draggable={false}
          className="h-[395px] w-[391px]"
        />
      </div>
      {!still && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.5, 0.5, 0] }}
          transition={{ delay: 3.3, duration: 3.4, times: [0, 0.05, 0.85, 1] }}
          className="absolute inset-x-0 top-[104px] h-[512px] bg-black"
        />
      )}
      {TILES.map((x) => {
        const mask = `url(${art}/categories/${x.file}.png) center / contain no-repeat`;
        const { from, to } = c.tiles[x.name];
        const metal = (tier: string) => ({ background: METAL[tier] ?? METAL.IRON, mask, WebkitMask: mask });
        return (
          <motion.div
            key={x.name}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={fade(2)}
            className="absolute flex h-[200px] w-[200px] items-center justify-center"
            style={{ left: x.left, top: x.top }}
          >
            <img src={`${art}/vgn_crs_icn_square.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
            <motion.span initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={fade(2.4, 0.5)} className="relative h-[30px] w-[30px]">
              <motion.span initial={{ opacity: 1 }} animate={{ opacity: from === to ? 1 : 0 }} transition={fade(x.at + 0.38, 0.25)} className="absolute inset-0" style={metal(from)} />
              {from !== to && (
                <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1, scale: still ? 1 : [1, 1.35, 1] }} transition={fade(x.at + 0.38, 0.45)} className="absolute inset-0" style={metal(to)} />
              )}
            </motion.span>
          </motion.div>
        );
      })}
      {film ? (
        <>
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ opacity: { delay: 2, duration: 0.43 }, scale: { delay: 2, duration: 1.2, ease: EASE } }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <Clip src={`${STATIC}/videos/challenges/crystal-levels/${level}.webm`} delay={3.3} className="h-[720px] w-[900px]" />
          </motion.div>
          <div className="absolute inset-0 flex items-center justify-center mix-blend-screen">
            <Clip src={`${STATIC}/videos/challenges/vgn_crs_flare.webm`} delay={3.3} className="h-[720px] w-[900px]" style={{ filter: `hue-rotate(${FLARE[c.level]}deg)` }} />
          </div>
        </>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade(2)} className="absolute inset-0 mt-[15px] flex items-center justify-center">
          <img src={`${art}/crystal_${level}.png`} alt="" draggable={false} className="h-[184px] w-[184px]" />
        </motion.div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Ranked

/** The old crest breaks up, the new one is made, and it stays as a picture; your name comes in under it. */
export function RankScene({ c, still }: { c: RankUp; still: boolean }) {
  const [step, setStep] = useState<"from" | "to" | "done">(still ? "done" : "from");
  const to = useRef<HTMLVideoElement>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true });
  /** As in the client, the next part starts a moment before this one ends. */
  const before = (video: HTMLVideoElement, seconds: number, go: () => void) => {
    timers.current.push(window.setTimeout(go, Math.max(0, (video.duration - video.currentTime - seconds) * 1000)));
  };
  const film = `${STATIC}/videos/ranked/tier-promotion`;
  const place = "absolute left-0 top-0 h-[720px] w-[1280px] max-w-none";
  return (
    <>
      {step === "done" && <img src={rankEmblemUrl(c.tier)} alt="" draggable={false} className={place} />}
      {step === "from" && (
        <motion.video
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25 }}
          src={`${film}-from-${(c.from ?? "unranked").toLowerCase()}.webm`}
          autoPlay
          muted
          playsInline
          onPlaying={(e) =>
            before(e.currentTarget, 0.1, () => {
              setStep("to");
              void to.current?.play().catch(() => setStep("done"));
            })
          }
          onError={() => setStep("done")}
          className={place}
        />
      )}
      {!still && (
        <video ref={to} src={`${film}-to-${c.tier.toLowerCase()}.webm`} muted playsInline preload="auto" onPlaying={(e) => before(e.currentTarget, 0.15, () => setStep("done"))} onError={() => setStep("done")} className={place} style={{ opacity: step === "from" ? 0 : 1 }} />
      )}
      {me && (
        <motion.div
          initial={{ opacity: 0, y: still ? 0 : 9 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: still ? 0 : c.nameAt, duration: still ? 0 : 0.2, ease: "easeIn" }}
          className="absolute inset-x-0 top-[522px] flex items-center justify-center font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1"
        >
          <span className="mr-[10px] h-[36px] w-[36px] rounded-full bg-gradient-to-b from-gold-3 to-gold-5 p-[3px] shadow-[0_0_1px_#000]">
            <img src={profileIconUrl(me.profileIconId)} alt="" className="h-full w-full rounded-full" />
          </span>
          {me.gameName}
          <span className="ml-[6px]">#{me.tagLine}</span>
        </motion.div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Honor

/** Centred in the window, then moved as the client's own offsets do (`margin: auto` with them). */
const placed = (width: number, height: number, left = 0, top = 0) => ({ position: "absolute" as const, margin: "auto", left, right: 0, top, bottom: 0, width, height, maxWidth: "none" });
/** [left, top] of the emblem's video, and [size, top] of its still picture, by level. */
const EMBLEM: readonly (readonly [number, number])[] = [[4, 45], [-4, 0], [-16, -54], [-15, -54], [-12, -54], [11, -66]];
const EMBLEM_STILL: readonly (readonly [number, number])[] = [[300, -95], [300, -95], [275, -119], [304, -108], [345, -103], [377, -103]];
const CHECKPOINT_STILL: Record<number, readonly [number, number]> = { 2: [420, 162], 3: [500, 206], 4: [450, 245] };
const EMBELLISHMENT_TOP: Record<number, number> = { 2: -64, 3: -14, 4: 29 };
/** The smoke behind the emblem takes the level's colour. */
const SMOKE = ["hue-rotate(270deg)", "hue-rotate(270deg)", "hue-rotate(270deg)", "none", "hue-rotate(90deg)", "hue-rotate(200deg) brightness(0.85) saturate(1.75)"];

/** An intro once, then its loop; the loop is loaded from the start, so nothing blinks between them. */
function IntroLoop({ intro, loop, style }: { intro: string | null; loop: string | null; style: CSSProperties }) {
  const [looping, setLooping] = useState(intro === null);
  const loopRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (looping) void loopRef.current?.play().catch(() => undefined);
  }, [looping]);
  return (
    <>
      {loop && <video ref={loopRef} src={loop} muted playsInline loop preload="auto" style={{ ...style, opacity: looping ? 1 : 0 }} />}
      {intro && <Clip src={intro} onEnded={() => loop && setLooping(true)} style={{ ...style, opacity: looping ? 0 : 1 }} />}
    </>
  );
}

export function HonorScene({ c, still }: { c: HonorUp; still: boolean }) {
  const film = (name: string) => `${STATIC}/videos/honor/celebration/${name}.webm`;
  const picture = (name: string) => `${STATIC}/images/honor/celebration/${name}.png`;
  const [left, top] = EMBLEM[c.level]!;
  const [size, stillTop] = EMBLEM_STILL[c.level]!;
  const step = c.scene === "checkpoint" && c.checkpoint >= 1 && c.checkpoint <= 3 ? `${c.level}-${c.checkpoint}_checkpoint` : null;
  const stepStill = CHECKPOINT_STILL[c.level];
  const emblemIntro = c.scene === "levelup" ? film(`${c.level}_levelup_intro`) : c.scene === "unlock" ? film(`${c.level}_unlock`) : null;
  return (
    <>
      <img src={picture("midground")} alt="" draggable={false} className="absolute inset-0 h-full w-full" style={{ filter: SMOKE[c.level] }} />
      {c.scene === "levelup" && c.level in EMBELLISHMENT_TOP && (
        <motion.img
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={still ? { duration: 0 } : { delay: 2, duration: 2, ease: "easeIn" }}
          src={picture(`${c.level}_embellishment`)}
          alt=""
          draggable={false}
          style={placed(600, 650, 0, EMBELLISHMENT_TOP[c.level])}
        />
      )}
      {c.scene === "checkpoint" && <img src={picture(`${c.level}_frame`)} alt="" draggable={false} style={placed(600, 650, 4, 10)} />}
      {still ? (
        <>
          <img src={picture(`${c.level}_levelup_low_spec_shadowless`)} alt="" draggable={false} style={placed(size, size, 0, stillTop)} />
          {step && stepStill && <img src={picture(`${step}_low_spec`)} alt="" draggable={false} style={placed(stepStill[0], stepStill[0], 0, stepStill[1])} />}
        </>
      ) : (
        <>
          {/* Level 0 has no loop: its unlock stays on the last frame. */}
          <IntroLoop intro={emblemIntro} loop={c.level > 0 ? film(`${c.level}_levelup_loop`) : null} style={placed(448, 418, left, top)} />
          {c.scene === "levelup" && c.level >= 3 && <Clip src={film(`${c.level}_checkpoint_outro`)} style={placed(600, 650, 4, 10)} />}
          {step && <IntroLoop intro={film(`${step}_intro`)} loop={film(`${step}_loop`)} style={placed(600, 650, 4, 10)} />}
        </>
      )}
      {c.emblem && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={still ? { duration: 0 } : { delay: 3.1, duration: 0.3 }} className="absolute inset-x-0 top-[526px] px-[40px] text-center">
          <h3 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{c.emblem.title}</h3>
          <p className="mt-[6px] text-[14px] leading-[20px] tracking-[0.025em] text-grey-1">{c.emblem.body}</p>
        </motion.div>
      )}
    </>
  );
}
