import { lcuAssetUrl, skinSplashUrl } from "./assets";

const STATIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default";

const ROLE_SLUGS: Record<string, string> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "middle",
  BOTTOM: "bottom",
  UTILITY: "utility",
};

/** Client art and videos for the honor voting ceremony (rcp-fe-lol-static-assets). */
export const HONOR_ASSETS = {
  bgVideo: `${STATIC}/videos/honor/voting_bg.webm`,
  bgStatic: `${STATIC}/images/honor/voting_bg_static.jpeg`,
  celebrationVideo: `${STATIC}/videos/honor/voting_votecast_celebration_v2.webm`,
  heart: `${STATIC}/images/honor/voting_heart.png`,
  diamond: `${STATIC}/images/honor/voting_diamond.png`,
  heartMini: `${STATIC}/images/honor/heart_miniicon.png`,
  tooltipIcon: `${STATIC}/images/honor/tooltip.png`,
  roleIcon(role?: string): string | null {
    const slug = role ? ROLE_SLUGS[role.trim().toUpperCase()] : undefined;
    return slug ? `${STATIC}/images/honor/roleicon_${slug}.png` : null;
  },
} as const;

export const DEFAULT_TIME_TO_VOTE_MS = 40_000;
export const POST_VOTING_DELAY_MS = 1800;
export const POST_VOTING_DELAY_REDUCED_MS = 500;

export interface HonorCandidate {
  puuid: string;
  summonerId?: number;
  summonerName?: string;
  riotIdGameName?: string;
  riotIdTagLine?: string;
  championId: number;
  championName?: string;
  skinSplashPath?: string;
  role?: string;
  botPlayer?: boolean;
}

export interface HonoredPlayer {
  recipientPuuid: string;
  honorType?: string;
}

export interface RawHonorBallot {
  gameId: number;
  eligibleAllies?: HonorCandidate[];
  eligibleOpponents?: HonorCandidate[];
  eligiblePlayers?: HonorCandidate[];
  honoredPlayers?: HonoredPlayer[];
  votePool?: { votes?: number };
}

export interface HonorBallot {
  gameId: number;
  allies: HonorCandidate[];
  opponents: HonorCandidate[];
  honoredPuuids: string[];
  totalVotes: number;
}

export interface HonorConfig {
  Enabled?: boolean;
  SecondsToVote?: number;
  honor2018Enabled?: boolean;
}

export interface PreEndOfGameSequenceEvent {
  name?: string;
  priority?: number;
}

/** Normalize the LCU honor ballot; returns null when there is nobody to vote on. */
export function normalizeBallot(raw: RawHonorBallot | null | undefined): HonorBallot | null {
  if (!raw) return null;
  const allies = raw.eligibleAllies ?? raw.eligiblePlayers ?? [];
  const opponents = raw.eligibleOpponents ?? [];
  if (allies.length === 0 && opponents.length === 0) return null;
  const totalVotes = Math.max(1, Math.min(4, raw.votePool?.votes ?? 1));
  const honoredPuuids = Array.from(new Set((raw.honoredPlayers ?? []).map((p) => p.recipientPuuid).filter(Boolean)));
  return {
    gameId: raw.gameId,
    allies,
    opponents,
    honoredPuuids,
    totalVotes,
  };
}

export function votesRemaining(totalVotes: number, honoredCount: number): number {
  return Math.max(0, totalVotes - honoredCount);
}

/** Slots for the vote indicator: `true` = available heart, `false` = used diamond. */
export function votingSlots(totalVotes: number, remaining: number): boolean[] {
  const count = Math.max(0, totalVotes);
  const avail = Math.max(0, Math.min(count, remaining));
  return Array.from({ length: count }, (_, i) => i < avail);
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min < 10 ? "0" : ""}${min}:${sec < 10 ? "0" : ""}${sec}`;
}

export function cardEntranceDelay(index: number, total: number, isOpponent: boolean): number {
  return Math.abs(index - (total - 1) / 2) * 0.06 + (isOpponent ? 0.14 : 0.06);
}

export function candidateSplashUrl(c: HonorCandidate): string {
  if (c.skinSplashPath) {
    const normalized = c.skinSplashPath.startsWith("/") ? c.skinSplashPath : `/${c.skinSplashPath}`;
    const mapped = lcuAssetUrl(normalized);
    if (mapped) return mapped;
  }
  return skinSplashUrl(c.championId * 1000);
}
