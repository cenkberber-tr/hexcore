// The sign-in video's sound: off until switched on, then faded in and out with the video, quiet
// while the opening plays or the window is out of sight. Where the webview refuses sound before
// a click, the video goes on without it and the first click brings it.
import { useEffect, useRef, type RefObject } from "react";
import { gainOf } from "@/lib/loudness";
import { useSettings } from "@/stores/settings";
import { useOpening } from "./splash/opening";

const FADE_MS = 700;

/** How loud what is `heard` should be now, 0 to 1. */
export function useSoundLevel(heard: boolean): number {
  const on = useSettings((s) => s.loginSound);
  const loud = gainOf(useSettings((s) => s.loginVolume));
  const over = useOpening((s) => s.over);
  return heard && on && over ? loud : 0;
}

/** `heard`: this is the video on show. `onSilent`: it has no sound of its own. */
export function useVideoSound(video: RefObject<HTMLVideoElement | null>, heard: boolean, onSilent: () => void) {
  const want = useSoundLevel(heard);
  const silent = useRef(onSilent);
  silent.current = onSilent;

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let frame = 0;
    const quiet = () => {
      el.muted = true;
    };
    const fadeTo = (goal: number) => {
      cancelAnimationFrame(frame);
      if (goal === 0 && el.muted) return;
      if (el.muted) {
        el.volume = 0;
        el.muted = false;
        // Refused without a click: unmuting stopped the video.
        void el.play().catch(() => {
          el.muted = true;
          void el.play().catch(() => undefined);
          window.addEventListener("pointerdown", retry, { once: true });
        });
      }
      const from = el.volume;
      const start = performance.now();
      const step = (now: number) => {
        const f = Math.min(1, Math.max(0, (now - start) / FADE_MS));
        el.volume = from + (goal - from) * f;
        if (f < 1) frame = requestAnimationFrame(step);
        else if (goal === 0) quiet();
      };
      frame = requestAnimationFrame(step);
    };
    const retry = () => fadeTo(document.hidden ? 0 : want);
    // No frames are drawn out of sight, so there it stops at once.
    const onSight = () => {
      if (!document.hidden) return fadeTo(want);
      cancelAnimationFrame(frame);
      quiet();
    };
    onSight();
    document.addEventListener("visibilitychange", onSight);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onSight);
      window.removeEventListener("pointerdown", retry);
    };
  }, [video, want]);

  // Whether it has a sound shows only once some of it has played. Some have a track of pure
  // silence, which takes next to no data (about 60 bytes a second; music takes thousands).
  useEffect(() => {
    const el = video.current as (HTMLVideoElement & { webkitAudioDecodedByteCount?: number }) | null;
    if (!el || !heard) return;
    const timer = window.setTimeout(() => {
      const bytes = el.webkitAudioDecodedByteCount;
      if (el.currentTime > 0.5 && bytes !== undefined && bytes < el.currentTime * 500) silent.current();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [video, heard]);
}
