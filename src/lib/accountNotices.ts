// Notices Riot sends about the account: leaver warnings, restrictions, feedback on your reports. The
// client shows them as dialogs over its own screens, which Hexcore covers, so Hexcore shows them.
// What can be read and answered in full is shown here. A penalty card (with its games and chat), a
// behaviour warning, a suspension or the Community Pact is Riot's own page to read and accept: for
// those Hexcore only says there is one and opens the client's.
import { localeTag, t, tk } from "@/i18n";

export interface LeaverNotice {
  id: number;
  type: string;
  punishedGamesRemaining?: number;
  queueLockoutTimerExpiryUtcMillisDiff?: number;
}
interface Mail {
  mailId: string;
  message: string;
}
export interface NoticeSources {
  leaver?: LeaverNotice[];
  feedback?: { id: number; type: string }[];
  feedbackTexts?: { key: string; title: string; message: string }[];
  remedies?: Mail[];
  hostage?: { offenderPuuid?: string; wasGameTerminated?: boolean };
  chatRestriction?: { id?: number; source?: string; gamesRemaining?: number; expirationMillis?: number; displayReformCard?: boolean };
  /** The client's own switch: a chat restriction is told at sign-in. */
  tellChatRestriction?: boolean;
  penaltyCard?: { id?: number };
  penaltyCards?: Record<string, { isUnread?: boolean }>;
  warnings?: Mail[];
  ban?: { id?: number; displayReformCard?: boolean };
  pact?: { message?: string };
}

export interface AccountNotice {
  key: string;
  title: string;
  body: string[];
  /** Riot asks the player to type this before the notice can be closed. */
  agree?: string;
  /** Told to the client once the player has read it, so it doesn't come back. */
  ack?: { method: "del" | "put" | "post"; path: string };
  /** A player the text is about: {name} in the body is theirs. */
  about?: string;
  /** Only the client can show it in full. */
  inClient?: boolean;
}

/** Nothing covers a game or a choice that is running; the notices wait until it is over. */
const BUSY = new Set(["ReadyCheck", "ChampSelect", "GameStart", "InProgress", "Reconnect", "WaitingForStats", "PreEndOfGame"]);
export const noticesWait = (phase: string | null | undefined) => !phase || BUSY.has(phase);

const REASONS: Record<string, string> = {
  GAMEPLAY_VIOLATION: tk("sabotaging the team"),
  NEGATIVE_IN_GAME_BEHAVIOR: tk("sabotaging the team"),
  INAPPROPRIATE_TEXT: tk("disruptive chat"),
  INAPPROPRIATE_VOICE: tk("voice chat abuse"),
  DISRUPTIVE_PINGING: tk("disruptive pinging"),
  AWAY_FROM_KEYBOARD: tk("leaving the game or going AFK"),
  RANK_MANIPULATION_HITCHHIKER: tk("rank manipulation (hitchhiking)"),
  RANK_MANIPULATION_BOOSTEE: tk("rank manipulation (boosting)"),
  DIRECT_MESSAGE_ABUSE: tk("inappropriate direct messages"),
  LEAGUE_DM_ABUSE: tk("inappropriate direct messages"),
};
const REWARDS: Record<string, string> = {
  LP_CONSOLATION: tk("{n} Consolation LP"),
  XP_BOOSTED_GAMES: tk("{n} Exp Boosted Game(s)"),
  AUTOFILL_PROTECTED_GAMES: tk("{n} Autofill Protected Game(s)"),
  ARAM_REROLL_REFUND: tk("Guaranteed ARAM Blessing"),
};

/** A queue lockout's length, rounded up to 5 minutes as the client does: "1d 2h 5m". */
export function lockoutLength(ms: number): string {
  const min = Math.ceil(Math.max(0, ms) / 300_000) * 5;
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return [d && t("{n}d", { n: d }), h && t("{n}h", { n: h }), (m || min === 0) && t("{n}m", { n: m })].filter(Boolean).join(" ");
}

function leaverNotice(n: LeaverNotice): AccountNotice | null {
  const games = n.punishedGamesRemaining ?? 0;
  const base = { key: `leaver-${n.id}`, ack: { method: "del", path: `/lol-leaver-buster/v1/notifications/${n.id}` } as const };
  switch (n.type) {
    case "TaintedWarning":
      return {
        ...base,
        title: t("Leaver Warning"),
        body: [t("Leaving a game or going AFK, even by accident, wastes everyone's time and hurts your team. If it keeps happening, the penalties get harsher. Can you agree not to leave any more games?")],
        agree: t("I Agree"),
      };
    case "PreLockoutWarning":
      return {
        ...base,
        title: t("Leaver Level Warning"),
        body: [t("Your leaver level is high because you were idle in games or left them. Play full games without idling or leaving to lower it. If it continues, you will be locked out of the queue.")],
        agree: t("I Agree"),
      };
    case "OnLockoutWarning":
      return {
        ...base,
        title: t("Leaver Level Increase"),
        body: [
          t("Your leaver level went up because you were idle in games or left them. You can't queue for {time}, and your queues start with a delay.", { time: lockoutLength(n.queueLockoutTimerExpiryUtcMillisDiff ?? 0) }),
          t("Play full games without idling or leaving to lower it."),
        ],
        agree: t("I Agree"),
      };
    case "PunishmentIncurred":
      return { ...base, title: t("Low Priority Queue"), body: [t("Because of recent leaving and AFK behavior on this account, you are in a lower priority queue for {n} matchmade games.", { n: games })] };
    case "RankedRestrictedGames":
      return {
        ...base,
        title: t("Ranked Restriction"),
        body: [t("Because of your recent penalty you can't queue for Ranked for {n} games. Win games without disruptive behavior to lift it.", { n: games })],
        agree: t("I Understand"),
      };
    default:
      return null;
  }
}

