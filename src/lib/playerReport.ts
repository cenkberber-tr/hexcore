// Reporting a player, by the client's own rules (its report window, rcp-fe-lol-shared-components,
// and its chat reports, rcp-fe-lol-social): which reasons there are, who can be reported from where,
// and what is sent. Champion select has its own list (features/champselect/reports.ts).
import { t, tk } from "@/i18n";

export const REPORTS = "/lol-player-report-sender/v1";
export const DM_REPORTS = `${REPORTS}/direct-message-reports`;
export const reportedPath = (gameId: number) => `${REPORTS}/reported-players/gameId/${gameId}`;

/** At most this many reasons in one report. */
export const MAX_REASONS = 3;
export const MAX_COMMENT = 255;
/** From match history a game can be reported for five days after it started. */
export const REPORT_WINDOW_MS = 432_000_000;

const REASONS = {
  LEAVING_AFK: { title: tk("Leaving the game / AFK"), text: tk("Disconnected, not actively participating") },
  ASSISTING_ENEMY_TEAM: { title: tk("Team sabotage"), text: tk("Intentional feeding, disrupting teammates, assisting enemy team") },
  THIRD_PARTY_TOOLS: { title: tk("Cheating"), text: tk("Scripting, using unapproved third-party programs") },
  RANK_MANIPULATION: { title: tk("Rank manipulation"), text: tk("Smurfing, boosting, win-trading, deranking") },
  BOTTING: { title: tk("Botting"), text: tk("Utilizing AFK or leveling bots to inactively participate or unfairly earn progress") },
  VERBAL_ABUSE: { title: tk("Chat / ping abuse"), text: tk("Bullying, harassment, threats, hate speech, chat/ping spam") },
  COMMS_ABUSE_VOICE: { title: tk("Voice comms abuse"), text: tk("Bullying, harassment, threats, hate speech in team voice") },
  INAPPROPRIATE_NAME: { title: tk("Offensive name"), text: tk("Inappropriate or offensive account name, tagline, team name") },
} as const;
export type Reason = keyof typeof REASONS;
export const reasonTitle = (r: Reason) => t(REASONS[r].title);
export const reasonText = (r: Reason) => t(REASONS[r].text);

/** The reasons under their headings, in the client's order; voice only where team voice is on. */
export const reasonGroups = (teamVoice: boolean): { title: string; reasons: Reason[] }[] => [
  { title: t("Play to win."), reasons: ["LEAVING_AFK", "ASSISTING_ENEMY_TEAM"] },
  { title: t("Play fair."), reasons: ["THIRD_PARTY_TOOLS", "RANK_MANIPULATION", "BOTTING"] },
  { title: t("Play with respect."), reasons: ["VERBAL_ABUSE", ...(teamVoice ? (["COMMS_ABUSE_VOICE"] as const) : []), "INAPPROPRIATE_NAME"] },
];

/** Picks or unpicks a reason; past the third nothing more is taken. */
export function toggleReason(picked: Reason[], r: Reason): Reason[] {
  if (picked.includes(r)) return picked.filter((x) => x !== r);
  return picked.length >= MAX_REASONS ? picked : [...picked, r];
}

/** Reasons already given for this player during the game: the window opens with them picked. */
export function reasonsInGame(reports: { offenderPuuid?: string; categories?: string[] }[] | undefined, puuid: string, teamVoice: boolean): Reason[] {
  const given = Array.isArray(reports) ? (reports.find((r) => r?.offenderPuuid === puuid)?.categories ?? []) : [];
  return reasonGroups(teamVoice)
    .flatMap((g) => g.reasons)
    .filter((r) => given.includes(r))
    .slice(0, MAX_REASONS);
}

/** The game a player is reported for. */
export interface ReportGame {
  gameId: number;
  /** The end-of-game screen, or a match looked at later: the client has a call for each. */
  from: "postgame" | "history";
  championId: number;
  /** You were in it. */
  played: boolean;
  /** Custom games can't be reported from the end-of-game screen. */
  custom?: boolean;
  /** When it started (ms). */
  startedAt?: number;
  /** A sample from the Debug window: nothing is ever sent. */
  sample?: boolean;
}

export function canReport(game: ReportGame | undefined, player: { puuid: string; local: boolean }, reported: string[] | undefined, now: number): boolean {
  if (!game || !game.gameId || !player.puuid || player.local || !game.played) return false;
  if (Array.isArray(reported) && reported.includes(player.puuid)) return false;
  if (game.from === "postgame") return !game.custom;
  return !!game.startedAt && now - game.startedAt <= REPORT_WINDOW_MS;
}

export const reportPath = (game: ReportGame) => `${REPORTS}/${game.from === "history" ? "match-history-reports" : "end-of-game-reports"}`;

export function reportBody(game: ReportGame, puuid: string, reasons: Reason[], comment: string) {
  const text = comment.trim().slice(0, MAX_COMMENT);
  return { offenderPuuid: puuid, gameId: game.gameId, categories: reasons, ...(text ? { comment: text } : {}) };
}

/** A chat can be reported once the other player has written in it, and once only. */
export type ChatReportState = "ready" | "reported" | "no-messages";

export function chatReportState(puuid: string, reported: string[] | undefined, messages: { fromId: string; type: string }[] | undefined): ChatReportState {
  if (Array.isArray(reported) && reported.includes(puuid)) return "reported";
  const wrote = Array.isArray(messages) && messages.some((m) => m.type !== "system" && !!puuid && m.fromId.startsWith(puuid));
  return wrote ? "ready" : "no-messages";
}
