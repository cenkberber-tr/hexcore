// Champion-select automation decisions, kept free of LCU calls so they can be
// tested. useAutomationEngine reads the session, asks these what to do, then
// talks to the client.
import { baseChampionId, isRealChampionId } from "./champions";
import type { ChampSelectAction, ChampSelectSession } from "./types";

/** Every action of the session in one list (the client groups them by turn). */
export const allActions = (session: ChampSelectSession): ChampSelectAction[] => (session.actions ?? []).flat();

/** Champions that are gone: banned or picked by anyone. */
export function takenChampions(actions: ChampSelectAction[]): Set<number> {
  return new Set(actions.filter((a) => a.completed && a.championId > 0).map((a) => a.championId));
}

/** Champions your teammates picked or want (their pick intent). */
export function allyChampions(session: ChampSelectSession): Set<number> {
  return new Set(
    session.myTeam
      .filter((p) => p.cellId !== session.localPlayerCellId)
      .flatMap((p) => [p.championId, p.championPickIntent ?? 0])
      .filter((x) => x > 0),
  );
}

/** Your own pick intent (shown in planning, or a hover), 0 when none. */
export const myIntent = (session: ChampSelectSession): number =>
  session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.championPickIntent ?? 0;

/**
 * First champion of the ban list that can be banned: not taken, not wanted by a
 * teammate, not your own pick. `bannable` is the client's list; it can come
 * back as [-1] (seen in a custom Tournament Draft on 16.23) while every
 * champion can be banned, so without a real id in it, it doesn't limit.
 */
export function chooseBan(session: ChampSelectSession, banList: number[], bannable: number[]): number | undefined {
  const actions = allActions(session);
  const taken = takenChampions(actions);
  const allies = allyChampions(session);
  const mine = myIntent(session);
  const allowed = new Set(bannable.filter(isRealChampionId));
  return banList.map(baseChampionId).find((id) => !taken.has(id) && !allies.has(id) && id !== mine && (allowed.size === 0 || allowed.has(id)));
}

/** First champion of the pick list you can pick: pickable, not taken, not wanted by a teammate. */
export function choosePick(session: ChampSelectSession, pickList: number[], pickable: number[]): number | undefined {
  const taken = takenChampions(allActions(session));
  const allies = allyChampions(session);
  const ok = new Set(pickable);
  return pickList.map(baseChampionId).find((id) => !taken.has(id) && !allies.has(id) && ok.has(id));
}

/** The champion to show as your intent in planning (nothing is taken yet then). */
export function chooseIntent(session: ChampSelectSession, pickList: number[], pickable: number[]): number | undefined {
  const allies = allyChampions(session);
  const ok = new Set(pickable);
  return pickList.map(baseChampionId).find((id) => !allies.has(id) && ok.has(id));
}

/** Your open pick action (not done yet), if any. */
export const myOpenPick = (session: ChampSelectSession): ChampSelectAction | undefined =>
  allActions(session).find((a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && !a.completed);

/** Your locked-in pick, if any. */
export const myLockedPick = (session: ChampSelectSession): ChampSelectAction | undefined =>
  allActions(session).find((a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && a.completed && a.championId > 0);

/**
 * Auto-dodge: the first champion of your pick list was banned (by anyone) and
 * nothing was locked in for you yet.
 */
export function shouldDodge(session: ChampSelectSession, pickList: number[]): boolean {
  const first = pickList[0] ? baseChampionId(pickList[0]) : 0;
  if (!first) return false;
  const actions = allActions(session);
  const banned = actions.some((a) => a.type === "ban" && a.completed && a.championId === first);
  const myPickDone = actions.some((a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && a.completed);
  return banned && !myPickDone;
}

/**
 * Your actions the engine should act on now: in progress, not completed, and
 * not already handled with the same settings. Bans and picks only count in
 * BAN_PICK: in planning the first ban already shows isInProgress, and the
 * client answers 204 to a lock but ignores it (16.23).
 */
export function actionsToHandle(session: ChampSelectSession, isHandled: (a: ChampSelectAction) => boolean): ChampSelectAction[] {
  if (session.timer?.phase && session.timer.phase !== "BAN_PICK") return [];
  return allActions(session).filter((a) => a.actorCellId === session.localPlayerCellId && a.isInProgress && !a.completed && !isHandled(a));
}

/** True when this champion select actually includes bans (hides empty ban rows in ARAM / subset modes). */
export function sessionHasBans(session: ChampSelectSession): boolean {
  const b = session.bans;
  if ((b?.myTeamBans?.length ?? 0) > 0 || (b?.theirTeamBans?.length ?? 0) > 0 || (b?.numBans ?? 0) > 0) return true;
  return allActions(session).some((a) => a.type === "ban");
}

/** False for augment-only modes that don't use rune pages (ARAM: Mayhem and Arena). */
export function modeHasRunes(queueId?: number, gameMode?: string, mapId?: number): boolean {
  const mode = (gameMode ?? "").toUpperCase();
  if (queueId === 2400 || queueId === 3270 || mode === "KIWI") return false;
  if (queueId === 1700 || mode === "CHERRY" || mapId === 30) return false;
  return true;
}
