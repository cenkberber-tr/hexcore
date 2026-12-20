// Stacked state videos for the client's hextech buttons (Play, Find Match,
// Confirm): one <video> per state, the current one shown. A video is shown
// at once when it is rewound and loaded, else once it has really started from
// its first frame (never a stale frame from its last run); the outgoing one
// fades out briefly, and a hidden video is rewound
// after its fade so it is ready to start cleanly next time.

import { useEffect, useRef, useState } from "react";

const FADE_MS = 120;

export function VideoLayers<N extends string>({
  names,
  src,
  current,
  loop,
  onEnded,
  className,
}: {
  names: readonly N[];
  src: (name: N) => string;
  /** The state to play; null shows none. */
  current: N | null;
  loop: (name: N) => boolean;
  onEnded: (name: N) => void;
  className: string;
}) {
  const refs = useRef<Partial<Record<N, HTMLVideoElement | null>>>({});
  const [shown, setShown] = useState<N | null>(null);

  useEffect(() => {
    if (!current) {
      setShown(null);
      return;
    }
    const v = refs.current[current];
    if (!v) return;
    let cancelled = false;
    // A rewound, loaded video already shows its first frame: show it at once.
    const ready = v.currentTime === 0 && v.readyState >= 2;
    if (!ready) v.currentTime = 0;
    else setShown(current);
    v.play()
      .then(() => {
        if (!cancelled) setShown(current);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [current]);

  // Hidden videos stop and rewind once their fade is over.
  useEffect(() => {
    const id = window.setTimeout(() => {
      for (const name of names) {
        const v = refs.current[name];
        if (!v || name === shown || name === current) continue;
        v.pause();
        if (v.currentTime !== 0) v.currentTime = 0;
      }
    }, FADE_MS + 30);
    return () => window.clearTimeout(id);
  }, [shown, current, names]);

  return (
    <>
      {names.map((name) => (
        <video
          key={name}
          ref={(el) => {
            refs.current[name] = el;
          }}
          src={src(name)}
          muted
          playsInline
          preload="auto"
          loop={loop(name)}
          onEnded={() => onEnded(name)}
          className={className}
          // In at once (the videos start with their own flash), out with a short fade.
          style={{ opacity: name === shown ? 1 : 0, transition: name === shown ? "none" : `opacity ${FADE_MS}ms linear` }}
        />
      ))}
    </>
  );
}
