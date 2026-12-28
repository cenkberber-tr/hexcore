// Champion-select automation decisions, kept free of LCU calls so they can be
// tested. useAutomationEngine reads the session, asks these what to do, then
// talks to the client.
import { baseChampionId, isRealChampionId } from "./champions";
import type { ChampSelectAction, ChampSelectPlayer, ChampSelectSession } from "./types";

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

/** Whether the client lets you pick a champion: it names them, or sends only [-1] where any will do. */
function pickables(pickable: number[]): (id: number) => boolean {
  const ok = new Set(pickable.filter(isRealChampionId));
  return (id) => ok.has(id) || (ok.size === 0 && pickable.length > 0);
}

/** First champion of the pick list you can pick: pickable, not taken, not wanted by a teammate. */
export function choosePick(session: ChampSelectSession, pickList: number[], pickable: number[]): number | undefined {
  const taken = takenChampions(allActions(session));
  const allies = allyChampions(session);
  const ok = pickables(pickable);
  return pickList.map(baseChampionId).find((id) => !taken.has(id) && !allies.has(id) && ok(id));
}

/** The champion to show as your intent in planning (nothing is taken yet then). */
export function chooseIntent(session: ChampSelectSession, pickList: number[], pickable: number[]): number | undefined {
  const allies = allyChampions(session);
  const ok = pickables(pickable);
  return pickList.map(baseChampionId).find((id) => !allies.has(id) && ok(id));
}

/** Bravery, the client's champion picked for you: it stands in every id's place until the game says who it is. */
export const BRAVERY_ID = -3;
/** "None" in the client's ban grid: your ban is given up. */
export const NO_BAN_ID = -1;
/** Whether this is a choice at all: a champion, or Bravery. */
export const isChoice = (id: number | undefined): id is number => !!id && (id > 0 || id === BRAVERY_ID);

/** Your open pick action (not done yet), if any. */
export const myOpenPick = (session: ChampSelectSession): ChampSelectAction | undefined =>
  allActions(session).find((a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && !a.completed);

/** Your locked-in pick, if any. */
export const myLockedPick = (session: ChampSelectSession): ChampSelectAction | undefined =>
  allActions(session).find((a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && a.completed && isChoice(a.championId));

/**
 * The champion you will play as things stand, and whether it is yours already (locked in, or given
 * by the mode). A trade or a bench swap changes the player, not the pick action, so once locked the
 * player's own champion counts.
 */
export function myChampion(session: ChampSelectSession): { id: number; locked: boolean } {
  const me = session.myTeam.find((p) => p.cellId === session.localPlayerCellId);
  const locked = myLockedPick(session);
  if (locked) return { id: me?.championId || locked.championId, locked: true };
  const open = myOpenPick(session);
  if (open) return { id: open.championId || me?.championId || me?.championPickIntent || 0, locked: false };
  if (me?.championId) return { id: me.championId, locked: true };
  return { id: me?.championPickIntent || 0, locked: false };
}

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

/** False for modes without rune pages (ARAM: Mayhem, Arena, Swarm): nothing shows runes there, whatever the client or OP.GG still tells. */
export function modeHasRunes(queueId?: number, gameMode?: string, mapId?: number): boolean {
  const mode = (gameMode ?? "").toUpperCase();
  if (queueId === 2400 || queueId === 3270 || mode === "KIWI") return false;
  if (queueId === 1700 || mode === "CHERRY" || mapId === 30 || mode === "STRAWBERRY") return false;
  return true;
}

/**
 * What stands in the way of banning a champion someone on your team wants to play, as in the client:
 * "self" when it is your own intent, "ally" (and which teammate) for a teammate's. `blocked` where
 * the server refuses such a ban altogether.
 */
export function banConflict(session: ChampSelectSession, championId: number): { who: "self" | "ally"; player: ChampSelectPlayer; blocked: boolean } | null {
  if (championId <= 0) return null;
  const wants = session.myTeam.filter((p) => p.championPickIntent === championId || p.championId === championId);
  const ally = wants.find((p) => p.cellId !== session.localPlayerCellId);
  if (ally) return { who: "ally", player: ally, blocked: !!session.disallowBanningTeammateHoveredChampions };
  return wants[0] ? { who: "self", player: wants[0], blocked: false } : null;
}
