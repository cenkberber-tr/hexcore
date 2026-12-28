// What a profile read from OP.GG or U.GG holds.
import type { MatchGame, RankedQueue } from "@/lib/types";

export interface PreviousSeasonPeak {
  tier: string;
  division: string;
  lp: number;
  timestamp?: number;
}
export interface PreviousSeasonBadge {
  seasonId: number;
  label: string;
  tier: string;
  division: string;
  lp: number;
  timestamp?: number;
  peak?: PreviousSeasonPeak;
}
export interface LpHistoryPoint {
  timestamp: number;
  label?: string;
  tier: string;
  division: string;
  lp: number;
  seasonId?: number;
  seasonLabel?: string;
  /** What the match really did, only where the source tells. A guess draws the line, it is never given as a number: a win under a penalty can bring nothing. */
  deltaLp?: number;
  win?: boolean;
  estimated?: boolean;
  isPeak?: boolean;
  /** Part of the inactivity-decay tail after the last ranked game (not a played match). */
  decay?: boolean;
  /** True when the upstream provider tagged this LP snapshot with an explicit queue type (Solo vs Flex). */
  queueVerified?: boolean;
}
export interface AverageTierInfo {
  tier: string;
  division: string;
  matchCount: number;
}
export interface ExternalProfile {
  source: "opgg" | "ugg" | "combined";
  gameName: string;
  tagLine: string;
  platformId: string;
  region: string;
  puuid: string;
  profileIconId: number;
  summonerLevel: number;
  soloQueue?: RankedQueue;
  flexQueue?: RankedQueue;
  previousSeasons: PreviousSeasonBadge[];
  flexPreviousSeasons?: PreviousSeasonBadge[];
  lpHistory?: LpHistoryPoint[];
  flexLpHistory?: LpHistoryPoint[];
  currentSeasonHigh?: LpHistoryPoint;
  flexSeasonHigh?: LpHistoryPoint;
  previousNames?: string[];
  averageEnemyTier?: AverageTierInfo;
  updatedAt?: string;
  renewableAt?: string;
}
export interface ExternalMatchesPage {
  games: MatchGame[];
  hasMore: boolean;
  nextPage: number;
  totalMatches: number;
  averageEnemyTier?: AverageTierInfo;
  opggNextCursor?: string;
  sources?: ("opgg" | "ugg")[];
}
