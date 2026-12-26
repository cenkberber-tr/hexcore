// YouTube's own embedded player (its privacy mode), steered with messages: no YouTube script runs
// in Hexcore. The players live on one stage over the sign-in backdrops and are lent out. A player
// done with is stopped, hidden and used again for the next video, never removed: taking one that had
// sound out of the page freezes the others (seen in Chromium, 2026-12-20).
//
// The player writes its title and buttons over a video's first seconds, and again whenever it is
// sent back or stops to load, so a video counts as ready only once they are gone, and one that
// stalls goes out of sight (the picture is under it) until they are gone again.
import { youtubeVolume } from "@/lib/loudness";
import { useSettings } from "@/stores/settings";

const HOST = "https://www.youtube-nocookie.com";
/** Seconds of playing without a stop until the player's writing is gone. */
const CLEAR_S = 4.6;
/** "Ending" is said this long before the end: time for another player to get ready. */
const END_S = 11;
const STEP_MS = 50;
export const FADE_MS = 700;
/**
 * The player's width in screen pixels, whatever the window's: YouTube picks the quality by it and
 * takes no wish. The first gives 720p; the second the best there is, up to 2160p (at 3840 it
 * stopped at 1440p). Measured 2026-12-20.
 */
const WIDTH = 1280;
const BEST_WIDTH = 5120;
const PLAYING = 1;
const PAUSED = 2;

interface PlayerInfo {
  currentTime?: number;
  duration?: number;
  playerState?: number;
  videoData?: { video_id?: string };
}

export interface LoanOptions {
  id: string;
  /** How far to zoom, so black bars in the video fall outside. */
  zoom: number;
  /** It plays cleanly. */
  onReady: () => void;
  onEnding: () => void;
  /** It can't be played here (offline, taken down, not allowed). */
  onFail: () => void;
}

/** A borrowed player. */
export interface Loan {
  /** Fades in over the others, at its own pace. */
  show: () => void;
  /** Fades out of sight, still playing. */
  hide: () => void;
  /** Waits, ready but unseen: at a quarter of the pace, as a stop would bring the player's writing back. */
  hold: () => void;
  /** Seconds until it is ending. */
  left: () => number;
  /** How loud, 0 to 1; fades there, once it plays. */
  setLevel: (level: number) => void;
  /** Fades out, picture and sound, and goes back. */
  release: () => void;
}

let stage: HTMLElement | null = null;
let players: Player[] = [];
let order = 0;

/** Where the players go; null when the screen is gone, and they with it. */
export function setStage(el: HTMLElement | null) {
  stage = el;
  if (el) return;
  for (const p of players) p.dispose();
  players = [];
}

/** A player that loads the video, unseen and muted. Null without a stage. */
export function borrow(options: LoanOptions): Loan | null {
  if (!stage) return null;
  let player = players.find((p) => p.free);
  if (!player) {
    player = new Player(stage, options.id);
    players.push(player);
  }
  return player.lend(options);
}

class Player {
  free = true;
  private box = document.createElement("div");
  private frame = document.createElement("iframe");
  private loaded = false;
  private info: PlayerInfo = {};
  private job: (LoanOptions & { started: boolean; ready: boolean; ending: boolean }) | null = null;
  private volume = 0;
  private level = 0;
  private fading = 0;
  private leaving = 0;
  private unmutedAt = 0;
  private refused = false;
  private captionsAt = 0;
  private zoom = 1;
  /** When it last began to play; 0 while it doesn't. */
  private playingSince = 0;
  private visible = false;
  private covered = false;
  private resumedAt = 0;
  private unsubscribe: () => void;

  constructor(parent: HTMLElement, id: string) {
    const query = new URLSearchParams({
      autoplay: "1",
      mute: "1",
      controls: "0",
      disablekb: "1",
      fs: "0",
      iv_load_policy: "3",
      playsinline: "1",
      rel: "0",
      enablejsapi: "1",
      origin: window.location.origin,
    });
    this.box.className = "absolute inset-0 overflow-hidden opacity-0 transition-opacity duration-500";
    Object.assign(this.frame, { src: `${HOST}/embed/${id}?${query}`, allow: "autoplay; encrypted-media", tabIndex: -1, referrerPolicy: "strict-origin-when-cross-origin" });
    this.frame.className = "pointer-events-none absolute left-1/2 top-1/2 max-w-none border-0";
    this.frame.addEventListener("load", () => this.send({ event: "listening" }));
    this.box.append(this.frame);
    parent.append(this.box);
    window.addEventListener("message", this.onMessage);
    document.addEventListener("visibilitychange", this.fade);
    document.addEventListener("visibilitychange", this.resume);
    window.addEventListener("resize", this.fit);
    // Changed while it plays: YouTube moves to the other quality by itself, without a stop.
    this.unsubscribe = useSettings.subscribe((s, before) => {
      if (s.loginBestQuality !== before.loginBestQuality) this.fit();
    });
  }

  /** Laid out at the size for the wanted quality, then scaled to fill the window, past black bars. */
  private fit = () => {
    const width = (useSettings.getState().loginBestQuality ? BEST_WIDTH : WIDTH) / window.devicePixelRatio;
    const height = (width * 9) / 16;
    const scale = this.zoom * Math.max(window.innerWidth / width, window.innerHeight / height);
    Object.assign(this.frame.style, { width: `${width}px`, height: `${height}px`, transform: `translate(-50%, -50%) scale(${scale})` });
  };

