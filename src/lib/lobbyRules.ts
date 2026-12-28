// What the client says about a lobby, in words: why a queue or a custom game can't start and
// because of whom, penalties, autofill, Swiftplay's rules, bot warnings, joining an open custom
// game. Codes and rules are the client's own (rcp-fe-lol-parties, patch 16.24). Pure.
import { t, tk } from "@/i18n";
import { fold } from "@/lib/searchText";
import type { Lobby, LobbyMember } from "@/lib/types";

/* Restrictions: lobby.restrictions, lobby.warnings and /lol-lobby/v2/eligibility/{self,party}. */

export interface Restriction {
  restrictionCode: string;
  restrictionArgs?: Record<string, string> | null;
  summonerIds?: number[];
}
export interface Eligibility {
  queueId: number;
  eligible: boolean;
  restrictions?: Restriction[] | null;
}

type NameOf = (summonerId: number) => string | undefined;

/** About players: {players} is who. */
const ABOUT_PLAYERS: Record<string, string> = {
  gameversionmismatch: tk("Not on the party owner's game version, the client has to be restarted: {players}"),
  gameversionmissing: tk("The game still has to be patched: {players}"),
  gameversionnotsupported: tk("The game version isn't supported: {players}"),
  seasonversionlockout: tk("The game has to be updated for the next ranked season: {players}"),
  playerbannedrestriction: tk("Currently banned: {players}"),
  playergamebasedrankrestriction: tk("Restricted from Ranked modes: {players}"),
  playertimebasedrankrestriction: tk("Restricted from Ranked modes: {players}"),
  playerrankedsuspensionrestriction: tk("Restricted from Ranked modes: {players}"),
  playertimedrestriction: tk("Can't play right now: {players}"),
  playerqueuesuspendedrestriction: tk("Suspended from this queue: {players}"),
};

/** The rest say it all themselves. */
const PLAIN: Record<string, string> = {
  playerminorrestriction: tk("Not available now: the online game rules for young players."),
  playertimeplayedrestriction: tk("Not available now: the online game rules for young players."),
  queuedisabled: tk("This mode isn't available right now."),
  queueunsupported: tk("This mode isn't available right now."),
  queueentrynotentitledrestriction: tk("This mode isn't open to your account."),
  missingtoken: tk("The client can't connect to this queue right now."),
  teamdivisionrestriction: tk("The rank difference in the party is too large."),
  playerranksoloonlyrestriction: tk("At your rank this queue can only be played alone."),
  teamskillrestriction: tk("One party member's skill is too high for this party."),
  teamhighmmrmaxsizerestriction: tk("The party is too large for its rank."),
  toomanyincompletesubteamsrestriction: tk("Form the teams first."),
  uniqueprimarypositionrestriction: tk("Everyone in the party needs a different first position."),
  canstartmatchmaking: tk("The party has to cover more positions."),
  prerequisitequeuesnotplayedrestriction: tk("Someone in the party has to play the easier level first."),
  qpinvalidnumberofplayerslotsrestriction: tk("Choose your champions and positions."),
  qpinvalidpositionselectionrestriction: tk("Everyone has to choose a valid position."),
  qppartypositioncoveragerestriction: tk("Everyone in the party needs a different first position."),
  qpnonuniqueprimaryslotrestriction: tk("Everyone in the party needs a different first position."),
  qpnonuniqueprimaryslotpositionrestriction: tk("Everyone in the party needs a different first position."),
  qpnonuniqueprimaryslotchampionrestriction: tk("Everyone in the party needs a different first champion."),
  qpplayerpositioncoveragerestriction: tk("Your two positions have to differ."),
  qpplayerscarcepositioncoveragerestriction: tk("Everyone has to choose at least one priority position."),
  qpinvalidchampionselectionrestriction: tk("Everyone has to choose champions they can play."),
  qppartychampioncoveragerestriction: tk("Everyone in the party needs a different champion."),
  qpplayerchampioncoveragerestriction: tk("Your two champions have to differ."),
  qpinsufficientplayerchampioncoveragepopularchampion: tk("With an in-demand champion, your other champion has to be a different one."),
  qpscarcepositionsnotavailablerestriction: tk("The connection to this queue was lost. Close the lobby and create it again."),
  spscarcepositionsnotavailablerestriction: tk("The connection to this queue was lost. Close the lobby and create it again."),
  doubleupteamsizerestriction: tk("The party needs an even number of players."),
};

