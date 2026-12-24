// Makes the opening's sounds (src/assets/sounds/*.ogg) from nothing: no recordings, no samples.
// One file per moment of the 3D scene (src/shell/splash/timing.ts), so each starts with its picture:
//   gather  the core lights and the gold parts fly in (0 s to LOCK)
//   lock    they shut: a deep blow, metal, and a glass chord that rings on
//   open    the emblem bursts open and the cells spread
//   close   leaving: the cells close and the parts come together
//   out     the emblem goes out
// Run: node scripts/opening-sounds.mjs   (needs ffmpeg on the PATH)
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 48000;
const OUT = fileURLToPath(new URL("../src/assets/sounds/", import.meta.url));
const TAU = Math.PI * 2;

// The same noise at every run.
let seed = 7;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const noise = () => random() * 2 - 1;
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));

/** In-place FFT of a power-of-two length. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-TAU * k) / len);
      const d = Math.sin((-TAU * k) / len);
      for (let i = k; i < n; i += len) {
        const m = i + half;
        const x = re[m] * c - im[m] * d;
        const y = re[m] * d + im[m] * c;
        re[m] = re[i] - x;
        im[m] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
}

class Track {
  constructor(seconds) {
    this.length = Math.round(seconds * RATE);
    this.left = new Float32Array(this.length);
    this.right = new Float32Array(this.length);
    /** What goes into the room. */
    this.send = new Float32Array(this.length);
  }
  /** `voice(t)` from `at` for `seconds`; `pan` -1 to 1, or a function of t; `wet` is its share in the room. */
  add(at, seconds, voice, { gain = 1, pan = 0, wet = 0.2 } = {}) {
    const from = Math.round(at * RATE);
    const count = Math.min(Math.round(seconds * RATE), this.length - from);
    for (let i = 0; i < count; i++) {
      const t = i / RATE;
      // Never a click: every voice ends in a few ms of nothing.
      const x = voice(t) * gain * Math.min(1, (count - i) / 240);
      const p = ((typeof pan === "function" ? pan(t) : pan) + 1) * (Math.PI / 4);
      this.left[from + i] += x * Math.cos(p);
      this.right[from + i] += x * Math.sin(p);
      this.send[from + i] += x * wet;
    }
  }
  /**
   * The hall: what was sent is convolved with a few thousand soft echoes that close in on each
   * other and darken as they fade, different on each side. Smooth where combs would ring.
   */
  room(seconds = 2.2, level = 0.5, bright = 6500) {
    const size = 2 ** Math.ceil(Math.log2(this.length + seconds * RATE));
    const sent = [new Float64Array(size), new Float64Array(size)];
    sent[0].set(this.send);
    fft(...sent);
    for (const side of [this.left, this.right]) {
      const echo = [new Float64Array(size), new Float64Array(size)];
      let low = 0;
      let deep = 0;
      let power = 0;
      for (let i = 0; i < seconds * RATE; i++) {
        const t = i / RATE;
        const f = 1 - Math.exp((-TAU * (300 + bright * Math.exp(-t / (seconds * 0.28)))) / RATE);
        low += (noise() - low) * f;
        deep += (low - deep) * 0.018;
        // Into the hall softly (18 ms before its first echo), then a long even fall.
        const x = (low - deep) * smooth((t - 0.018) / 0.05) * Math.exp((-t * 6.2) / seconds);
        echo[0][i] = x;
        power += x * x;
      }
      fft(...echo);
      const scale = level / Math.sqrt(power);
      const mix = [new Float64Array(size), new Float64Array(size)];
      for (let i = 0; i < size; i++) {
        mix[0][i] = (sent[0][i] * echo[0][i] - sent[1][i] * echo[1][i]) * scale;
        // Conjugated, so the same transform goes back.
        mix[1][i] = -(sent[0][i] * echo[1][i] + sent[1][i] * echo[0][i]) * scale;
      }
      fft(...mix);
      for (let i = 0; i < this.length; i++) side[i] += mix[0][i] / size;
    }
  }
  save(name, peak) {
    let top = 0;
    // Nothing under what speakers can play, and the sharpest top rounded off.
    for (const side of [this.left, this.right]) {
      let under = 0;
      let round = 0;
      for (let i = 0; i < this.length; i++) {
        under += (side[i] - under) * 0.0034;
        round += (side[i] - under - round) * 0.74;
        side[i] = round;
      }
    }
    for (let i = 0; i < this.length; i++) {
      // A soft ceiling: blows get weight, not crackle.
      this.left[i] = Math.tanh(this.left[i] * 0.8) / 0.8;
      this.right[i] = Math.tanh(this.right[i] * 0.8) / 0.8;
      top = Math.max(top, Math.abs(this.left[i]), Math.abs(this.right[i]));
    }
    const wav = Buffer.alloc(44 + this.length * 4);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + this.length * 4, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(2, 22);
    wav.writeUInt32LE(RATE, 24);
    wav.writeUInt32LE(RATE * 4, 28);
    wav.writeUInt16LE(4, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(this.length * 4, 40);
    for (let i = 0; i < this.length; i++) {
      const end = Math.min(1, (this.length - i) / (RATE * 0.12));
      wav.writeInt16LE(Math.round((this.left[i] / top) * peak * end * 32767), 44 + i * 4);
      wav.writeInt16LE(Math.round((this.right[i] / top) * peak * end * 32767), 46 + i * 4);
    }
    const file = join(tmpdir(), `hexcore-${name}.wav`);
    writeFileSync(file, wav);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-map_metadata", "-1", "-c:a", "libvorbis", "-q:a", "5", join(OUT, `${name}.ogg`)]);
    rmSync(file);
  }
}

