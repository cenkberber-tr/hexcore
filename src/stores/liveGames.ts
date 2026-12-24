// The live games looked at: yours, filled in while it runs, and other players', asked from their profile.
// Everything is asked once per game: nothing polls while you play.
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { fetchAllLaneMeta, guessLanes } from "@/lib/draftMeta";
import { canonicalPlatform, platformToOpggRegion, resolveOpggPuuid } from "@/lib/externalProfile";
import { fromOpgg, fromSession, mergeLive, rankFromClient, recentOf, withLanes, type LiveGame, type LivePlayer, type OpggLiveGame } from "@/lib/liveGame";
import { isTauri, lcu } from "@/lib/lcu";
import type { CurrentSummoner, GameflowSession, MatchHistory, RankedStats, RegionLocale } from "@/lib/types";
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

/** What the client knows of a player of its own server. Each part comes on its own: one missing doesn't take the rest. */
async function askClient(p: LivePlayer, puuid: string, queueId: number): Promise<Partial<LivePlayer>> {
  const id = encodeURIComponent(puuid);
  const [who, ranked, history] = await Promise.all([
    lcu.get<CurrentSummoner>(`/lol-summoner/v2/summoners/puuid/${id}`).catch(() => null),
    lcu.get<RankedStats>(`/lol-ranked/v1/ranked-stats/${id}`).catch(() => null),
    lcu.get<MatchHistory>(`/lol-match-history/v1/products/lol/${id}/matches?begIndex=0&endIndex=19`).catch(() => null),
  ]);
  return {
    puuid,
    ...(who?.gameName ? { gameName: who.gameName, tagLine: who.tagLine, icon: who.profileIconId, level: who.summonerLevel } : {}),
    ...(ranked?.queues ? { rank: rankFromClient(queueId, ranked.queues) } : {}),
    ...(history?.games?.games ? { recent: recentOf(history.games.games, p.championId) } : {}),
  };
}

/** Fills every player in from the client, telling after each. `find`: the client's id of one it isn't known for. */
async function fillFromClient(game: LiveGame, find: (p: LivePlayer) => Promise<string | null>, tell: (key: string, more: Partial<LivePlayer>) => void) {
  await Promise.all(
    game.players.map(async (p) => {
      if (p.bot) return;
      const puuid = p.puuid ?? (await find(p));
      if (puuid) tell(p.key, await askClient(p, puuid, game.queueId));
    }),
  );
}

const update = (game: LiveGame, key: string, more: Partial<LivePlayer>): LiveGame => ({ ...game, players: game.players.map((p) => (p.key === key ? { ...p, ...more } : p)) });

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

/** Starts on the client's game, once for each; the store then shows it as it fills. */
export async function followMine(session: GameflowSession | undefined): Promise<void> {
  const first = fromSession(session);
  if (!first || !isTauri()) return;
  const id = `${first.id}:${first.players.length}`;
  if (running === id) return;
  running = id;
  const still = () => running === id;
  const set = (change: (game: LiveGame) => LiveGame) => still() && useLiveGames.setState((s) => (s.mine ? { mine: change(s.mine) } : s));
  const me = await lcu.get<CurrentSummoner>("/lol-summoner/v1/current-summoner").catch(() => null);
  if (!still()) return;
  const base = fromSession(session, me?.puuid)!;
  useLiveGames.setState({ mine: base, filling: true });
  void laned(base).then((x) => set((g) => ({ ...g, players: g.players.map((p) => (p.lane ? p : { ...p, lane: x.players.find((y) => y.key === p.key)?.lane ?? null })) })));

  const platform = await clientPlatform();
  const ask = () => (me?.gameName && platform ? askOpgg(me.gameName, me.tagLine, platform).catch(() => null) : Promise.resolve(null));
  // OP.GG's list first: who hides their name isn't in it, and then isn't asked for either.
  let extra = await ask();
  if (!still()) return;
  if (extra) set((g) => mergeLive(g, extra!));
  const mine = useLiveGames.getState().mine;
  if (mine) await fillFromClient(mine, async () => null, (key, more) => set((g) => update(g, key, more)));
  if (still()) useLiveGames.setState({ filling: false });
  for (const ms of extra ? [] : ASK_AGAIN) {
    await wait(ms);
    if (!still()) return;
    extra = await ask();
    if (!extra) continue;
    set((g) => mergeLive(g, extra!));
    return;
  }
}

export function forgetMine() {
  running = "";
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