/** A restriction as a sentence. `me`: the local player's summoner id. */
export function restrictionText(r: Restriction, nameOf: NameOf, me: number): string {
  const code = r.restrictionCode.toLowerCase();
  const a = r.restrictionArgs ?? {};
  const ids = (r.summonerIds ?? []).filter((id) => id > 0);
  const players = ids.map((id) => nameOf(id) ?? "…").join(", ");
  // The client tells one player alone what they still have to do, a party who holds it back.
  const mine = ids.length === 0 || (ids.length === 1 && ids[0] === me);
  switch (code) {
    case "playerlevelrestriction":
    case "playerminlevelrestriction": {
      const n = a.playerLevelRestriction ?? a.playerMinLevelRestriction ?? "";
      return mine ? t("You have to be level {n}.", { n }) : t("Has to be level {n}: {players}", { n, players });
    }
    case "playeravailablechampionrestriction": {
      const n = a.playerAvailableChampionRestriction ?? "";
      return mine ? t("You need at least {n} champions.", { n }) : t("Needs at least {n} champions: {players}", { n, players });
    }
    case "lolnewplayerrestriction":
      return mine
        ? t("Play {n} more normal games on Summoner's Rift against players to unlock this.", { n: a.normalLolGamesPlayedRemaining ?? "?" })
        : t("Hasn't unlocked this mode yet: {players}", { players });
    case "lolminnormalgamesforrankedrestriction":
      return mine
        ? t("Ranked opens after {n} normal games on Summoner's Rift against players ({played}/{n}).", { n: a.normalLolGamesRequired ?? "?", played: a.normalLolGamesPlayed ?? "0" })
        : t("Has to play more normal games on Summoner's Rift to unlock Ranked: {players}", { players });
    case "teammaxsizerestriction":
      return a.teamMaxSizeRestriction ? t("The party can have at most {n} players for this mode.", { n: a.teamMaxSizeRestriction }) : t("The party is too large for this mode.");
    case "teamminsizerestriction":
      return a.teamMinSizeRestriction ? t("The party needs at least {n} players.", { n: a.teamMinSizeRestriction }) : t("The party is too small for this mode.");
    case "teamsizerestriction":
      return a.teamSizeRestriction ? t("A party of {n} can't play this mode.", { n: a.teamSizeRestriction }) : t("A party of this size can't play this mode.");
  }
  if (ABOUT_PLAYERS[code]) return t(ABOUT_PLAYERS[code]!, { players: players || t("you") });
  if (PLAIN[code]) return t(PLAIN[code]!);
  // A code we don't know: said with the client's own word, so it can be looked up.
  return `${t("The client doesn't allow this right now.")} (${r.restrictionCode})`;
}

/** The client leaves out what another restriction already says. */
export function trimRestrictions(list: Restriction[] | null | undefined): Restriction[] {
  const all = list ?? [];
  const has = (code: string) => all.some((r) => r.restrictionCode.toLowerCase().startsWith(code));
  return all.filter((r) => {
    const code = r.restrictionCode.toLowerCase();
    if (code === "teamskillrestriction" && has("teamdivisionrestriction")) return false;
    return !(code === "gameversionmissing" && has("unsupportedclientplatform"));
  });
}

/** Why a mode is locked in the game select, or "" when it isn't. */
export function lockReason(e: Eligibility | undefined, nameOf: NameOf, me: number): string {
  if (!e || e.eligible) return "";
  const list = trimRestrictions(e.restrictions);
  if (!list.length) return t("This mode isn't available right now.");
  return [...new Set(list.map((r) => restrictionText(r, nameOf, me)))].join("\n");
}

/* Penalties: errors[] of the search state, one for each held-back party member. */

export interface SearchError {
  id?: number;
  errorType: string;
  penalizedSummonerId: number;
  penaltyTimeRemaining: number;
}

/** The one that holds the party back longest. */
export function longestPenalty(errors: SearchError[] | undefined, members: Pick<LobbyMember, "summonerId">[]): SearchError | null {
  const ids = new Set(members.map((m) => m.summonerId));
  return (errors ?? []).filter((e) => ids.has(e.penalizedSummonerId)).sort((a, b) => b.penaltyTimeRemaining - a.penaltyTimeRemaining)[0] ?? null;
}