/** Noise through a band that moves: `pitch(t)` in Hz, `width` its share of that. */
function wind(pitch, loud, width = 0.5) {
  let low = 0;
  let band = 0;
  return (t) => {
    const f = 2 * Math.sin((Math.PI * Math.min(pitch(t), 11000)) / RATE);
    const high = noise() - low - width * band;
    band += f * high;
    low += f * band;
    return band * loud(t);
  };
}
/** Glass touched, not hit: a few pure tones that don't quite fit, each a slightly beating pair. */
const glass = (pitch, ring = 0.9, attack = 0.008) => {
  const parts = [[1, 1, 1], [2.003, 0.22, 0.6], [2.756, 0.2, 0.36], [5.404, 0.05, 0.16]];
  const turn = random() * TAU;
  return (t) =>
    smooth(t / attack) *
    parts.reduce((sum, [f, g, r]) => sum + (pitch * f < 11000 ? (Math.sin(TAU * pitch * f * t + turn * f) + Math.sin(TAU * pitch * f * 1.0017 * t + turn)) * 0.5 * g * Math.exp(-t / (ring * r)) : 0), 0);
};
/** A heavy gold part coming to rest: a warm body of close tones, its edge only a breath of noise. */
const metal = (pitch, ring) => {
  const parts = [1, 1.483, 2.17, 2.76, 3.61, 4.83].map((f, k) => [f * (1 + noise() * 0.008), 1 / (1 + k * 0.9), ring / (1 + k * 0.8), random() * TAU]);
  let edge = 0;
  return (t) => {
    edge += (noise() - edge) * 0.35;
    return smooth(t / 0.003) * parts.reduce((sum, [f, g, r, turn]) => sum + Math.sin(TAU * pitch * f * t + turn) * g * Math.exp(-t / r), 0) * 0.4 + edge * Math.exp(-t / 0.012) * 0.5;
  };
};
/** A deep, round blow whose pitch falls, with an octave over it that small speakers can play. */
const blow = (from, to, ring) => {
  let turn = 0;
  return (t) => {
    turn += (TAU * (to + (from - to) * Math.exp(-t / 0.07))) / RATE;
    return (Math.sin(turn) + 0.28 * Math.sin(2 * turn) * Math.exp(-t / (ring * 0.5))) * smooth(t / 0.006) * Math.exp(-t / ring);
  };
};
/** The core's voice: a wide, warm chord of detuned strings behind a filter that opens. */
const choir = (notes, loud, open) => {
  const strings = notes.flatMap((f) => [-0.0035, 0.0008, 0.0041].map((off) => ({ step: (f * (1 + off)) / RATE, at: random() })));
  let a = 0;
  let b = 0;
  return (t) => {
    let x = 0;
    for (const v of strings) {
      v.at = (v.at + v.step) % 1;
      x += v.at * 2 - 1;
    }
    const f = 1 - Math.exp((-TAU * open(t)) / RATE);
    a += (x / strings.length - a) * f;
    b += (a - b) * f;
    return b * loud(t);
  };
};
/**
 * Hextech lightning, far off and soft: arcs that flicker out in a few tries, each a band of noise
 * gated by a rough buzz and falling in pitch. One strikes at once; `loud(t)` is also how often
 * others follow.
 */
