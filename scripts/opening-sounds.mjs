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
  /** A hall (Schroeder: combs side by side, then all-passes), a little different on each side. */
  room(size = 1, decay = 0.8, damp = 0.35) {
    for (const [side, spread] of [[this.left, 0], [this.right, 37]]) {
      const sum = new Float32Array(this.length);
      for (const base of [1687, 1601, 2053, 2251, 1423, 1949]) {
        const buffer = new Float32Array(Math.round((base + spread) * size));
        let low = 0;
        for (let i = 0, k = 0; i < this.length; i++, k = (k + 1) % buffer.length) {
          const y = buffer[k];
          low = y * (1 - damp) + low * damp;
          buffer[k] = this.send[i] + low * decay;
          sum[i] += y / 6;
        }
      }
      for (const base of [347, 113, 641]) {
        const buffer = new Float32Array(base + (spread >> 1));
        for (let i = 0, k = 0; i < this.length; i++, k = (k + 1) % buffer.length) {
          const y = buffer[k];
          const x = sum[i] + y * 0.5;
          buffer[k] = x;
          sum[i] = y - x * 0.5;
        }
      }
      for (let i = 0; i < this.length; i++) side[i] += sum[i];
    }
  }
  save(name, peak) {
    let top = 0;
    for (let i = 0; i < this.length; i++) {
      // A soft ceiling: blows get weight, not crackle.
      this.left[i] = Math.tanh(this.left[i]);
      this.right[i] = Math.tanh(this.right[i]);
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
/** Glass struck: a few pure tones that don't quite fit, the higher ones gone first. */
const glass = (pitch, ring = 0.9) => {
  const parts = [[1, 1, 1], [2.003, 0.32, 0.6], [2.756, 0.4, 0.42], [5.404, 0.16, 0.2], [8.93, 0.07, 0.09]];
  const turn = random() * TAU;
  return (t) => Math.min(1, t / 0.0025) * parts.reduce((sum, [f, g, r]) => sum + (pitch * f < 15000 ? Math.sin(TAU * pitch * f * t + turn * f) * g * Math.exp(-t / (ring * r)) : 0), 0);
};
/** A heavy metal part landing: many short tones and the click of the edge. */
const metal = (pitch, ring) => {
  const parts = [1, 1.483, 2.17, 2.76, 3.61, 4.83, 6.12, 7.9].map((f, k) => [f * (1 + noise() * 0.01), 1 / (1 + k * 0.55), ring / (1 + k * 0.5), random() * TAU]);
  return (t) => parts.reduce((sum, [f, g, r, turn]) => sum + Math.sin(TAU * pitch * f * t + turn) * g * Math.exp(-t / r), 0) * 0.4 + noise() * Math.exp(-t / 0.004) * 0.9;
};
/** A deep blow whose pitch falls. */
const blow = (from, to, ring) => {
  let turn = 0;
  return (t) => {
    turn += (TAU * (to + (from - to) * Math.exp(-t / 0.055))) / RATE;
    return Math.sin(turn) * Math.min(1, t / 0.002) * Math.exp(-t / ring);
  };
};
/** The core's hum: a low fifth, a little alive. */
const hum = (loud) => {
  let dark = 0;
  return (t) => {
    let x = 0;
    for (const [f, g] of [[73.42, 1], [110.3, 0.7], [146.6, 0.5], [220.6, 0.22]]) for (let k = 1; k < 6; k++) x += (Math.sin(TAU * f * k * t + k) * g) / k ** 1.4;
    dark += (x - dark) * 0.12;
    return dark * loud(t) * (0.85 + 0.15 * Math.sin(TAU * 5.3 * t));
  };
};
/** Lightning: short crackles, thick at first. */
const crackle = (loud) => {
  let spark = 0;
  let low = 0;
  return (t) => {
    if (random() < 0.0035 * loud(t)) spark = 0.4 + random() * 0.6;
    spark *= 0.982;
    const x = noise() * spark;
    low += (x - low) * 0.45;
    return x - low;
  };
};

// D major with its ninth: bright, at rest.
const NOTES = [587.33, 739.99, 880, 1108.73, 1174.66, 1318.51, 1479.98, 1760, 2217.46, 2349.32, 2637.02, 2959.96];
const LOCK = 1.42;
mkdirSync(OUT, { recursive: true });

{
  const s = new Track(LOCK + 0.5);
  const upTo = (t) => clamp(t / LOCK);
  // The core lights: a strike, and its hum comes up.
  s.add(0.03, 0.6, crackle((t) => Math.exp(-t / 0.16)), { gain: 0.9, wet: 0.35 });
  s.add(0.03, 0.8, blow(170, 60, 0.16), { gain: 0.35 });
  s.add(0, LOCK + 0.06, hum((t) => smooth(t / 0.5) * (0.35 + 0.65 * upTo(t) ** 2) * smooth((LOCK + 0.05 - t) / 0.06)), { gain: 0.16, wet: 0.15 });
  s.add(0.25, LOCK - 0.25, crackle((t) => 0.35 + 0.5 * upTo(t)), { gain: 0.35, wet: 0.4, pan: (t) => Math.sin(t * 9) * 0.5 });
  // Six parts fly in from around, each past the ear.
  [0.18, 0.3, 0.42, 0.55, 0.66, 0.78].forEach((at, k) => {
    const side = k % 2 ? 0.8 : -0.8;
    s.add(at, 0.62, wind((t) => 380 + 2100 * Math.sin(Math.PI * clamp(t / 0.62)) ** 2 + k * 90, (t) => Math.sin(Math.PI * clamp(t / 0.62)) ** 3, 0.45), { gain: 0.3, wet: 0.3, pan: (t) => side * (1 - t / 0.62) });
    s.add(at + 0.34, 0.9, glass(NOTES[[0, 4, 2, 6, 5, 7][k]], 0.35), { gain: 0.035, wet: 0.9, pan: side * 0.6 });
  });
  // Everything is drawn together, then a breath of nothing before the blow.
  s.add(0.45, LOCK - 0.45, wind((t) => 260 * 22 ** (t / (LOCK - 0.45)), (t) => (t / (LOCK - 0.45)) ** 3.2 * smooth((LOCK - 0.45 - t) / 0.035), 0.35), { gain: 0.55, wet: 0.12 });
  s.room(1, 0.74);
  s.save("gather", 0.5);
}
{
  const s = new Track(3.2);
  s.add(0, 1.2, blow(150, 41, 0.34), { gain: 1.25, wet: 0.05 });
  s.add(0, 0.09, wind(() => 1500, (t) => Math.exp(-t / 0.014), 0.9), { gain: 1.1, wet: 0.35 });
  s.add(0, 1.4, metal(311, 0.3), { gain: 0.42, wet: 0.35, pan: -0.25 });
  s.add(0.011, 1.4, metal(418, 0.22), { gain: 0.3, wet: 0.35, pan: 0.3 });
  // The glass chord, low to high, as the light runs round the emblem.
  [293.66, 440, 587.33, 739.99, 880, 1318.51, 1760].forEach((f, k) => s.add(0.012 + k * 0.028, 2.9, glass(f, 1.5 - k * 0.12), { gain: 0.15 / (1 + k * 0.16), wet: 0.75, pan: (k % 2 ? 1 : -1) * k * 0.1 }));
  s.add(0.02, 0.9, wind((t) => 5200 - 3800 * clamp(t / 0.7), (t) => Math.exp(-t / 0.2), 0.5), { gain: 0.16, wet: 0.5 });
  s.room(1.25, 0.86);
  s.save("lock", 0.72);
}
{
  const s = new Track(2.9);
  s.add(0, 1.1, blow(120, 36, 0.3), { gain: 1, wet: 0.08 });
  s.add(0, 0.8, metal(262, 0.16), { gain: 0.22, wet: 0.4 });
  // The burst runs out to both sides.
  for (const side of [-1, 1]) s.add(0, 1.3, wind((t) => 700 + 5200 * Math.exp(-t / 0.35), (t) => Math.min(1, t / 0.02) * Math.exp(-t / 0.3), 0.55), { gain: 0.42, wet: 0.3, pan: (t) => side * Math.min(1, 0.15 + t * 1.3) });
  // Cells opening: a shower of small glass, thinning as it reaches the corners.
  for (let k = 0; k < 46; k++) {
    const way = (k / 46) ** 0.85;
    s.add(0.05 + way * 0.95 + random() * 0.03, 0.9, glass(NOTES[3 + Math.floor(random() * 9)] * (random() < 0.4 ? 2 : 1), 0.28), { gain: 0.05 * (1 - way * 0.6), wet: 0.7, pan: noise() * (0.25 + 0.75 * way) });
  }
  [587.33, 880, 1318.51].forEach((f, k) => s.add(0.03 + k * 0.05, 2.4, glass(f, 1.1), { gain: 0.08, wet: 0.8, pan: (k - 1) * 0.5 }));
  s.room(1.3, 0.85);
  s.save("open", 0.62);
}
const CLOSE = 0.95;
{
  const s = new Track(CLOSE + 0.75);
  // As the opening backwards: from the corners in, quicker at first.
  for (let k = 0; k < 34; k++) {
    const way = (k / 34) ** 1.35;
    s.add(way * (CLOSE - 0.12), 0.7, glass(NOTES[11 - Math.floor(way * 8 + random() * 2.99)] * (way < 0.4 ? 2 : 1), 0.2), { gain: 0.045, wet: 0.6, pan: noise() * (1 - way * 0.85) });
  }
  for (const side of [-1, 1]) s.add(0, CLOSE, wind((t) => 500 + 3600 * (t / CLOSE) ** 1.5, (t) => (0.15 + 0.85 * (t / CLOSE) ** 1.8) * smooth(t / 0.08) * smooth((CLOSE - t) / 0.05), 0.5), { gain: 0.36, wet: 0.2, pan: (t) => side * (1 - t / CLOSE) });
  s.add(CLOSE - 0.03, 0.7, blow(120, 48, 0.17), { gain: 0.65, wet: 0.1 });
  s.add(CLOSE - 0.03, 0.6, metal(349, 0.12), { gain: 0.24, wet: 0.4 });
  s.room(1, 0.76);
  s.save("close", 0.5);
}
{
  const s = new Track(1.7);
  // The light goes out: a last chord that sinks away.
  [880, 587.33, 440, 293.66].forEach((f, k) => s.add(k * 0.05, 1.4, glass(f, 0.6), { gain: 0.14, wet: 0.8, pan: (k - 1.5) * 0.25 }));
  s.add(0, 0.5, wind((t) => 3000 * Math.exp(-t / 0.16) + 160, (t) => Math.min(1, t / 0.03) * Math.exp(-t / 0.14), 0.5), { gain: 0.3, wet: 0.3 });
  s.room(1.1, 0.8);
  s.save("out", 0.36);
}
