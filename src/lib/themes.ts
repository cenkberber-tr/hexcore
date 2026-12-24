// Hexcore's colours as themes. Every gold, blue and dark tone in the UI is a CSS variable (index.css,
// tailwind.config.js); a theme moves them to its own hue and keeps how light each looks, so texts
// stay as readable as in the original. The client's own interface pictures follow through a filter
// (themeArt.ts); its artwork (splashes, crests, currencies) keeps its colours.
import { tk } from "@/i18n";

export type Rgb = [number, number, number];
type Hsl = [number, number, number];

/** The original tones, by variable. `gold` follows the accent, `glow` the second colour. */
export const TONES = {
  gold: { "gold-1": "#f0e6d2", "gold-2": "#c8aa6e", "gold-3": "#c89b3c", "gold-4": "#785a28", "gold-5": "#463714", "gold-6": "#32281e", "gold-soft": "#cdbe91" },
  /** Used in the stylesheet and a few drawings only; they follow the accent too. */
  detail: { "gold-dim": "#695625", "gold-tip": "#614a1f", "gold-ring": "#98742f", "btn-edge": "#a68b53", "btn-lit-1": "#c3aa75", "btn-lit-2": "#bc9f55", "btn-lit-3": "#796131", "btn-pressed-1": "#553d1c", "btn-pressed-2": "#392b1b", "btn-text": "#e6d4a9", "btn-text-lit": "#fff0c6", "btn-fill": "#31332a", "btn-fill-lit": "#484430", "lamp-1": "#ffe9a8", "lamp-2": "#f5c542", "lamp-3": "#d49a1e", "lamp-4": "#a8700f", "lamp-light": "#f5b932", "badge": "#e5ba4f", "edge-on": "#b08d45", "edge-off": "#8a6b32", "edge-soft": "#a08a5c", "ring-1": "#a9852d", "ring-2": "#b88d35", "line-1": "#9b7d23", "line-2": "#c99c3d", "pill-1": "#372918", "pill-2": "#251a0c", "pill-3": "#4f391f", "pill-4": "#382f24" },
  /** The same for the blue-green buttons, which follow the second colour. */
  cool: { "cool-1": "#bfe1db", "cool-2": "#517274", "cool-3": "#17333a", "cool-4": "#10232c", "cool-5": "#e7fffb", "cool-6": "#7fbbb5", "cool-7": "#23525a", "cool-8": "#173740", "cool-9": "#a1afb4", "cool-10": "#3d4b50", "cool-11": "#15232a", "cool-12": "#1b2c34", "cool-lit": "#0acbe6", "cool-pale": "#b2d9db", "cool-text": "#a3c7c7" },
  glow: {
    "teal-1": "#cdfafa", "teal-2": "#0ac8b9", "teal-3": "#0397ab", "teal-4": "#005a82", "teal-5": "#0a323c", "teal-soft": "#59c8c5", smoke: "#04222f",
    "hex-black": "#010a13", "hex-bg": "#060e17", "hex-bg2": "#091722", "hex-panel": "#0b1924", "hex-raised": "#0f1f2b", "hex-line": "#233039", "hex-line2": "#3b4547",
  },
} as const;

export interface Theme {
  id: string;
  name: string;
  accent: string;
  glow: string;
}

export const DEFAULT_THEME = "hextech";
export const THEMES: Theme[] = [
  { id: DEFAULT_THEME, name: tk("Hextech"), accent: "#c8aa6e", glow: "#0ac8b9" },
  { id: "frost", name: tk("Frost"), accent: "#8fc3e8", glow: "#3f8cff" },
  { id: "shadow", name: tk("Shadow Isles"), accent: "#6fcfa5", glow: "#12c98a" },
  { id: "ember", name: tk("Ember"), accent: "#e58a5c", glow: "#ff5a36" },
  { id: "void", name: tk("Void"), accent: "#b58ae6", glow: "#8a4dff" },
  { id: "star", name: tk("Star"), accent: "#f0a0c8", glow: "#7aa2ff" },
  { id: "silver", name: tk("Silver"), accent: "#b4bcc6", glow: "#7f9fb4" },
];

