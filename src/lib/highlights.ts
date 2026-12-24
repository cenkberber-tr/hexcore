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
