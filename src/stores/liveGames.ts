// The live games looked at: yours, filled in while it runs, and other players', asked from their profile.
// Everything is asked once per game: nothing polls while you play.
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { fetchAllLaneMeta, guessLanes } from "@/lib/draftMeta";
import { canonicalPlatform, platformToOpggRegion, resolveOpggPuuid } from "@/lib/externalProfile";
import { fromOpgg, fromSession, mergeLive, mergeRanks, rankFor, ranksFromClient, sameGame, toldOf, withGames, withLanes, type LiveGame, type LivePlayer, type OpggLiveGame } from "@/lib/liveGame";
import { isTauri, lcu } from "@/lib/lcu";
import { logInfo } from "@/lib/log";
import type { CurrentSummoner, GameflowSession, RankedStats, RegionLocale } from "@/lib/types";
import { useConnection } from "@/stores/connection";

interface LiveGames {
  /** Your running game, by its id. */
  mine: LiveGame | null;
  /** What is known so far may still grow. */
  filling: boolean;
}
export const useLiveGames = create<LiveGames>(() => ({ mine: null, filling: false }));

const wait = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));

async function askOpgg(gameName: string, tagLine: string, platformId: string, puuid?: string): Promise<LiveGame | null> {
  const id = await resolveOpggPuuid(gameName, tagLine, platformId, puuid);
  if (!id) return null;
  return fromOpgg(await invoke<OpggLiveGame | null>("opgg_live_game", { region: platformToOpggRegion(platformId), puuid: id }));
}

/** The server the client is signed in to; null while it is closed. */
export async function clientPlatform(): Promise<string | null> {
  if (useConnection.getState().status.state !== "connected") return null;
  const auth = await lcu.get<{ currentPlatformId?: string }>("/lol-rso-auth/v1/authorization").catch(() => null);
  const id = auth?.currentPlatformId ?? (await lcu.get<RegionLocale>("/riotclient/region-locale").catch(() => null))?.region;
  return id ? canonicalPlatform(id) : null;
}

/** The client is busy while a game loads and leaves requests unanswered: asked again after these. */
const CLIENT_AGAIN = [3_000, 10_000];
async function patiently<T>(path: string, on: () => boolean): Promise<T | null> {
  for (const ms of [...CLIENT_AGAIN, 0]) {
    const answer = await lcu.get<T>(path).catch(() => null);
    if (answer || !ms) return answer;
    await wait(ms);
    if (!on()) return null;
  }
  return null;
}

/** What the client knows of a player of its own server; their games come apart (lib/liveHistory). Each part comes on its own: one missing doesn't take the rest. */
async function askClient(puuid: string, queueId: number, on: () => boolean): Promise<Partial<LivePlayer>> {
  const id = encodeURIComponent(puuid);
  const [who, ranked] = await Promise.all([
    patiently<CurrentSummoner>(`/lol-summoner/v2/summoners/puuid/${id}`, on),
    patiently<RankedStats>(`/lol-ranked/v1/ranked-stats/${id}`, on),
  ]);
  const ranks = ranked?.queues && ranksFromClient(ranked.queues);
  return {
    puuid,
    ...(who?.gameName ? { gameName: who.gameName, tagLine: who.tagLine, icon: who.profileIconId, level: who.summonerLevel } : {}),
    ...(ranks ? { rank: rankFor(queueId, ranks), ranks } : {}),
  };
}

/** Players asked for at once: Arena has eighteen. */
const PLAYERS_AT_ONCE = 5;

/** Fills every player in from the client, telling after each. `find`: the client's id of one it isn't known for. `on`: still wanted. */
async function fillFromClient(game: LiveGame, find: (p: LivePlayer) => Promise<string | null>, tell: (key: string, more: Partial<LivePlayer>) => void, on: () => boolean = () => true) {
  // You first: your own card is the one looked for.
  const left = game.players.filter((p) => !p.bot).sort((a, b) => Number(!!b.me) - Number(!!a.me));
  const work = async () => {
    for (let p = left.shift(); p && on(); p = left.shift()) {
      const puuid = p.puuid ?? (await find(p));
      if (puuid) tell(p.key, await askClient(puuid, game.queueId, on));
    }
  };
  await Promise.all(Array.from({ length: PLAYERS_AT_ONCE }, work));
}

const update = (game: LiveGame, key: string, more: Partial<LivePlayer>): LiveGame => ({ ...game, players: game.players.map((p) => (p.key === key ? { ...p, ...more, ...(more.rank ? { rank: withGames(more.rank, p.rank) } : {}), ...(more.ranks ? { ranks: mergeRanks(more.ranks, p.ranks) } : {}) } : p)) });

async function laned(game: LiveGame): Promise<LiveGame> {
  if (!game.rift || game.players.every((p) => p.lane)) return game;
  const meta = await fetchAllLaneMeta().catch(() => null);
  if (!meta) return game;
  const team = (id: 100 | 200) => withLanes(game.players.filter((p) => p.teamId === id), (ids, taken) => guessLanes(ids, meta, taken));
  return { ...game, players: [...team(100), ...team(200)] };
}

/* ---- Your own ---- */