const lightning = (loud) => {
  let arc = 0.9;
  let pitch = 2600 + random() * 900;
  let low = 0;
  let band = 0;
  let buzz = 0;
  let gate = 0.9;
  let soft = 0;
  return (t) => {
    if (random() < (loud(t) * 26) / RATE) {
      arc = 0.35 + random() * 0.65;
      pitch = 1500 + random() * 2600;
    }
    arc *= 0.99972;
    pitch *= 0.99996;
    buzz = (buzz + (92 + 40 * arc) / RATE) % 1;
    // Lets the arc through in uneven flickers; eased, so none of them clicks.
    if (random() < 0.004) gate = random() < 0.6 ? random() : 0;
    soft += (gate * (0.55 + 0.45 * Math.sin(TAU * buzz)) - soft) * 0.02;
    const f = 2 * Math.sin((Math.PI * pitch) / RATE);
    const high = noise() - low - 0.7 * band;
    band += f * high;
    low += f * band;
    return band * arc * soft * loud(t);
  };
};
/** The roll after it: noise far down, swelling and sinking a few times. */
const thunder = (loud) => {
  let a = 0;
  let b = 0;
  const [p, q] = [random() * TAU, random() * TAU];
  return (t) => {
    a += (noise() - a) * 0.02;
    b += (a - b) * 0.014;
    return b * 9 * loud(t) * (0.6 + 0.25 * Math.sin(TAU * 2.3 * t + p) + 0.15 * Math.sin(TAU * 5.1 * t + q));
  };
};

// D major with its ninth: bright, at rest.
const NOTES = [587.33, 739.99, 880, 1108.73, 1174.66, 1318.51, 1479.98, 1760, 2217.46, 2349.32, 2637.02, 2959.96];
const LOCK = 1.42;
mkdirSync(OUT, { recursive: true });

