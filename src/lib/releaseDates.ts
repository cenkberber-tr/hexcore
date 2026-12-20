// When a champion or skin came out, for the champion page's full-screen view.
// Meraki has the champion's date and patch and every skin's date, up to mid-2025;
// the client's catalog (when it is running) fills in what came out later. A
// skin's patch is the newest patch whose notes came out on or before its date.
import type { PatchEntry } from "./patchNotes";

export interface Release {
  /** "2017-09-06" */
  date: string;
  patch: string | null;
}

/**
 * Fallback release dates & patches for champions released near/after Meraki's
 * mid-2025 freeze (or occasionally missing from Meraki when the client is closed).
 */
const RECENT_CHAMPION_RELEASES: Record<string, Release> = {
  Hwei: { date: "2023-12-06", patch: "13.24" },
  Smolder: { date: "2024-01-31", patch: "14.2" },
  Aurora: { date: "2024-07-17", patch: "14.14" },
  Ambessa: { date: "2024-11-06", patch: "14.22" },
  Mel: { date: "2025-01-23", patch: "25.S1.2" },
  Yunara: { date: "2025-07-16", patch: "25.14" },
  Zaahen: { date: "2025-11-19", patch: "25.23" },
};

/** Built-in release fallback when Meraki and the live client catalog don't have the champion. */
export function fallbackChampionRelease(alias: string): Release | null {
  return RECENT_CHAMPION_RELEASES[alias] ?? null;
}

const DAY = 86_400_000;

/** The patch a date falls in, from the patch notes list (newest first; back to 2019). */
export function patchForDate(date: string, patches: PatchEntry[]): string | null {
  const t = Date.parse(date);
  if (!Number.isFinite(t)) return null;
  const dated = patches.filter((p) => Number.isFinite(Date.parse(p.date)));
  if (!dated.length) return null;
  const oldest = Math.min(...dated.map((p) => Date.parse(p.date)));
  // Before the oldest listed patch: unknown (the list could be missing the right one).
  if (t < oldest) return null;
  // Notes are published a day or so before the patch; a skin released that day belongs to it.
  let best: { patch: string; at: number } | null = null;
  for (const p of dated) {
    const at = Date.parse(p.date);
    if (at <= t + DAY && (!best || at > best.at)) best = { patch: p.patch, at };
  }
  return best?.patch ?? null;
}

/** "1.0.0.131" → "V1.0.0.131"; "14.2" stays. */
export function patchLabel(p: string): string {
  return /^\d+\.\d+\.\d+\.\d+$/.test(p) ? `V${p}` : p;
}

/** The client's catalog dates: milliseconds (seconds on some entries) since 1970. */
export function catalogDate(v: number | undefined): string | null {
  if (!v || v <= 0) return null;
  const ms = v < 1e11 ? v * 1000 : v;
  const d = new Date(ms);
  // Placeholder dates (1970, far future) are left out.
  if (d.getUTCFullYear() < 2009 || ms > Date.now() + 365 * DAY) return null;
  return d.toISOString().slice(0, 10);
}
