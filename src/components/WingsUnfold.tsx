import { useEffect, useRef } from "react";
import { rankedWingsUnfoldUrl } from "@/lib/assets";

const FILMS = new Map<string, Promise<[typeof import("lottie-web/build/player/lottie_light").default, unknown]>>();

/** The player and a tier's film, loaded once. Ask early: the film is about half a megabyte. */
export function loadWingsUnfold(tier: string) {
  let film = FILMS.get(tier);
  if (!film) {
    film = Promise.all([
      import("lottie-web/build/player/lottie_light").then((m) => m.default),
      fetch(rankedWingsUnfoldUrl(tier)).then((r) => {
        if (!r.ok) throw new Error(`wings ${tier}: ${r.status}`);
        return r.json() as Promise<unknown>;
      }),
    ]);
    film.catch(() => FILMS.delete(tier));
    FILMS.set(tier, film);
  }
  return film;
}

/** Without the film by then, the wings are simply there. */
const PATIENCE_MS = 2500;

/**
 * A ranked crest's wings unfolding (0.4 s), the client's own film (lol-regalia-crest's rank-wing).
 * `onStart` as they begin to move, `onDone` once they stand as the still picture shows them, also
 * when the film can't be loaded.
 */
export function WingsUnfold({ tier, style, onStart, onDone }: { tier: string; style: React.CSSProperties; onStart: () => void; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const told = useRef({ onStart, onDone });
  told.current = { onStart, onDone };
  useEffect(() => {
    let gone = false;
    let stop = () => {};
    const start = () => !gone && told.current.onStart();
    const done = () => {
      window.clearTimeout(late);
      if (!gone) told.current.onDone();
    };
    const late = window.setTimeout(done, PATIENCE_MS);
    loadWingsUnfold(tier).then(([lottie, film]) => {
      if (gone || !box.current) return;
      // The player writes into what it is given.
      const wings = lottie.loadAnimation({ container: box.current, renderer: "svg", loop: false, autoplay: false, animationData: structuredClone(film) });
      stop = () => wings.destroy();
      wings.addEventListener("loaded_images", () => {
        start();
        wings.play();
      });
      wings.addEventListener("complete", done);
    }, done);
    return () => {
      gone = true;
      window.clearTimeout(late);
      stop();
    };
  }, [tier]);
  return <div ref={box} aria-hidden className="pointer-events-none absolute max-w-none" style={style} />;
}