  dispose() {
    window.clearInterval(this.fading);
    window.clearTimeout(this.leaving);
    this.unsubscribe();
    window.removeEventListener("resize", this.fit);
    window.removeEventListener("message", this.onMessage);
    window.removeEventListener("pointerdown", this.onClick);
    document.removeEventListener("visibilitychange", this.fade);
    document.removeEventListener("visibilitychange", this.resume);
    this.box.remove();
  }

  lend(options: LoanOptions): Loan {
    const job = { ...options, started: false, ready: false, ending: false };
    this.free = false;
    this.job = job;
    this.info = {};
    this.playingSince = 0;
    this.covered = false;
    this.zoom = options.zoom;
    this.fit();
    this.box.style.display = "";
    if (this.loaded) {
      this.command("mute");
      this.command("setPlaybackRate", 1);
      this.command("loadVideoById", options.id);
    }
    this.loaded = true;
    const mine = () => this.job === job;
    return {
      show: () => {
        if (!mine()) return;
        this.box.style.zIndex = String(++order);
        this.visible = true;
        this.paint();
        this.command("setPlaybackRate", 1);
      },
      hide: () => {
        if (!mine()) return;
        this.visible = false;
        this.paint();
      },
      hold: () => {
        if (mine()) this.command("setPlaybackRate", 0.25);
      },
      left: () => Math.max(1, (this.info.duration ?? 0) - (this.info.currentTime ?? 0) - END_S),
      setLevel: (level) => {
        if (!mine() || level === this.level) return;
        this.level = level;
        if (job.started) this.fade();
      },
      release: () => {
        if (!mine()) return;
        this.job = null;
        this.level = 0;
        this.fade();
        this.visible = false;
        this.paint();
        this.leaving = window.setTimeout(() => {
          this.command("stopVideo");
          this.box.style.display = "none";
          this.box.style.zIndex = "";
          this.free = true;
        }, FADE_MS + 100);
      },
    };
  }

  private paint() {
    this.box.style.transitionDuration = this.covered ? "80ms" : "";
    this.box.style.opacity = this.visible && !this.covered ? "1" : "0";
  }

  private send(message: object) {
    this.frame.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: "widget", ...message }), HOST);
  }

  private command(func: string, ...args: unknown[]) {
    this.send({ event: "command", func, args });
  }

  private onMessage = (e: MessageEvent) => {
    const job = this.job;
    if (!job || e.origin !== HOST || e.source !== this.frame.contentWindow || typeof e.data !== "string") return;
    let data: { event?: string; info?: PlayerInfo | null };
    try {
      data = JSON.parse(e.data) as typeof data;
    } catch {
      return;
    }
    if (data.event === "onError") return job.onFail();
    if (!data.info || typeof data.info !== "object") return;
    Object.assign(this.info, data.info);
    const { currentTime = 0, duration = 0, playerState, videoData } = this.info;
    // Still about the video before.
    if (videoData?.video_id && videoData.video_id !== job.id) return;
    const playing = playerState === PLAYING;
    if (!playing) this.playingSince = 0;
    else this.playingSince ||= Date.now();
    const clear = playing && Date.now() - this.playingSince >= CLEAR_S * 1000;
    if (playing && currentTime < CLEAR_S && !job.started) {
      job.started = true;
      this.fade();
    }
    // Muted videos get subtitles ("[Music]") by themselves: off.
    if (playing && !job.ready && Date.now() - this.captionsAt > 1000) {
      this.captionsAt = Date.now();
      this.command("unloadModule", "captions");
    }
    if (!job.ready && job.started && clear && currentTime >= CLEAR_S) {
      job.ready = true;
      job.onReady();
    }
    if (job.ready && !job.ending && duration > 0 && currentTime > duration - END_S) {
      job.ending = true;
      job.onEnding();
    }
    // It stopped: to load, by the system, or (out of sight, where the next round can't start) at its end.
    const covered = !playing || (this.covered && !clear);
    if (job.ready && playerState !== undefined && covered !== this.covered) {
      this.covered = covered;
      this.paint();
    }
    this.resume();
    // Sound refused without a click: unmuting stopped it. On it goes, quiet until the first click.
    if (playerState === PAUSED && !this.refused && Date.now() - this.unmutedAt < 1500) {
      this.refused = true;
      this.volume = 0;
      this.command("mute");
      this.command("playVideo");
      window.addEventListener("pointerdown", this.onClick, { once: true });
    }
  };

  /** On again after a stop nobody asked for. */
  private resume = () => {
    if (!this.job || this.info.playerState !== PAUSED || document.hidden || Date.now() - this.resumedAt < 1000) return;
    this.resumedAt = Date.now();
    this.command("playVideo");
  };

  private onClick = () => {
    this.refused = false;
    this.fade();
  };

  /** On to the wanted loudness. Nothing is heard out of sight, so there it stops at once. */
  private fade = () => {
    window.clearInterval(this.fading);
    const goal = this.level * 100;
    if (document.hidden) {
      this.volume = 0;
      return this.command("mute");
    }
    if (this.volume === goal) return;
    if (this.volume === 0) {
      this.command("setVolume", 0);
      this.command("unMute");
      this.unmutedAt = Date.now();
    }
    const step = ((goal - this.volume) * STEP_MS) / FADE_MS;
    this.fading = window.setInterval(() => {
      const next = this.volume + step;
      const done = step > 0 ? next >= goal : next <= goal;
      this.volume = done ? goal : next;
      this.command("setVolume", youtubeVolume(this.volume));
      if (!done) return;
      window.clearInterval(this.fading);
      if (goal === 0) this.command("mute");
    }, STEP_MS);
  };
}