/** "4:07", "1:02:09", "2d 4h". */
export function penaltyClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor(s / 3600) % 24;
  if (d > 0) return h > 0 ? t("{d}d {h}h", { d, h }) : t("{d}d", { d });
  const mm = Math.floor(s / 60) % 60;
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

export function penaltyText(e: Pick<SearchError, "errorType" | "penalizedSummonerId">, nameOf: NameOf, me: number): string {
  const mine = e.penalizedSummonerId === me;
  const player = nameOf(e.penalizedSummonerId) ?? "…";
  switch (e.errorType) {
    case "QUEUE_DODGER":
      return mine ? t("You left champion select or declined too many games, so you can't queue yet.") : t("{player} recently left champion select, so the party can't queue yet.", { player });
    case "READY_CHECK_FAILER":
      return mine ? t("You declined too many games, so you can't queue yet.") : t("{player} declined too many games, so the party can't queue yet.", { player });
    case "LEAVER_BUSTER_QUEUE_LOCKOUT":
      return mine ? t("Your account has a queue lockout for leaving games.") : t("{player} has a queue lockout for leaving games.", { player });
    case "DISRUPTIVE_GAMEPLAY_LOCKOUT":
      return mine ? t("Your account can't queue for now because of disruptive gameplay.") : t("{player} can't queue for now because of disruptive gameplay.", { player });
    case "LEAVER_BUSTER_TAINTED_WARNING":
      return mine ? t("Accept the warning about leaving games first.") : t("{player} has to accept the warning about leaving games first.", { player });
    case "RANKED_MIN_LEVEL":
      return mine ? t("Your level is too low for this mode.") : t("{player}'s level is too low for this mode.", { player });
    case "PREREQUISITE_QUEUES_NOT_PLAYED":
      return t("Someone in the party has to play the easier level first.");
    default:
      return mine ? t("You can't queue right now.") : t("{player} can't queue right now.", { player });
  }
}

/** Swiftplay's queues: positions come with the champion picks there. */
const SWIFTPLAY = new Set([480, 490]);
const unset = (p: string | undefined) => !p || p === "UNSELECTED";

/**
 * Whether a player's second position isn't shown or asked for (the client's shouldHideSecondaryPosition):
 * a full team shares out the first ones, Fill covers all, and a priority position is enough where one is asked for.
 */
export function hidesSecond(lobby: Lobby, first: string | undefined): boolean {
  const { maxTeamSize, shouldForceScarcePositionSelection: force } = lobby.gameConfig;
  return (!!maxTeamSize && lobby.members.length >= maxTeamSize) || first === "FILL" || (!!force && !!first && (lobby.scarcePositions ?? []).includes(first));
}

/**
 * Who still has to choose a position. The client's own screen holds the queue back for it
 * (allMembersHaveSelectedPositions), while the lobby itself already says it can start: with places
 * left in the team everyone needs a second position too, unless their first is Fill or, in the
 * queues that ask for one, a priority position.
 */
export function missingPositions(lobby: Lobby): { first: LobbyMember[]; second: LobbyMember[] } {
  const { showPositionSelector, showQuickPlaySlotSelection } = lobby.gameConfig;
  if (!showPositionSelector || showQuickPlaySlotSelection || SWIFTPLAY.has(lobby.gameConfig.queueId) || lobby.gameConfig.isCustom) return { first: [], second: [] };
  const humans = lobby.members.filter((m) => !m.isBot);
  const needsSecond = (m: LobbyMember) => !unset(m.firstPositionPreference) && unset(m.secondPositionPreference) && !hidesSecond(lobby, m.firstPositionPreference);
  return { first: humans.filter((m) => unset(m.firstPositionPreference)), second: humans.filter(needsSecond) };
}

/** Whether Find Match can be pressed: the client's word on the lobby, and the positions. */
export function canStartQueue(lobby: Lobby): boolean {
  const { first, second } = missingPositions(lobby);
  return lobby.canStartActivity && lobby.localMember.allowedStartActivity && !first.length && !second.length;
}