const HEX = /^#[0-9a-f]{6}$/i;

export const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

export function toHsl([r, g, b]: Rgb): Hsl {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, s, l];
}

export function fromHsl([h, s, l]: Hsl): Rgb {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

/** The chosen theme: one of the list, or the player's own colour ("#rrggbb"). Unknown: the original. */
export function themeOf(choice: string): Theme {
  if (HEX.test(choice)) return { id: choice.toLowerCase(), name: tk("Your own colour"), accent: choice, glow: choice };
  return THEMES.find((x) => x.id === choice) ?? THEMES[0]!;
}

/** How light a colour looks, 0 to 1 (WCAG's relative luminance): blue looks darker than gold of the same HSL. */
export function brightness(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The colour of this hue that looks as light as `want`. */
function asLight(h: number, s: number, want: number): Rgb {
  let [low, high] = [0, 1];
  for (let i = 0; i < 16; i++) {
    const l = (low + high) / 2;
    if (brightness(fromHsl([h, s, l])) < want) low = l;
    else high = l;
  }
  return fromHsl([h, s, (low + high) / 2]);
}

function moved(tone: string, from: string, to: string): Rgb {
  const [h, s] = toHsl(toRgb(tone));
  const [h0, s0] = toHsl(toRgb(from));
  const [h1, s1] = toHsl(toRgb(to));
  // The original's tones wander a little in hue (its darks are bluer than its light); kept whole, a
  // blue theme's darks came out violet.
  const off = ((h - h0 + 540) % 360) - 180;
  return asLight(h1 + off * 0.25, Math.min(1, s * Math.min(1.6, s1 / s0)), brightness(toRgb(tone)));
}

/** The original's gold and blue-green, and what the theme makes of each. */
export function movedTones(choice: string): Record<"gold" | "teal", { from: Rgb; to: Rgb }> {
  const theme = themeOf(choice);
  const [base] = THEMES;
  return {
    gold: { from: toRgb(TONES.gold["gold-2"]), to: moved(TONES.gold["gold-2"], base!.accent, theme.accent) },
    teal: { from: toRgb(TONES.glow["teal-2"]), to: moved(TONES.glow["teal-2"], base!.glow, theme.glow) },
  };
}

/** The theme's gold as "#rrggbb", where a shade is made from it by adding an opacity ("#rrggbb40"). */
export function accentHex(choice: string): string {
  return themeOf(choice).id === DEFAULT_THEME ? TONES.gold["gold-2"] : `#${movedTones(choice).gold.to.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Every variable of a theme as "r g b"; none for the original, whose tones are in index.css. */
export function themeVars(choice: string): Record<string, string> {
  const theme = themeOf(choice);
  if (theme.id === DEFAULT_THEME) return {};
  const out: Record<string, string> = {};
  const [base] = THEMES;
  for (const [name, tone] of [...Object.entries(TONES.gold), ...Object.entries(TONES.detail)]) out[name] = moved(tone, base!.accent, theme.accent).join(" ");
  for (const [name, tone] of [...Object.entries(TONES.glow), ...Object.entries(TONES.cool)]) out[name] = moved(tone, base!.glow, theme.glow).join(" ");
  return out;
}

/** The smoke's colour, 0 to 1 each; null: its own blue. */
export function smokeTint(choice: string): Rgb | null {
  const theme = themeOf(choice);
  if (theme.id === DEFAULT_THEME) return null;
  const [h, s] = toHsl(toRgb(theme.glow));
  return fromHsl([h, Math.min(1, s), 0.5]).map((v) => v / 255) as Rgb;
}

let applied: string[] = [];
/** Puts the theme's colours on the page. */
export function applyTheme(choice: string) {
  const style = document.documentElement.style;
  const vars = themeVars(choice);
  for (const name of applied) if (!(name in vars)) style.removeProperty(`--${name}`);
  for (const [name, value] of Object.entries(vars)) style.setProperty(`--${name}`, value);
  applied = Object.keys(vars);
}
