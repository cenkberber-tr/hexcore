// Highlights: the clips you recorded from replays, as the client keeps them (/lol-highlights).
import { invoke } from "@tauri-apps/api/core";

export interface Highlight {
  id: number;
  name: string;
  filepath: string;
  mtimeMsUtc: number;
  fileSizeBytes: number;
}
export interface HighlightsConfig {
  isHighlightsEnabled?: boolean;
  invalidHighlightNameCharacters?: string;
}

export const HIGHLIGHTS = "/lol-highlights/v1/highlights";
export const HIGHLIGHTS_CONFIG = "/lol-highlights/v1/config";
export const MAX_HIGHLIGHT_NAME = 64;

/** The first character of the name that a file name can't have. */
export const badNameCharacter = (name: string, bad: string): string | null => [...name].find((c) => bad.includes(c)) ?? null;

/** Where the clip plays from (src-tauri/src/bridge.rs, `highlight_url`). */
export const highlightUrl = (id: number) => invoke<string>("highlight_url", { id });

/** The match and the number in a clip's own name ("16-23_TR1-1761178202_05"); null once it is renamed. */
export function clipOf(name: string): { gameId: number; n: number } | null {
  const m = /^\d+-\d+_[A-Z0-9]+-(\d+)_(\d+)$/.exec(name);
  return m ? { gameId: Number(m[1]), n: Number(m[2]) } : null;
}