function remedyNotice(mail: Mail): AccountNotice | null {
  let m: { offenderPuuid?: string; didReportOffender?: boolean; transgressionType?: string; remedyRewards?: { remedyRewardType: string; rewardAmount?: number }[] };
  try {
    m = JSON.parse(mail.message);
  } catch {
    return null;
  }
  if (!m || typeof m !== "object") return null;
  const reason = REASONS[m.transgressionType ?? ""];
  const rewards = (m.remedyRewards ?? []).filter((r) => REWARDS[r.remedyRewardType]).map((r) => t(REWARDS[r.remedyRewardType]!, { n: r.rewardAmount ?? 1 }));
  return {
    key: `remedy-${mail.mailId}`,
    title: m.didReportOffender ? t("Report Feedback") : t("Feedback Update"),
    // {name} stays in the text: the dialog fills it in once it knows it.
    body: [
      reason ? t("{name} was penalized. Reason: {reason}.", { reason: t(reason) }) : t("{name} was penalized after one of your recent games."),
      ...(rewards.length ? [t("To make up for that game, you get: {rewards}.", { rewards: rewards.join(", ") })] : []),
      m.didReportOffender ? t("Thanks for your report.") : t("Reports by you and your teammates help, thank you."),
    ],
    about: m.offenderPuuid,
    ack: { method: "put", path: `/lol-remedy/v1/ack-remedy-notification/${mail.mailId}` },
  };
}

const list = <T>(x: T[] | undefined | null): T[] => (Array.isArray(x) ? x : []);
const isWarning = (m: Mail) => {
  try {
    return JSON.parse(m.message)?.alert_type === "WARNING";
  } catch {
    return false;
  }
};

/** Every notice waiting for the player, the ones about their own account first. */
export function accountNotices(s: NoticeSources): AccountNotice[] {
  const out: (AccountNotice | null)[] = [];
  const inClient = (key: string, title: string, text: string) => out.push({ key, title, body: [text], inClient: true });
  if (s.ban?.id && !s.ban.displayReformCard) inClient(`ban-${s.ban.id}`, t("Account Suspended"), t("Riot has suspended this account. The client shows the reason and how long it lasts."));
  const cards = Object.entries(s.penaltyCards ?? {}).filter(([, c]) => c?.isUnread);
  const penalty = t("Riot has given this account a penalty. The card in the client shows the reason, the games it is about and how long it lasts.");
  for (const [id] of cards) inClient(`card-${id}`, t("Penalty on your account"), penalty);
  if (!cards.length && s.penaltyCard?.id) inClient(`card-${s.penaltyCard.id}`, t("Penalty on your account"), penalty);
  for (const m of list(s.warnings).filter(isWarning)) inClient(`warning-${m.mailId}`, t("Behavior Warning"), t("Riot has sent you a warning about your behavior. It has to be read and accepted in the client."));
  if (s.pact) inClient("pact", t("Community Pact"), t("Riot asks you to read and accept the Community Pact before you can play. It opens in the client."));
  out.push(...list(s.leaver).map(leaverNotice));
  const chat = s.chatRestriction;
  if (chat?.id && chat.source === "Login" && s.tellChatRestriction && !chat.displayReformCard) {
    const until = chat.expirationMillis ?? 0;
    out.push({
      key: `chat-${chat.id}`,
      title: t("Chat is restricted"),
      body: [
        until > 0
          ? t("Because of unsportsmanlike conduct your in-game chat is limited until {date}.", { date: new Date(until).toLocaleString(localeTag()) })
          : t("Because of unsportsmanlike conduct your in-game chat is limited for {n} games.", { n: chat.gamesRemaining ?? 0 }),
      ],
    });
  }
  if (s.hostage?.offenderPuuid) {
    out.push({
      key: `hostage-${s.hostage.offenderPuuid}`,
      title: s.hostage.wasGameTerminated ? t("Game Terminated") : t("Report Feedback"),
      body: [
        s.hostage.wasGameTerminated
          ? t("Riot found that {name} was disruptive on purpose in champion select, and closed the lobby for you. They were penalized.")
          : t("{name} was penalized for disrupting your recent champion select. Reports by you and your teammates help, thank you."),
      ],
      about: s.hostage.offenderPuuid,
    });
  }
  out.push(...list(s.remedies).map(remedyNotice));
  for (const f of list(s.feedback)) {
    const cheating = f.type === "tribunal.cheating.feedback";
    if (!cheating && !/^tribunal\.(previous_)?reporter\.feedback$/.test(f.type)) continue;
    out.push({
      key: `feedback-${f.id}`,
      title: t("Report Feedback"),
      body: [cheating ? t("Your report of a player cheating was confirmed, and the player was banned. Thanks for the help!") : t("Your recent report of a player was verified, and they were penalized. Thanks for the help!")],
      ack: { method: "del", path: `/lol-player-behavior/v1/reporter-feedback/${f.id}` },
    });
  }
  for (const f of list(s.feedbackTexts)) {
    out.push({ key: `feedback-${f.key}`, title: f.title, body: f.message.split(/<br\s*\/?>/i).map((x) => x.replace(/<[^>]+>/g, "").trim()).filter(Boolean), ack: { method: "post", path: `/lol-player-behavior/v2/reporter-feedback/${f.key}` } });
  }
  return out.filter((n): n is AccountNotice => !!n);
}
