// The opening's sounds (made by scripts/opening-sounds.mjs), each started when the scene has drawn
// its moment, so sound and picture stay together even if a frame stalls. Inside the client they
// are as loud as the client's own effects; in Hexcore's own window at a steady, modest level.
// Where the webview won't play before a click, or a file is late, the opening is just silent.
import closeSound from "@/assets/sounds/close.ogg";
import gather from "@/assets/sounds/gather.ogg";
import lock from "@/assets/sounds/lock.ogg";
import open from "@/assets/sounds/open.ogg";
import out from "@/assets/sounds/out.ogg";
import { CLIENT_HOST } from "@/host/clientHost";
import { request } from "@/lib/lcu";
import { useSettings } from "@/stores/settings";
import { CLOSE, LOCK, OPEN, type Scene } from "./timing";

/** Which file starts at which second of a scene. */
export const CUES: Record<Scene, { at: number; url: string }[]> = {
  window: [{ at: 0, url: gather }, { at: LOCK, url: lock }],
  enter: [{ at: 0, url: gather }, { at: LOCK, url: lock }, { at: OPEN, url: open }],
  leave: [{ at: 0, url: closeSound }, { at: CLOSE, url: out }],
};

const OWN_WINDOW_LEVEL = 0.4;
/** The client's own defaults, if it doesn't answer. */
const CLIENT_LEVEL = 0.16;
/** Later than this (s) a sound no longer belongs to its picture. */
const LATE = 0.12;
/** Longest a sound rings on after the scene, in ms. */
const RING_MS = 3500;

interface ClientAudio {
  data?: { masterSoundEnabled?: boolean; masterVolume?: number; sfxVolume?: number };
}

/** The client's effects volume, 0 to 1. */
export function clientLevel({ data }: ClientAudio): number {
  if (data?.masterSoundEnabled === false) return 0;
  const { masterVolume = 40, sfxVolume = 40 } = data ?? {};
  return Math.min(1, Math.max(0, (masterVolume / 100) * (sfxVolume / 100)));
}

export interface SceneSound {
  /** The scene has been drawn up to `s` seconds. */
  drawn: (s: number) => void;
  /** The scene is over: what still rings may finish. `now`: silence at once. */
  end: (now?: boolean) => void;
}

const SILENT: SceneSound = { drawn: () => undefined, end: () => undefined };

/** Loads the scene's sounds; to be called as the scene starts loading. */
export function sceneSound(scene: Scene): SceneSound {
  if (!useSettings.getState().openingSound || document.hidden) return SILENT;
  let context: AudioContext;
  try {
    context = new AudioContext();
  } catch {
    return SILENT;
  }
  const volume = context.createGain();
  volume.gain.value = CLIENT_HOST ? CLIENT_LEVEL : OWN_WINDOW_LEVEL;
  volume.connect(context.destination);
  if (CLIENT_HOST) {
    void request<ClientAudio>("GET", "/lol-settings/v1/local/lol-audio")
      .then((audio) => (volume.gain.value = clientLevel(audio)))
      .catch(() => undefined);
  }
  const cues = CUES[scene].map((cue) => {
    const mine = { at: cue.at, done: false, buffer: null as AudioBuffer | null };
    void fetch(cue.url)
      .then((r) => r.arrayBuffer())
      .then((bytes) => context.decodeAudioData(bytes))
      .then((buffer) => (mine.buffer = buffer))
      .catch(() => undefined);
    return mine;
  });
  let over = false;
  const free = () => void context.close().catch(() => undefined);
  return {
    drawn: (s) => {
      if (over) return;
      for (const cue of cues) {
        if (cue.done || s < cue.at) continue;
        const late = s - cue.at;
        // Not loaded yet: a moment's grace, and it then starts where the picture is.
        if (!cue.buffer && late < LATE) continue;
        cue.done = true;
        if (!cue.buffer || late > LATE || context.state !== "running") continue;
        const source = context.createBufferSource();
        source.buffer = cue.buffer;
        source.connect(volume);
        source.start(0, late);
      }
    },
    end: (now) => {
      if (over) return;
      over = true;
      if (now) free();
      else window.setTimeout(free, RING_MS);
    },
  };
}
