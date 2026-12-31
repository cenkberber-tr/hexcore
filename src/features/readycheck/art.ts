// The Match Found screen's pictures and films, fetched before they are needed: the screen shows for a
// few seconds, less with auto accept, and stood there as bare text when the network was slow just then.
// They are kept for as long as Hexcore runs, so later games ask for nothing.
import { create } from "zustand";
import { clientCopyUrl } from "@/lib/assets";

const CDRAGON = "https://raw.communitydragon.org/latest/plugins";
const STATIC = `${CDRAGON}/rcp-fe-lol-static-assets/global/default`;
const NAV = `${CDRAGON}/rcp-fe-lol-navigation/global/default`;
export const ART = {
  frame: `${STATIC}/images/ready-check-main-frame.png`,
  background: `${NAV}/default-background.png`,
  accept: `${NAV}/button-accept-default.png`,
  acceptHover: `${STATIC}/images/button-accept-hover.png`,
  acceptDisabled: `${STATIC}/images/button-accept-disabled.png`,
};
export const FILMS = {
  countdown: `${STATIC}/videos/timer-countdown.webm`,
  "accepted-intro": `${STATIC}/videos/timer-accepted-intro.webm`,
  "accepted-idle": `${STATIC}/videos/timer-accepted-idle.webm`,
  declined: `${STATIC}/videos/timer-declined.webm`,
};
export type Film = keyof typeof FILMS;

/** By their address: what to draw, once it is here. */
export const useReadyArt = create<Record<string, string>>(() => ({}));

const dataUrl = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result as string);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
const loads = (src: string) =>
  new Promise<string>((done, fail) => {
    const img = new Image();
    img.onload = () => done(src);
    img.onerror = () => fail(new Error(src));
    img.src = src;
  });

async function fetched(src: string): Promise<string> {
  // An old copy is as good: they hardly ever change, and asking whether they did is what was too slow.
  const r = await fetch(src, { cache: "force-cache" });
  if (!r.ok) throw new Error(`${r.status} ${src}`);
  return dataUrl(await r.blob());
}

const asked = new Set<string>();
const RETRY_MS = [1000, 4000];

/** Fetches pictures that aren't here yet; one that can't be had is tried again, and at the next call. */
export function loadReadyArt(srcs: (string | null | undefined)[]) {
  for (const src of srcs) {
    if (!src || asked.has(src)) continue;
    asked.add(src);
    void (async () => {
      const copy = clientCopyUrl(src);
      for (let i = 0; ; i++) {
        try {
          const got = await (copy ? loads(copy).catch(() => fetched(src)) : fetched(src));
          return useReadyArt.setState({ [src]: got });
        } catch {
          if (i >= RETRY_MS.length) return void asked.delete(src);
          await new Promise((go) => setTimeout(go, RETRY_MS[i]));
        }
      }
    })();
  }
}

const films = new Map<Film, HTMLVideoElement>();
/** The film itself, loaded once: the screen puts this very element in its ring. */
export function readyFilm(name: Film): HTMLVideoElement {
  let v = films.get(name);
  if (!v) {
    v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.loop = name === "accepted-idle";
    v.src = FILMS[name];
    films.set(name, v);
  } else if (v.error) v.load();
  return v;
}

export function loadReadyCheck() {
  loadReadyArt(Object.values(ART));
  for (const name of Object.keys(FILMS) as Film[]) readyFilm(name);
}
