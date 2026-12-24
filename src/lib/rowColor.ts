// The colours behind friends' rows in the social column: reading and writing them, and the tint a
// row gets from one, held back for light colours so the name and status on it stay readable.
import { toHsv, type Hsv } from "@/lib/iconColors";

/** Ready colours in the picker, two rows of six. */
export const ROW_COLORS = ["#c8374a", "#d9742b", "#c89b3c", "#4f9d4a", "#1f9e8f", "#0ac8b9", "#2f7fd6", "#4a55c9", "#8a4fd0", "#c44fa0", "#8c6a4a", "#8a93a0"] as const;

/** "#rrggbb" in lower case from what was typed ("F0A", "#ff00aa"), or null. */
export function readHex(text: string): string | null {
  const m = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(m)) return `#${m}`;
  if (/^[0-9a-f]{3}$/.test(m)) return `#${[...m].map((c) => c + c).join("")}`;
  return null;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export const hexToHsv = (hex: string): Hsv => toHsv(...channels(hex));

export function hsvToHex([h, s, v]: Hsv): string {
  const at = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return `#${[at(5), at(3), at(1)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** The see-through colour drawn behind a row; an offline friend's is fainter, like the rest of their row. */
export function rowTint(hex: string, offline: boolean): string {
  const [r, g, b] = channels(hex);
  const light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const alpha = (0.46 - 0.28 * light) * (offline ? 0.5 : 1);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}