/** Why Find Match can't be pressed, the most useful first. Empty when it can. */
export function whyNotStart(lobby: Lobby, nameOf: NameOf): string[] {
  const me = lobby.localMember;
  if (canStartQueue(lobby)) return [];
  const list = (who: LobbyMember[]) => who.map((m) => nameOf(m.summonerId) ?? "…").join(", ");
  const mine = (m: LobbyMember) => m.summonerId === me.summonerId;
  // The client answers a missing position with Swiftplay's code everywhere, whose words ask for champions too.
  const noPicks = !lobby.gameConfig.showQuickPlaySlotSelection && !SWIFTPLAY.has(lobby.gameConfig.queueId);
  const out = trimRestrictions(lobby.restrictions).map((r) =>
    noPicks && r.restrictionCode.toLowerCase() === "qpinvalidnumberofplayerslotsrestriction" ? t("Choose your positions.") : restrictionText(r, nameOf, me.summonerId),
  );
  const waiting = lobby.members.filter((m) => !m.isBot && !m.ready);
  if (!lobby.canStartActivity && waiting.length) out.push(t("These players are not ready: {names}", { names: list(waiting) }));
  const { first, second } = missingPositions(lobby);
  if (first.some(mine)) out.push(t("Choose your positions."));
  if (second.some(mine)) out.push(t("Choose your second position too."));
  const noFirst = first.filter((m) => !mine(m));
  const noSecond = second.filter((m) => !mine(m));
  if (noFirst.length) out.push(t("Hasn't chosen a position: {players}", { players: list(noFirst) }));
  if (noSecond.length) out.push(t("Hasn't chosen a second position: {players}", { players: list(noSecond) }));
  if (!me.allowedStartActivity) out.push(t("Only the party owner can start the queue."));
  return out.length ? [...new Set(out)] : [t("Waiting for the lobby to be ready.")];
}

/**
 * Why the client refused to start the queue. Its answer is one code for everything
 * (GATEKEEPER_RESTRICTED); the reason is in what it says about the lobby and the search. Null when
 * that names none.
 */
export function whyRefused(lobby: Lobby, errors: SearchError[] | undefined, nameOf: NameOf): string | null {
  const penalty = longestPenalty(errors, lobby.members);
  if (penalty) {
    const left = penalty.penaltyTimeRemaining > 0 ? ` ${t("Time left: {time}", { time: penaltyClock(penalty.penaltyTimeRemaining) })}` : "";
    return penaltyText(penalty, nameOf, lobby.localMember.summonerId) + left;
  }
  if (canStartQueue(lobby)) return null;
  return whyNotStart(lobby, nameOf).join("\n");
}

/* Warnings: the queue can start, but… */

export interface PartyWarning {
  key: "skill" | "unranked" | "voice" | "demand";
  title: string;
  text: string;
}

export function partyWarnings(lobby: Lobby, nameOf: NameOf): PartyWarning[] {
  const out: PartyWarning[] = [];
  for (const w of lobby.warnings ?? []) {
    const code = w.restrictionCode;
    if (code === "MmrStandardDeviationTooLarge")
      out.push({ key: "skill", title: t("Large skill gap"), text: t("The skill levels in your party are far apart. The match may be hard for you.") });
    else if (code === "FullPartyUnranked") out.push({ key: "unranked", title: t("No LP this match"), text: t("Full parties don't gain ranked progress.") });
    else if (code === "PlayerDisruptiveVoiceTeamMuteWarning")
      out.push({ key: "voice", title: t("Voice chat limited"), text: t("Can't speak in team voice chat: {players}", { players: (w.summonerIds ?? []).map((id) => nameOf(id) ?? "…").join(", ") }) });
  }
  const popular = new Set(lobby.popularChampions ?? []);
  if (popular.size && lobby.members.some((m) => m.playerSlots?.some((s) => popular.has(s.championId))))
    out.push({ key: "demand", title: t("In-demand champion"), text: t("An in-demand champion can make the queue longer.") });
  return out;
}

/* Autofill, for queues with a position picker. */

/** /lol-summoner/v1/current-summoner/autofill, an entry for each queue. */
export interface AutofillData {
  queueId: number;
  autoFillEligible?: boolean;
  autoFillProtectedForPromos?: boolean;
  autoFillProtectedForRemedy?: boolean;
  autoFillProtectedForSoloing?: boolean;
  autoFillProtectedForStreaking?: boolean;
  overridePositionSelectionsWithFill?: boolean;
}

export interface AutofillNote {
  state: "disabled" | "protected" | "carryover" | "active" | "possible";
  title: string;
  text: string;
}

