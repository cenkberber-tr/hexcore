import { localeTag, t, tk } from "@/i18n";
import { LcuError } from "@/lib/lcu";
import { NO_ANSWER, wentUnanswered } from "@/lib/noAnswer";

const TIER_NAMES: Record<string, string> = {
  IRON: tk("Iron"),
  BRONZE: tk("Bronze"),
  SILVER: tk("Silver"),
  GOLD: tk("Gold"),
  PLATINUM: tk("Platinum"),
  EMERALD: tk("Emerald"),
  DIAMOND: tk("Diamond"),
  MASTER: tk("Master"),
  GRANDMASTER: tk("Grandmaster"),
  CHALLENGER: tk("Challenger"),
};

export const isRanked = (tier: string | undefined | null) => !!tier && tier !== "NONE" && tier in TIER_NAMES;

export const tierName = (tier: string) => (TIER_NAMES[tier] ? t(TIER_NAMES[tier]!) : tier);

export function formatRank(tier: string, division: string): string {
  if (!isRanked(tier)) return t("Unranked");
  const name = tierName(tier);
  const apex = tier === "MASTER" || tier === "GRANDMASTER" || tier === "CHALLENGER";
  return apex || division === "NA" ? name : `${name} ${division}`;
}

export function winRate(wins: number, losses: number): string {
  const total = wins + losses;
  return total === 0 ? "—" : t("{n}%", { n: Math.round((wins / total) * 100) });
}

export function kda(k: number, d: number, a: number): string {
  return d === 0 ? t("Perfect") : formatDecimal((k + a) / d, 2);
}

export function duration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function timeAgo(ms: number): string {
  const diff = Date.now() - ms;
  const min = Math.round(diff / 60000);
  if (min < 60) return t("{n}m ago", { n: Math.max(1, min) });
  const h = Math.round(min / 60);
  if (h < 24) return t("{n}h ago", { n: h });
  return t("{n}d ago", { n: Math.round(h / 24) });
}

/** How long until `ms`: "3d 4h left", "5h 20m left", "12m left" (null once it has passed). */
export function timeLeft(ms: number): string | null {
  const min = Math.floor((ms - Date.now()) / 60000);
  if (min < 0) return null;
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return t("{d}d {h}h left", { d, h });
  if (h > 0) return t("{h}h {m}m left", { h, m });
  return t("{m}m left", { m: Math.max(1, m) });
}

export const formatNumber = (n: number) => n.toLocaleString(localeTag());
/** With `digits` places after the point, written as the language does ("2,50"). */
export const formatDecimal = (n: number, digits: number) => n.toLocaleString(localeTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

const PHASES: Record<string, string> = {
  None: tk("In the main menu"),
  Lobby: tk("In Lobby"),
  Matchmaking: tk("In Queue"),
  ReadyCheck: tk("Match Found"),
  ChampSelect: tk("In champion select"),
  GameStart: tk("Game is loading"),
  InProgress: tk("In Game"),
  Reconnect: tk("Reconnect"),
  WaitingForStats: tk("Waiting for Stats"),
  PreEndOfGame: tk("Post Game"),
  EndOfGame: tk("Post Game"),
};

export const formatPhase = (p: string | null | undefined) => (p ? (PHASES[p] ? t(PHASES[p]!) : p) : "—");

// Error codes the client puts in `message`, worth a plain sentence of their own.
const LCU_CODES: Record<string, string> = {
  LOBBY_NOT_FOUND: tk("You're not in a lobby."),
  INVALID_LOBBY: tk("The client didn't accept this lobby setup."),
  // Its one answer for every reason; lib/startQueue finds out which.
  GATEKEEPER_RESTRICTED: tk("The client doesn't let you queue right now."),
  INVALID_PERMISSIONS: tk("You don't have permission for this in the lobby."),
};

/** "INVALID_LOBBY"-style codes, short enough to show as a reference. */
const isCode = (s: string) => /^[A-Z0-9_]{3,40}$/.test(s);

/**
 * A League client error as a sentence for people, with the client's code (or
 * HTTP status) in brackets for reference. The full request stays in the console.
 */
function lcuErrorText(e: LcuError): string {
  const body = (e.body && typeof e.body === "object" ? e.body : {}) as { message?: unknown; errorCode?: unknown };
  const msg = typeof body.message === "string" ? body.message.trim() : "";
  const code = isCode(msg) ? msg : typeof body.errorCode === "string" && body.errorCode !== "RPC_ERROR" ? body.errorCode : "";
  const status = e.status ?? 0;
  const known = code && LCU_CODES[code] ? t(LCU_CODES[code]!) : null;
  const text =
    known ??
    (status === 401 || status === 403
      ? t("The client refused this action.")
      : status === 404
        ? t("The client couldn't find what this needs right now.")
        : status === 429
          ? t("Too many requests. Wait a moment and try again.")
          : status >= 500
            ? t("The client ran into an error. Try again in a moment.")
            : t("The client didn't accept this request."));
  // A readable message from the client (not a code) adds useful detail.
  const detail = code || (msg && msg.length <= 120 ? msg : "") || (status ? `HTTP ${status}` : "");
  return detail ? `${text} (${detail})` : text;
}

/** Errors the Rust side sends as plain strings (see src-tauri/src/error.rs). */
function backendErrorText(s: string): string {
  if (s === "The client is not connected") return t("The client isn't connected.");
  if (s === NO_ANSWER) return t("The client didn't answer. It may be busy or closing.");
  // A website or the Riot Client: the text has the whole address in it.
  if (wentUnanswered(s)) return t("No answer came. Check your connection and try again.");
  return s;
}

export function errorMessage(e: unknown): string {
  if (e instanceof LcuError) {
    console.warn(e.message, e.body);
    return lcuErrorText(e);
  }
  if (e instanceof Error) return backendErrorText(e.message);
  if (typeof e === "string") return backendErrorText(e);
  return t("Unknown error");
}
