// One of the player's own videos in place of Hexcore's opening. Black until it plays; it ends with the
// video, after LONGEST_S, or with a click or Escape, and fades over the UI, which is whole by then.
// A video that can't start in time (its file gone, a format the client can't play) is given up for
// Hexcore's own opening.
import { useEffect, useRef, useState } from "react";
import { CLIENT_HOST } from "@/host/clientHost";
import { request } from "@/lib/lcu";
import { ownMediaUrl } from "@/lib/ownMedia";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { clientLevel, OWN_WINDOW_LEVEL } from "./sound";

const START_MS = 2500;
const FADE_MS = 450;
export const LONGEST_S = 30;

export function OpeningVideo({ id, onWhole, onDone, onFail }: { id: string; /** Over: the UI must be whole behind it now. */ onWhole?: () => void; onDone: () => void; onFail: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [plays, setPlays] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const say = useRef({ onWhole, onDone, onFail });
  say.current = { onWhole, onDone, onFail };

  useEffect(() => {
    const el = video.current!;
    let over = false;
    let timer = window.setTimeout(() => end(true), START_MS);
    const end = (failed: boolean) => {
      if (over) return;
      over = true;
      window.clearTimeout(timer);
      if (failed) return say.current.onFail();
      say.current.onWhole?.();
      setLeaving(true);
      const from = el.volume;
      const began = performance.now();
      const quieter = window.setInterval(() => (el.volume = from * Math.max(0, 1 - (performance.now() - began) / FADE_MS)), 40);
      timer = window.setTimeout(() => {
        window.clearInterval(quieter);
        el.pause();
        say.current.onDone();
      }, FADE_MS);
    };
    const sound = useSettings.getState().openingSound;
    el.volume = OWN_WINDOW_LEVEL;
    el.muted = !sound;
    if (sound && CLIENT_HOST)
      void request<Parameters<typeof clientLevel>[0]>("GET", "/lol-settings/v1/local/lol-audio")
        .then((audio) => !over && (el.volume = clientLevel(audio)))
        .catch(() => undefined);
    const onPlaying = () => {
      window.clearTimeout(timer);
      setPlays(true);
      timer = window.setTimeout(() => end(false), LONGEST_S * 1000);
    };
    const onEnded = () => end(false);
    const onError = () => end(true);
    // Only once it plays: a click before that must not leave a black screen behind.
    const skip = () => !el.paused && end(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && skip();
    el.addEventListener("playing", onPlaying, { once: true });
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);
    el.addEventListener("click", skip);
    window.addEventListener("keydown", onKey, true);
    // Not allowed to sound before a click: it plays silent.
    void el.play().catch(() => {
      if (over) return;
      el.muted = true;
      return el.play().catch(() => end(true));
    });
    return () => {
      over = true;
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
      el.pause();
    };
  }, [id]);

  return (
    <div className="absolute inset-0" style={{ opacity: leaving ? 0 : plays ? 1 : 0, transition: `opacity ${leaving ? FADE_MS : 200}ms ease` }}>
      <video ref={video} src={ownMediaUrl({ id })} playsInline preload="auto" className="absolute inset-0 h-full w-full bg-black object-cover" />
      <span className="pointer-events-none absolute bottom-[18px] right-[24px] text-[12px] text-gold-1/60 [text-shadow:0_1px_3px_#000]">{t("Click to skip")}</span>
    </div>
  );
}