{
  const s = new Track(LOCK + 0.7);
  const upTo = (t) => clamp(t / LOCK);
  // The core lights: a soft bloom and its chord, opening as the parts come together.
  s.add(0.02, 1.1, blow(105, 55, 0.3), { gain: 0.3, wet: 0.2 });
  for (const side of [-1, 1]) {
    s.add(0, LOCK + 0.1, choir([73.42, 110, 146.83, 220, 293.66], (t) => smooth(t / 0.7) * (0.4 + 0.6 * upTo(t) ** 2) * smooth((LOCK + 0.1 - t) / 0.12), (t) => 260 + 1500 * upTo(t) ** 2), { gain: 0.42, wet: 0.35, pan: side * 0.55 });
    // Its lightning reaches for the parts.
    s.add(0.06, LOCK - 0.02, lightning((t) => (Math.exp(-t / 0.25) + 0.35 + 0.4 * upTo(t)) * smooth((LOCK - 0.02 - t) / 0.1)), { gain: 0.34, wet: 0.6, pan: side * 0.6 });
  }
  s.add(0.05, LOCK, thunder((t) => smooth(t / 0.15) * Math.exp(-t / 0.6)), { gain: 0.3, wet: 0.2 });
  // Six parts fly in from around, each past the ear.
  [0.18, 0.3, 0.42, 0.55, 0.66, 0.78].forEach((at, k) => {
    const side = k % 2 ? 0.75 : -0.75;
    s.add(at, 0.64, wind((t) => 260 + 1050 * Math.sin(Math.PI * clamp(t / 0.64)) ** 2 + k * 60, (t) => Math.sin(Math.PI * clamp(t / 0.64)) ** 3, 0.7), { gain: 0.2, wet: 0.35, pan: (t) => side * (1 - t / 0.64) });
    s.add(at + 0.34, 1.1, glass(NOTES[[0, 4, 2, 6, 5, 7][k]] / 2, 0.45, 0.02), { gain: 0.045, wet: 0.9, pan: side * 0.6 });
  });
  // Everything is drawn together, then a breath of nothing before the blow.
  s.add(0.4, LOCK - 0.4, wind((t) => 220 * 11 ** (t / (LOCK - 0.4)), (t) => (t / (LOCK - 0.4)) ** 3 * smooth((LOCK - 0.4 - t) / 0.05), 0.6), { gain: 0.3, wet: 0.2 });
  s.room(1.7, 0.55);
  s.save("gather", 0.42);
}
{
  const s = new Track(3.4);
  s.add(0, 1.5, blow(118, 44, 0.42), { gain: 0.6, wet: 0.08 });
  s.add(0, 0.2, wind(() => 620, (t) => smooth(t / 0.003) * Math.exp(-t / 0.03), 0.9), { gain: 0.5, wet: 0.4 });
  s.add(0, 1.4, metal(207, 0.34), { gain: 0.3, wet: 0.4, pan: -0.25 });
  s.add(0.014, 1.4, metal(294, 0.26), { gain: 0.2, wet: 0.4, pan: 0.3 });
  // The chord it comes to rest on, low to high, as the light runs round the emblem.
  [293.66, 440, 587.33, 739.99, 880, 1318.51].forEach((f, k) => s.add(0.015 + k * 0.045, 3.1, glass(f, 1.5 - k * 0.13, 0.014), { gain: 0.13 / (1 + k * 0.22), wet: 0.85, pan: (k % 2 ? 1 : -1) * k * 0.11 }));
  for (const side of [-1, 1]) {
    s.add(0, 3, choir([146.83, 220, 293.66, 440], (t) => smooth(t / 0.05) * Math.exp(-t / 0.8), (t) => 350 + 1500 * Math.exp(-t / 0.35)), { gain: 0.26, wet: 0.6, pan: side * 0.6 });
    // The last arcs run off along the gold.
    s.add(0.03, 0.9, lightning((t) => Math.exp(-t / 0.3)), { gain: 0.6, wet: 0.6, pan: (t) => side * clamp(0.1 + t) });
  }
  s.add(0.02, 2, thunder((t) => smooth(t / 0.1) * Math.exp(-t / 0.65)), { gain: 0.32, wet: 0.15 });
  s.room(2.8, 0.6);
  s.save("lock", 0.6);
}
{
  const s = new Track(3.1);
  s.add(0, 1.3, blow(98, 40, 0.38), { gain: 0.52, wet: 0.1 });
  // The burst runs out to both sides, lightning over it, its roll under it.
  for (const side of [-1, 1]) {
    s.add(0, 1.5, wind((t) => 420 + 2600 * Math.exp(-t / 0.4), (t) => smooth(t / 0.04) * Math.exp(-t / 0.34), 0.75), { gain: 0.3, wet: 0.35, pan: (t) => side * Math.min(1, 0.15 + t * 1.2) });
    s.add(0.02, 1.2, lightning((t) => 1.2 * Math.exp(-t / 0.34)), { gain: 0.6, wet: 0.6, pan: (t) => side * Math.min(1, 0.2 + t) });
    s.add(0, 2.6, choir([146.83, 220, 293.66, 440, 587.33], (t) => smooth(t / 0.12) * Math.exp(-t / 0.75), (t) => 500 + 2200 * smooth(t / 0.35) * Math.exp(-t / 0.7)), { gain: 0.3, wet: 0.6, pan: side * 0.7 });
  }
  s.add(0.03, 2.2, thunder((t) => smooth(t / 0.12) * Math.exp(-t / 0.7)), { gain: 0.4, wet: 0.15 });
  // Cells opening: a shower of small glass, thinning as it reaches the corners.
  for (let k = 0; k < 26; k++) {
    const way = (k / 26) ** 0.85;
    s.add(0.06 + way * 0.95 + random() * 0.03, 1, glass(NOTES[Math.floor(random() * 10)], 0.34, 0.012), { gain: 0.034 * (1 - way * 0.6), wet: 0.9, pan: noise() * (0.25 + 0.75 * way) });
  }
  s.room(2.6, 0.6);
  s.save("open", 0.5);
}
const CLOSE = 0.95;
{
  const s = new Track(CLOSE + 1);
  // As the opening backwards: from the corners in, quicker at first.
  for (let k = 0; k < 20; k++) {
    const way = (k / 20) ** 1.35;
    s.add(way * (CLOSE - 0.12), 0.8, glass(NOTES[9 - Math.floor(way * 7 + random() * 2.99)], 0.26, 0.012), { gain: 0.034, wet: 0.8, pan: noise() * (1 - way * 0.85) });
  }
  for (const side of [-1, 1]) {
    s.add(0, CLOSE, wind((t) => 320 + 1700 * (t / CLOSE) ** 1.5, (t) => (0.15 + 0.85 * (t / CLOSE) ** 1.8) * smooth(t / 0.1) * smooth((CLOSE - t) / 0.07), 0.7), { gain: 0.24, wet: 0.25, pan: (t) => side * (1 - t / CLOSE) });
    s.add(0, CLOSE + 0.3, choir([146.83, 220, 293.66, 440], (t) => smooth(t / 0.35) * smooth((CLOSE + 0.3 - t) / 0.4), (t) => 1800 - 1300 * clamp(t / CLOSE)), { gain: 0.24, wet: 0.5, pan: side * 0.6 });
    s.add(0.25, CLOSE - 0.25, lightning((t) => 0.5 * smooth(t / 0.4) * smooth((CLOSE - 0.25 - t) / 0.1)), { gain: 0.6, wet: 0.6, pan: (t) => side * (0.7 - t * 0.6) });
  }
  s.add(CLOSE - 0.03, 0.9, blow(92, 48, 0.24), { gain: 0.5, wet: 0.12 });
  s.add(CLOSE - 0.03, 0.8, metal(233, 0.18), { gain: 0.16, wet: 0.45 });
  s.room(1.8, 0.55);
  s.save("close", 0.42);
}
{
  const s = new Track(1.9);
  // The light goes out: a last chord that sinks away.
  [587.33, 440, 293.66, 220].forEach((f, k) => s.add(k * 0.06, 1.6, glass(f, 0.65, 0.02), { gain: 0.13, wet: 0.85, pan: (k - 1.5) * 0.25 }));
  s.add(0, 0.6, wind((t) => 1500 * Math.exp(-t / 0.2) + 160, (t) => smooth(t / 0.05) * Math.exp(-t / 0.16), 0.7), { gain: 0.2, wet: 0.35 });
  s.add(0, 0.5, lightning((t) => 0.8 * Math.exp(-t / 0.18)), { gain: 0.42, wet: 0.7 });
  s.room(1.9, 0.6);
  s.save("out", 0.3);
}