/** OP.GG hears of a game a little after it began: asked again after these. */
const ASK_AGAIN = [45_000, 120_000, 240_000];
let running = "";
/** How much the client had told of it (`toldOf`). */
let told = 0;
/** The last game's session, which stands until the client answers for the next one. */
let ended: GameflowSession | undefined;

/** One line on what came, without names or ids: how a mode's game really looks is only seen in one. */
function logGame(what: string, game: LiveGame) {
  const half = (id: 100 | 200) => {
    const of = game.players.filter((p) => p.teamId === id);
    const count = (has: (p: LivePlayer) => unknown) => of.filter(has).length;
    return `${of.length} players (${count((p) => p.championId > 0)} champions, ${count((p) => p.spells.length)} spells, ${count((p) => p.puuid)} ids, ${count((p) => p.gameName)} names, ${count((p) => p.ranks)} ranks, parties ${of.map((p) => p.party ?? "-").join("")})`;
  };
  logInfo(`live game: ${what}, queue ${game.queueId} ${game.gameMode}, ${half(100)} + ${half(200)}`);
}

/** Starts on the client's game, once for each; the store then shows it as it fills. */
export async function followMine(session: GameflowSession | undefined): Promise<void> {
  if (session === ended) return;
  const first = fromSession(session);
  if (!first || !isTauri()) return;
  // Begun anew when the client tells more of the same game: champions or players that weren't there yet.
  const size = toldOf(first);
  if (running === first.id && size <= told) return;
  running = first.id;
  told = size;
  const still = () => running === first.id && told === size;
  const set = (change: (game: LiveGame) => LiveGame) => still() && useLiveGames.setState((s) => (s.mine ? { mine: change(s.mine) } : s));
  const me = await lcu.get<CurrentSummoner>("/lol-summoner/v1/current-summoner").catch(() => null);
  if (!still()) return;
  const base = fromSession(session, me?.puuid)!;
  useLiveGames.setState({ mine: base, filling: true });
  logGame("client", base);
  void laned(base).then((x) => set((g) => ({ ...g, players: g.players.map((p) => (p.lane ? p : { ...p, lane: x.players.find((y) => y.key === p.key)?.lane ?? null })) })));

  const platform = await clientPlatform();
  const ask = async () => {
    const found = me?.gameName && platform ? await askOpgg(me.gameName, me.tagLine, platform).catch(() => null) : null;
    if (!found || !still()) return null;
    const same = sameGame(base, found);
    logGame(same ? "OP.GG" : "OP.GG, another game", found);
    return same ? found : null;
  };
  // OP.GG's list first: who hides their name isn't in it, and then isn't asked for either.
  let extra = await ask();
  if (!still()) return;
  if (extra) set((g) => mergeLive(g, extra!));
  const mine = useLiveGames.getState().mine;
  if (mine) await fillFromClient(mine, async () => null, (key, more) => set((g) => update(g, key, more)), still);
  if (still()) {
    useLiveGames.setState({ filling: false });
    logGame("filled", useLiveGames.getState().mine ?? base);
  }
  for (const ms of extra ? [] : ASK_AGAIN) {
    await wait(ms);
    if (!still()) return;
    extra = await ask();
    if (!extra) continue;
    set((g) => mergeLive(g, extra!));
    return;
  }
}

/** No game runs (any more). `session`: what the client's session still says of the last one. */
export function forgetMine(session?: GameflowSession) {
  ended = session;
  running = "";
  told = 0;
  useLiveGames.setState({ mine: null, filling: false });
}

/* ---- Another player's ---- */

export interface LiveTarget {
  gameName: string;
  tagLine: string;
  platformId: string;
  puuid?: string;
}

const KEEP_MS = 60_000;
const asked = new Map<string, { at: number; game: Promise<LiveGame | null> }>();

/** The game a player is in now, or null; the same answer for a minute unless `fresh`. */
export function liveGameOf(p: LiveTarget, fresh = false): Promise<LiveGame | null> {
  const key = `${p.platformId}:${p.gameName}#${p.tagLine}`.toLowerCase();
  const hit = asked.get(key);
  if (!fresh && hit && Date.now() - hit.at < KEEP_MS) return hit.game;
  const game = askOpgg(p.gameName, p.tagLine, p.platformId, p.puuid);
  asked.set(key, { at: Date.now(), game });
  game.catch(() => asked.delete(key));
  return game;
}

/** Fills another player's game in: lanes, and the last games of everyone when it is on the client's server. */
export async function fillOther(game: LiveGame, platformId: string, tell: (change: (game: LiveGame) => LiveGame) => void): Promise<void> {
  const lanes = laned(game).then((x) => tell((g) => ({ ...g, players: g.players.map((p) => ({ ...p, lane: x.players.find((y) => y.key === p.key)?.lane ?? p.lane })) })));
  if ((await clientPlatform()) === canonicalPlatform(platformId)) {
    const find = (p: LivePlayer) =>
      p.gameName
        ? lcu
            .get<{ puuid?: string }>(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(p.gameName)}&tagLine=${encodeURIComponent(p.tagLine)}`)
            .then((r) => r.puuid ?? null)
            .catch(() => null)
        : Promise.resolve(null);
    await fillFromClient(game, find, (key, more) => tell((g) => update(g, key, more)));
  }
  await lanes;
}
