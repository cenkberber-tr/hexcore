// Match replays through the League client's own replay service (/lol-replays): the client
// downloads the .rofl into its Replays folder and plays it in its own replay viewer. Works for
// any match of the current patch on the client's server, not only the 20 the client lists.
import { lcu, LcuError } from "./lcu";
import type { MatchGame } from "./types";

/** The client's replay states (see /lol-replays/v1/metadata/{gameId}). */
export type ReplayState =
  | "checking"
  | "download"
  | "downloading"
  | "watch"
  | "incompatible"
  | "unsupported"
  | "lost"
  | "error"
  | "unknown";

export interface ReplayMetadata {
  gameId: number;
  state: ReplayState;
  /** 0-100 while downloading. */
  downloadProgress: number;
}

export interface ReplayConfiguration {
  gameVersion: string;
  isReplaysEnabled: boolean;
  isReplaysForMatchHistoryEnabled: boolean;
  isPlayingGame: boolean;
  isPlayingReplay: boolean;
  isPatching: boolean;
  isInTournament: boolean;
}

const COMPONENT = { componentType: "replay-button_match-history" };

/** "16.23.841.8428" / "16_23" → "16.23". */
export function patchOf(version: string | undefined): string | null {
  const m = version ? /^(\d+)[._](\d+)/.exec(version.trim()) : null;
  return m ? `${Number(m[1])}.${Number(m[2])}` : null;
}

/** Whether a match can have a replay with this client: same patch, real (not hashed) game id. */
export function replayEligible(game: Pick<MatchGame, "gameId" | "gameVersion">, clientVersion: string | undefined): boolean {
  const patch = patchOf(game.gameVersion);
  return !!patch && patch === patchOf(clientVersion) && Number.isSafeInteger(game.gameId) && game.gameId > 0;
}

function normalize(raw: unknown, gameId: number): ReplayMetadata {
  const r = (raw ?? {}) as { state?: string; downloadProgress?: number };
  const known: ReplayState[] = ["checking", "download", "downloading", "watch", "incompatible", "unsupported", "lost", "error"];
  const state = known.includes(r.state as ReplayState) ? (r.state as ReplayState) : "unknown";
  const progress = typeof r.downloadProgress === "number" && r.downloadProgress >= 0 && r.downloadProgress <= 100 ? r.downloadProgress : 0;
  return { gameId, state, downloadProgress: progress };
}

/** What the client knows about a match's replay, or null when it has no record of it yet. */
export async function readReplay(gameId: number): Promise<ReplayMetadata | null> {
  try {
    return normalize(await lcu.get(`/lol-replays/v1/metadata/${gameId}`), gameId);
  } catch (e) {
    if (e instanceof LcuError && e.status === 404) return null;
    throw e;
  }
}

/** Make the client look the match's replay up (a local record only; nothing is downloaded). */
export async function prepareReplay(game: Pick<MatchGame, "gameId" | "gameVersion" | "gameType" | "queueId" | "gameCreation" | "gameDuration">): Promise<ReplayMetadata> {
  const known = await readReplay(game.gameId);
  if (known && known.state !== "unknown") return known;
  await lcu.post(`/lol-replays/v2/metadata/${game.gameId}/create`, {
    gameVersion: game.gameVersion ?? "",
    gameType: game.gameType ?? "MATCHED_GAME",
    queueId: game.queueId,
    gameEnd: game.gameCreation + game.gameDuration * 1000,
  });
  return (await readReplay(game.gameId)) ?? { gameId: game.gameId, state: "unknown", downloadProgress: 0 };
}

export async function downloadReplay(gameId: number): Promise<void> {
  await lcu.post(`/lol-replays/v1/rofls/${gameId}/download/graceful`, COMPONENT);
}

export async function watchReplay(gameId: number): Promise<void> {
  await lcu.post(`/lol-replays/v1/rofls/${gameId}/watch`, COMPONENT);
}
