// The big game mode cards of the Play screen.
import { Fragment, useEffect, useRef, useState } from "react";
import { playSound } from "@/lib/sounds";
import { HoverTip } from "@/components/HoverTip";
import { ModeRewards } from "@/features/client-tools/lobbyParts";
import { t, tk } from "@/i18n";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import { GROUP_LABEL } from "@/features/client-tools/play/queueInfo";
import { type MapInfo, type QueueInfo, asset, modeText, PARTIES, queueFact } from "@/features/client-tools/play/queueInfo";

const RADIO = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-uikit/global/default/btn_icon.png";
/** Team size shown over a game type's name ("5v5"); Arena has none, as in the client. */
const breakLabel = (q: QueueInfo | undefined) => {
  if (!q || q.gameMode === "CHERRY") return "";
  const n = q.numPlayersPerTeam ?? q.maximumParticipantListSize ?? 0;
  return n > 0 && n <= 5 ? `${n}v${n}` : "";
};
/** What a card shows where the client's data has nothing (Training cards). */
interface CardExtra {
  /** The client's own pictures and films for it, by the name their files begin with. */
  art?: string;
  /** Under the description: a picture and a line. */
  note?: { icon: string; text: string };
  /** Shown when the map data has no description. */
  description?: string;
  /** The map data tells of one part of the mode only: the card's own name and description stand for the whole. */
  whole?: boolean;
  /** The queue list under the description (off for a mode with one way to play). */
  queues?: boolean;
}
export const TRAINING_EXTRAS: Record<string, CardExtra> = {
  tutorial: { art: "battletraining", description: tk("Learn the basics in this instructive tutorial flow."), whole: true },
  practice: {
    art: "practicetool",
    description: tk("Practice your favorite champion in this 1-10 player Summoner's Rift training gym!"),
    note: { icon: "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/item-element/free-rotation.png", text: tk("All champions are unlocked when playing solo.") },
    whole: true,
    queues: false,
  },
};
const ownArt = (name: string): Record<string, string> => ({
  ...Object.fromEntries(["active", "default", "hover"].map((s) => [`game-select-icon-${s}`, `${PARTIES}/${name}-${s}.png`])),
  "game-select-icon-intro-video": `${PARTIES}/${name}-intro-video.webm`,
  "game-select-icon-active-video": `${PARTIES}/${name}-active-video.webm`,
});
/**
 * The client's game type cards (rcp-fe-lol-parties .game-type-card): a row of map icons with
 * the team size and name, a line under them, and under the chosen card its description and
 * queues. Five or more cards use the client's compact size, fewer are centred at full size.
 */
export function GameTypeCards({
  groups,
  activeGroup,
  selected,
  mapOf,
  upper,
  label,
  lockOf,
  extras,
  onGroup,
  onQueue,
}: {
  groups: [string, QueueInfo[]][];
  activeGroup: string | undefined;
  selected: QueueInfo | undefined;
  mapOf: (q: QueueInfo | undefined) => MapInfo | undefined;
  upper: boolean;
  label: (q: QueueInfo) => string;
  lockOf?: (q: QueueInfo) => string;
  extras?: Record<string, CardExtra>;
  onGroup: (g: string) => void;
  onQueue: (id: number) => void;
}) {
  const compact = groups.length >= 5;
  return (
    // As in the client the columns (239px, for the description) stand in the middle, not the cards on
    // their left, and the line is as long as they are together.
    <div className={`absolute left-1/2 top-[3px] flex -translate-x-1/2 ${compact ? "w-[97%] justify-between" : "w-max"}`}>
      <hr className="absolute inset-x-0 top-[260px] m-0 border-0 border-t border-[hsla(40,50%,88%,.35)]" />
      {groups.map(([g, list]) => (
        <GameTypeCard
          key={g}
          list={list}
          active={g === activeGroup}
          selected={g === activeGroup ? selected : undefined}
          map={mapOf(g === activeGroup && selected ? selected : list[0])}
          icons={extras?.[g]?.art ? { id: 0, gameMode: "", name: "", assets: ownArt(extras[g]!.art!) } : mapOf(list[0])}
          compact={compact}
          upper={upper}
          title={(!extras?.[g]?.whole && mapOf(list[0])?.gameModeName) || (GROUP_LABEL[g] ? t(GROUP_LABEL[g]!) : (list[0]?.gameMode ?? g))}
          label={label}
          lockOf={lockOf}
          extra={extras?.[g]}
          onPick={() => onGroup(g)}
          onQueue={onQueue}
        />
      ))}
    </div>
  );
}
/**
 * One game type card. `lower={false}` leaves out the description and queues under it (Create
 * Custom's map cards, whose form sits below them instead).
 */