export function autofillNote(lobby: Lobby, data: AutofillData | undefined, ranked: boolean): AutofillNote | null {
  const me = lobby.localMember;
  const d = { ...me, ...data };
  if (lobby.gameConfig.shouldForceScarcePositionSelection)
    return { state: "disabled", title: t("Autofill off"), text: t("Autofill is off in Draft Pick for now, but you have to choose a priority position to queue.") };
  const chosen = [me.firstPositionPreference, me.secondPositionPreference];
  const scarce = lobby.scarcePositions ?? [];
  const byPosition = chosen.includes("FILL") || chosen.some((p) => scarce.includes(p));
  const why = d.autoFillProtectedForRemedy
    ? t("You will get one of your positions in this game, to make up for disruptive behavior.")
    : d.autoFillProtectedForPromos
      ? t("You will get one of your positions during your promotion series.")
      : d.autoFillProtectedForStreaking
        ? t("You were autofilled recently, so you will get one of your positions in this game.")
        : d.autoFillProtectedForSoloing
          ? t("Queueing alone for Flex, you will get one of your positions.")
          : byPosition
            ? t("You are queueing for a priority position, which protects you from autofill.")
            : "";
  if (why) return { state: "protected", title: ranked ? t("Role guaranteed") : t("Autofill protected"), text: why };
  const about = t("Few players choose some positions, which makes everyone wait longer. To balance that, you may be given a position you didn't choose.");
  if (d.overridePositionSelectionsWithFill)
    return ranked ? { state: "carryover", title: t("Autofill carried over"), text: about } : { state: "active", title: t("Autofill active"), text: about };
  if (d.autoFillEligible) return ranked ? { state: "possible", title: t("Autofill possible"), text: about } : { state: "active", title: t("Autofill active"), text: about };
  return null;
}

/* Swiftplay's rules for the two picks, by party size. */

export function swiftplayRules(size: number): { heading: string; rules: string[] } {
  if (size >= 5) return { heading: t("Rules for a party of 5"), rules: [t("Everyone has to choose a different champion.")] };
  if (size > 1)
    return {
      heading: t("Rules for a party of 2 to 4"),
      rules: [t("Everyone has to choose at least one priority position."), t("At least one of your champions has to differ from your teammates'.")],
    };
  return {
    heading: t("Rules when playing alone"),
    rules: [t("Choose 2 different positions, one of them a priority position."), t("Both picks can be the same champion, unless it is in demand.")],
  };
}

/* Custom games. */

/** Why champion select didn't start, from the client's answer to start-champ-select. */
export function customStartError(body: unknown, players: number): string | null {
  const b = (body && typeof body === "object" ? body : {}) as { failedPlayers?: { reason?: string; summonerName?: string }[]; httpStatus?: number; message?: string };
  const by = (reason: string) => (b.failedPlayers ?? []).filter((p) => p.reason === reason).map((p) => p.summonerName || "…");
  const few = by("RANKED_NUM_CHAMPS");
  if (few.length) return t("Doesn't own enough champions for a draft: {players}", { players: few.join(", ") });
  const barred = [...new Set(["MINOR_RESTRICTED", "PARENTAL_CONTROL_RESTRICTION", "TIME_PLAYED_RESTRICTION"].flatMap(by))];
  if (barred.length) return t("Can't play right now: {players}", { players: barred.join(", ") });
  if (b.httpStatus === 436) {
    const need = /([0-9]+) required/.exec(b.message ?? "")?.[1];
    return need ? t("Not enough players: {n} in the game, {need} needed.", { n: players, need }) : t("Not enough players to start the game.");
  }
  if (b.httpStatus === 435) return t("This game mode isn't supported right now.");
  return null;
}

/** What the client warns about on a team with bots; both only advise. */
export function botWarnings(members: LobbyMember[], recommended: Record<string, { recommendedPositions?: string[] }> | undefined) {
  const seen = new Map<number, number>();
  for (const m of members) if (m.isBot && m.botChampionId) seen.set(m.botChampionId, (seen.get(m.botChampionId) ?? 0) + 1);
  const offRole = new Set<string>();
  for (const m of members) {
    const good = m.isBot && m.botChampionId ? recommended?.[String(m.botChampionId)]?.recommendedPositions : undefined;
    if (good?.length && m.botPosition && m.botUuid && !good.includes(m.botPosition)) offRole.add(m.botUuid);
  }
  return { duplicates: [...seen.values()].some((n) => n > 1), offRole };
}

