// The client's see-through loot clips (webm, served by CommunityDragon with the rest of its art).
import { useEffect, useRef, type CSSProperties } from "react";
import { useReduceMotion } from "@/components/motion";

/**
 * One clip. A one-off calls `onEnd` when it is over, `early` seconds before that, or at once if it
 * can't play (no file, Reduce motion): what waits for a clip never waits for ever. A loop stands
 * still on its first frame with Reduce motion.
 */
export function LootClip({
  src,
  loop = false,
  play = true,
  onEnd,
  early = 0,
  guard = 4000,
  className = "",
  style,
}: {
  src: string;
  loop?: boolean;
  /** False keeps it loaded and hidden, so it starts without a gap. */
  play?: boolean;
  onEnd?: () => void;
  early?: number;
  /** A one-off that hasn't come to its end after this long (ms) is taken as over. */
  guard?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const reduce = useReduceMotion();
  const ref = useRef<HTMLVideoElement>(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  const over = useRef(false);
  const finish = () => {
    if (over.current) return;
    over.current = true;
    end.current?.();
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => {
    if (!play) return;
    over.current = false;
    const v = ref.current;
    if (reduce) {
      if (!loop) finishRef.current();
      return;
    }
    if (!v) return;
    v.currentTime = 0;
    v.play().catch(() => !loop && v.error && finishRef.current());
    if (loop) return;
    // A clip that never arrives doesn't hold the screen.
    const timer = window.setTimeout(() => finishRef.current(), guard);
    return () => window.clearTimeout(timer);
  }, [play, reduce, loop, src, guard]);

  if (reduce && !loop) return null;
  return (
    <video
      ref={ref}
      src={src}
      muted
      playsInline
      preload="auto"
      loop={loop}
      aria-hidden
      onTimeUpdate={(e) => !loop && early > 0 && e.currentTarget.duration - e.currentTarget.currentTime <= early && finish()}
      onEnded={finish}
      onError={() => !loop && play && finish()}
      className={`pointer-events-none max-w-none select-none transition-opacity duration-200 ${className}`}
      style={{ ...style, opacity: play ? (style?.opacity ?? 1) : 0 }}
    />
  );
}

/** Centred on a point of its container, at its own size. */
export const CENTRED = "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2";
