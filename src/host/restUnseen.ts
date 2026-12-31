// While the client is minimized (all through a game, mostly) nothing of Hexcore can be seen, but the
// client's browser doesn't tell its pages: looping films and endless animations went on being drawn.
// They stand meanwhile and go on where they were. What ends by itself is left alone, as something may
// wait for its end, and so is a film with sound.

/** Windows puts a minimized window there. */
const AWAY = -32000;
const LOOK_MS = 1000;

type Film = Pick<HTMLVideoElement, "loop" | "paused" | "muted" | "isConnected" | "pause" | "play"> & { webkitAudioDecodedByteCount?: number };
type Motion = Pick<Animation, "playState" | "effect" | "pause" | "play">;

const idles = (v: Film) => v.loop && !v.paused && (v.muted || !v.webkitAudioDecodedByteCount);
const endless = (a: Motion) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity;

/** Holds what it paused, so that only this goes on again. */
export function rester(films: () => Iterable<Film>, motions: () => Iterable<Motion>) {
  const heldFilms = new Set<Film>();
  const heldMotions = new Set<Motion>();
  return (unseen: boolean) => {
    if (unseen) {
      for (const v of films()) {
        if (!idles(v)) continue;
        v.pause();
        heldFilms.add(v);
      }
      for (const a of motions()) {
        if (!endless(a)) continue;
        a.pause();
        heldMotions.add(a);
      }
      return;
    }
    for (const v of heldFilms) if (v.isConnected && v.paused) void v.play().catch(() => undefined);
    // One that was taken off meanwhile must not start anew.
    for (const a of heldMotions) if (a.playState === "paused") a.play();
    heldFilms.clear();
    heldMotions.clear();
  };
}

export function restUnseen(): void {
  const rest = rester(
    () => document.querySelectorAll("video"),
    () => document.getAnimations(),
  );
  let was = false;
  const look = () => {
    const unseen = window.screenX === AWAY && window.screenY === AWAY;
    // Unseen, it is looked again: a page can bring new ones on.
    if (unseen || was) rest(unseen);
    was = unseen;
  };
  setInterval(look, LOOK_MS);
  // Back at once, not at the next look.
  window.addEventListener("focus", look);
}