/** /lol-lobby/v1/custom-games */
export interface OpenGame {
  partyId: string;
  id: number;
  lobbyName: string;
  ownerDisplayName: string;
  mapId: number;
  hasPassword: boolean;
  filledPlayerSlots: number;
  maxPlayerSlots: number;
  filledSpectatorSlots: number;
  maxSpectatorSlots: number;
  spectatorPolicy?: string;
}
export type OpenGameSort = { by: "lobbyName" | "ownerDisplayName" | "map" | "players"; down: boolean };

export const openGameKey = (g: OpenGame) => g.partyId || String(g.id);
/** Whether spectators are let in, with a place free. */
export const canWatch = (g: OpenGame) => g.maxSpectatorSlots > g.filledSpectatorSlots && !/^(none|not_?allowed|dropinonly)$/i.test(g.spectatorPolicy ?? "");
export const isFull = (g: OpenGame) => g.filledPlayerSlots >= g.maxPlayerSlots;

export function openGames(list: OpenGame[], query: string, only: { watchable: boolean; locked: boolean }, sort: OpenGameSort, mapName: (id: number) => string, locale: string): OpenGame[] {
  const q = fold(query.trim());
  const way = sort.down ? -1 : 1;
  const compare = (a: OpenGame, b: OpenGame) =>
    sort.by === "players"
      ? a.filledPlayerSlots - b.filledPlayerSlots
      : sort.by === "map"
        ? mapName(a.mapId).localeCompare(mapName(b.mapId), locale)
        : a[sort.by].localeCompare(b[sort.by], locale);
  return list
    .filter((g) => (!only.watchable || canWatch(g)) && (!only.locked || g.hasPassword))
    .filter((g) => !q || [g.lobbyName, g.ownerDisplayName, mapName(g.mapId)].some((x) => fold(x).includes(q)))
    .sort((a, b) => compare(a, b) * way || a.lobbyName.localeCompare(b.lobbyName, locale));
}

const JOIN_ERRORS: Record<string, string> = {
  "401": tk("The owner doesn't let you into this game."),
  invalid_role_transition: tk("The owner doesn't let you into this game."),
  "403": tk("The password is wrong."),
  invalid_permissions: tk("The password is wrong."),
  "404": tk("This game is no longer open."),
  party_not_found: tk("This game is no longer open."),
  party_invite_limit: tk("This party can't take any more players for now."),
  "432": tk("The game is full."),
  party_size_limit: tk("The game is full."),
  "438": tk("Your game version isn't the party owner's. Restart the client to update."),
  invalid_game_version: tk("Your game version isn't the party owner's. Restart the client to update."),
  "500": tk("This game can't be watched."),
};

export function joinError(status: number | undefined, body: unknown, byParty: boolean): string {
  const message = (body as { message?: unknown } | null | undefined)?.message;
  const known = byParty ? JOIN_ERRORS[typeof message === "string" ? message.toLowerCase() : ""] : JOIN_ERRORS[String(status)];
  return known ? t(known) : t("The game couldn't be joined.");
}

/** A tournament code out of what was pasted, or null. */
export const tournamentCode = (text: string): string | null => /[A-Z]{2,4}[0-9a-f]{5}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.exec(text.trim())?.[0] ?? null;

/* Suggested players. */

/** /lol-suggested-players/v1/suggested-players */
export interface SuggestedPlayer {
  summonerId: number;
  summonerName?: string;
  reason: string;
  commonFriendName?: string;
}

/** The client's order: up to two you honored, then friends, then the rest. */
export function suggestedOrder(list: SuggestedPlayer[]): SuggestedPlayer[] {
  const honored = list.filter((p) => p.reason === "HonorInteractions").slice(0, 2);
  const friends = list.filter((p) => p.reason === "OnlineFriend");
  const taken = new Set([...honored, ...friends]);
  return [...honored, ...friends, ...list.filter((p) => !taken.has(p))];
}

export function suggestedReason(p: SuggestedPlayer): string {
  if (p.reason === "HonorInteractions") return t("Recently honored");
  if (p.reason === "OnlineFriend") return t("Friend");
  if (p.reason === "FriendOfFriend") return p.commonFriendName ? t("Friend of {name}", { name: p.commonFriendName }) : t("Friend of a friend");
  return t("Recently played");
}