export function GameTypeCard({
  list,
  active,
  selected,
  map,
  icons,
  compact,
  upper,
  title,
  label,
  lockOf,
  extra,
  lower = true,
  onPick,
  onQueue,
}: {
  list: QueueInfo[];
  active: boolean;
  selected: QueueInfo | undefined;
  map: MapInfo | undefined;
  icons: MapInfo | undefined;
  compact: boolean;
  upper: boolean;
  title: string;
  label: (q: QueueInfo) => string;
  /** Why a queue can't be played, or "": it is locked, its reason on hover. */
  lockOf?: (q: QueueInfo) => string;
  extra?: CardExtra;
  lower?: boolean;
  onPick: () => void;
  onQueue: (id: number) => void;
}) {
  const reduceMotion = useReduceMotion();
  const [hover, setHover] = useState(false);
  // The client plays the icon's intro video when a card is chosen, then its lit loop. The
  // intro's last frame and the loop's first are the lit image, so each hand-over happens in one
  // paint with nothing faded: no blink between them.
  const [intro, setIntro] = useState(0);
  const [introDone, setIntroDone] = useState(0);
  const [loopShown, setLoopShown] = useState(false);
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current && !reduceMotion) setIntro((n) => n + 1);
    if (active !== wasActive.current) setLoopShown(false);
    wasActive.current = active;
  }, [active, reduceMotion]);
  const a = icons?.assets ?? {};
  const introUrl = asset(a["game-select-icon-intro-video"]);
  const loopUrl = asset(a["game-select-icon-active-video"]);
  const playing = active && intro > introDone && !!introUrl;
  const frame = compact ? 81 : 105;
  const size = compact ? 73 : 95;
  // The videos are 106px with the 100px image's art 3px in: drawn at exactly that ratio, at
  // a whole-pixel offset like the image, the art sits on the image's pixels (no rounding, no
  // centring transform, either of which moved it a fraction of a pixel against the image).
  const videoSize = (size * 106) / 100;
  const videoBox = { position: "absolute" as const, left: (frame - size) / 2 - (size * 3) / 100, top: (frame - size) / 2 - (size * 3) / 100, width: videoSize, height: videoSize };
  const img = (key: string, on: boolean, fade: boolean) => {
    const url = asset(a[key]);
    return url ? (
      <img
        src={url}
        alt=""
        draggable={false}
        className={`absolute inset-0 m-auto object-contain ${fade ? "transition-opacity duration-100" : ""} ${on ? "opacity-100" : "opacity-0"}`}
        style={{ width: size, height: size }}
      />
    ) : null;
  };
  const video = (src: string, rest: React.VideoHTMLAttributes<HTMLVideoElement>) => (
    <video
      src={src}
      muted
      playsInline
      disablePictureInPicture
      style={videoBox}
      {...rest}
    />
  );
  const brk = extra?.whole ? "" : breakLabel(list[0]);
  return (
    // Without its lower half the column is just the card, so the card's middle is the column's.
    <div className={`relative mt-[30px] flex shrink-0 flex-col items-stretch text-left ${compact ? "w-[180px]" : lower ? "mr-[10px] w-[239px] last:mr-0" : "w-[200px]"}`}>
      <button
        type="button"
        data-sound="none"
        onClick={() => {
          if (!active) playSound("mapClick");
          onPick();
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={`group relative h-[230px] cursor-pointer ${compact ? "w-[170px]" : "w-[200px]"}`}
      >
        {/* The soft light under the chosen card. */}
        <span
          className={`pointer-events-none absolute bottom-0 h-[150px] transition-opacity duration-300 ${active ? "opacity-70" : "opacity-0"} ${compact ? "left-0 w-full" : "-left-[40px] w-[250px]"}`}
          style={{
            backgroundImage:
              "radial-gradient(50% 40% at bottom center, hsla(0,0%,100%,.4) 0, hsla(0,0%,100%,.3) 30%, hsla(0,0%,100%,.05) 80%, hsla(0,0%,100%,.01) 90%, hsla(0,0%,100%,0) 100%)",
          }}
        />
        <span
          className="relative flex h-[230px] flex-col items-center border-b pt-[15px] transition-[border-color] duration-300"
          style={{
            borderImage: active ? "linear-gradient(90deg, hsla(0,0%,100%,0) 0, hsla(0,0%,100%,.5) 20%, #fff 50%, hsla(0,0%,100%,.5) 80%, hsla(0,0%,100%,0)) 1" : undefined,
            borderBottomColor: active ? undefined : "transparent",
          }}
        >
          <span className="relative mb-[15px] shrink-0" style={{ width: frame, height: frame }}>
            {/* Under the intro the card keeps the icon it had until the intro's first frame covers it. */}
            {img("game-select-icon-default", (!active || playing) && !hover, true)}
            {img("game-select-icon-hover", (!active || playing) && hover, true)}
            {/* The lit icon and its videos as one layer. Leaving the card mid-intro fades this layer
                out as it was (the video frame included) instead of dropping the video at once. */}
            <AnimatePresence>
              {active && (
                <motion.span key="lit" className="absolute inset-0" initial={false} exit={{ opacity: 0 }} transition={{ duration: 0.15, ease: EASE }}>
                  {img("game-select-icon-active", !playing, false)}
                  {playing && introUrl && (
                    <Fragment key={intro}>
                      {video(introUrl, { autoPlay: true, onEnded: () => setIntroDone(intro), onError: () => setIntroDone(intro) })}
                    </Fragment>
                  )}
                  {!playing && !reduceMotion && loopUrl &&
                    video(loopUrl, {
                      autoPlay: true,
                      loop: true,
                      // Hidden until it draws, the image showing meanwhile.
                      onPlaying: () => setLoopShown(true),
                      style: { ...videoBox, opacity: loopShown ? 1 : 0 },
                    })}
                </motion.span>
              )}
            </AnimatePresence>
          </span>
          <span className={`relative mb-[5px] h-[18px] font-display text-[14px] font-bold leading-[18px] tracking-[0.0375em] transition-colors duration-300 ${active ? "text-gold-1" : "text-gold-soft"}`}>
            {brk}
          </span>
          <span
            className={`relative mb-[5px] w-full text-center font-display font-bold tracking-[0.05em] transition-colors duration-300 ${compact ? "text-[22px]" : "text-[24px]"} leading-[28px] ${upper ? "uppercase" : ""} ${
              active ? "text-gold-1" : "text-gold-soft group-hover:text-gold-1"
            }`}
            style={{ textShadow: "0 1px 2px rgb(var(--hex-black)/.5)" }}
          >
            {title}
          </span>
        </span>
      </button>

      {/* The lower half: shown for the chosen card, and as a preview while another is hovered. */}
      {lower && (
      <div
        className={`flex h-[290px] flex-col transition-opacity duration-300 ${active || hover ? "opacity-100" : "opacity-0"} ${active ? "" : "pointer-events-none"}`}
      >
        <p
          className={`my-[15px] min-h-[80px] shrink-0 text-[14px] leading-[20px] tracking-[0.025em] transition-colors duration-300 ${active ? "text-gold-1" : "text-grey-1"}`}
        >
          {(!extra?.whole && modeText(selected ?? list[0], map)) || (extra?.description ? t(extra.description) : null)}
        </p>
        {extra?.note && (
          <p className={`-mt-[15px] flex w-[232px] text-[14px] leading-[20px] tracking-[0.025em] transition-colors duration-300 ${active ? "text-gold-1" : "text-grey-1"}`}>
            <img src={extra.note.icon} alt="" className="mr-[4px] h-[24px] w-[24px] shrink-0" />
            <span className="pt-[2px]">{t(extra.note.text)}</span>
          </p>
        )}
        {extra?.queues !== false && (
          <hr className={`m-0 border-0 shrink-0 border-t border-[hsla(45,10%,59%,.5)] transition-opacity duration-300 ${active ? "opacity-100" : "opacity-0"}`} />
        )}
        <div className={`mt-[14px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-[10px] [scrollbar-gutter:stable] transition-opacity duration-300 ${active ? "opacity-100" : "opacity-0"}`}>
          {extra?.queues !== false && list.map((q) => {
            const on = q.id === selected?.id;
            const fact = queueFact(q);
            const lock = lockOf?.(q) ?? "";
            return (
              <HoverTip key={q.id} side="right" className="mb-[10px] mr-[5px] block last:mb-0" tip={lock ? <div className="max-w-[280px] whitespace-pre-line px-[14px] py-[10px]">{lock}</div> : null}>
              <button
                type="button"
                disabled={!!lock}
                aria-label={lock ? `${label(q)}: ${lock}` : undefined}
                onClick={() => onQueue(q.id)}
                className={`group/q flex w-full min-w-0 items-center text-left ${lock ? "pointer-events-none" : ""}`}
              >
                {/* The client's radio: a strip of 20px pictures, for each state its own. */}
                <span
                  className={`mr-[6px] h-[20px] w-[20px] shrink-0 bg-[length:100%] bg-no-repeat ${
                    lock ? "[background-position:0_-60px]" : on ? "[background-position:0_-80px] group-hover/q:[background-position:0_-100px] group-active/q:[background-position:0_-120px]" : "group-hover/q:[background-position:0_-20px] group-active/q:[background-position:0_-40px]"
                  }`}
                  style={{ backgroundImage: `url(${RADIO})` }}
                />
                {lock && <img src={`${PARTIES}/icon-warning-red.png`} alt="" className="own-art mr-[10px] h-[15px] w-[15px] shrink-0 object-contain" />}
                <span className="min-w-0 flex-1">
                  <span
                    className={`flex items-center justify-between gap-[8px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] transition-colors duration-300 ${upper ? "uppercase" : ""} ${
                      lock ? "text-[#5c5b57]" : on ? "text-gold-1" : "text-gold-soft group-hover/q:text-gold-1"
                    }`}
                  >
                    <span className="min-w-0">{label(q)}</span>
                    {q.queueRewards && <ModeRewards queueId={q.id} rewards={q.queueRewards} />}
                  </span>
                  {fact && <span className={`block text-[12px] leading-[16px] tracking-[0.05em] ${lock ? "text-[#5c5b57]" : "text-grey-1"}`}>{fact}</span>}
                </span>
              </button>
              </HoverTip>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
