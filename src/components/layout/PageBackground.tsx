// What stands behind the pages: the Hextech smoke, or one of the player's own photos and videos
// (Settings › Look), darkened as much as they like so the pages stay readable.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { DURATION, useTransition } from "@/components/motion";
import { ownMediaUrl, ownStillUrl, useOwnMedia, type OwnMedia } from "@/lib/ownMedia";
import { useSettings } from "@/stores/settings";
import { BackgroundSmoke } from "./BackgroundSmoke";
import { BarBlur } from "./BarBlur";

/** `covered`: the sign-in screen lies over the pages, so a video needn't play. */
export function PageBackground({ covered }: { covered: boolean }) {
  const chosen = useSettings((s) => s.pageBackground);
  const item = useOwnMedia((s) => s.items.find((m) => m.id === chosen));
  // The list may be older than the choice, made in Hexcore's other window: read it for each new one.
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => {
    if (!chosen) return;
    let alive = true;
    void useOwnMedia
      .getState()
      .load()
      .then(() => alive && setAsked(chosen));
    return () => {
      alive = false;
    };
  }, [chosen]);
  const [broken, setBroken] = useState<string | null>(null);
  const fade = useTransition(DURATION.morph);
  const own = item && broken !== item.id ? item : null;
  // Not known yet: plain dark, not smoke for a moment.
  const waiting = !!chosen && !own && asked !== chosen && broken !== chosen;
  const key = own ? own.id : waiting ? null : "smoke";
  return (
    <AnimatePresence initial={false}>
      {key && (
        <motion.div key={key} className="pointer-events-none absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
          {own ? <OwnBackground media={own} covered={covered} onBroken={() => setBroken(own.id)} /> : <BackgroundSmoke />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const ownStillOf = (media: OwnMedia, moving: boolean) => (media.video || !moving ? ownStillUrl(media) : ownMediaUrl(media));

function OwnBackground({ media, covered, onBroken }: { media: OwnMedia; covered: boolean; onBroken: () => void }) {
  const moving = useSettings((s) => s.backgroundVideo && !s.reduceMotion);
  const dim = useSettings((s) => s.pageBackgroundDim);
  const { data: phase } = useLcuQuery<string>("/lol-gameflow/v1/gameflow-phase", { refetchOn: ["/lol-gameflow/v1/gameflow-phase"] });
  // The game needs the graphics card more than a video nobody looks at.
  const held = covered || phase === "InProgress";
  const video = useRef<HTMLVideoElement>(null);
  const [plays, setPlays] = useState(false);
  // The client's browser can't play every format this computer can: the still picture stays then.
  const [failed, setFailed] = useState(false);
  const withVideo = media.video && moving && !failed;
  useEffect(() => {
    if (!withVideo) return setPlays(false);
    const el = video.current;
    if (!el) return;
    if (held) el.pause();
    else void el.play().catch(() => undefined);
  }, [withVideo, held]);
  const picture = "absolute inset-0 h-full w-full object-cover";
  return (
    <div className="absolute inset-0 overflow-hidden bg-hex-black" aria-hidden>
      <img src={ownStillOf(media, moving)} alt="" draggable={false} className={picture} onError={onBroken} />
      {/* Always the still one: a moving picture (GIF, WebP) was blurred anew for each of its frames, and the bar flickered. */}
      {!withVideo && <BarBlur src={ownStillUrl(media)} />}
      {withVideo && (
        <video
          ref={video}
          src={ownMediaUrl(media)}
          muted
          loop
          playsInline
          preload="auto"
          className={`${picture} transition-opacity duration-500 ${plays ? "opacity-100" : "opacity-0"}`}
          onPlaying={() => setPlays(true)}
          onError={() => setFailed(true)}
        />
      )}
      <div className="absolute inset-0 bg-hex-black" style={{ opacity: dim / 100 }} />
    </div>
  );
}
