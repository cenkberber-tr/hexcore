// Starts the lobby's queue. Refused, the client answers with one code whatever the reason, so the
// lobby is asked again and the reason is said instead: a penalty and how long it lasts, a position
// nobody chose, a restriction.
import { lcu } from "@/lib/lcu";
import { longestPenalty, whyRefused, type SearchError } from "@/lib/lobbyRules";
import type { Lobby } from "@/lib/types";

const LOBBY = "/lol-lobby/v2/lobby";

export interface QueueIo {
  get: <T>(path: string) => Promise<T>;
  post: (path: string, body?: unknown) => Promise<unknown>;
}

/** The party's names by summoner id, for the sentences of lib/lobbyRules. */
export async function partyNames(lobby: Lobby, io: Pick<QueueIo, "get">): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  await Promise.all(
    lobby.members
      .filter((m) => !m.isBot)
      .map((m) =>
        io
          .get<{ gameName?: string }>(`/lol-summoner/v1/summoners/${m.summonerId}`)
          .then((s) => s.gameName && names.set(m.summonerId, s.gameName))
          .catch(() => undefined),
      ),
  );
  return names;
}

/** Refused for a penalty: the lobby's own window tells it (PenaltyDialog). */
export class QueueHeld extends Error {}

export async function startQueue(io: QueueIo = lcu): Promise<void> {
  try {
    await io.post(`${LOBBY}/matchmaking/search`);
  } catch (e) {
    throw (await reason(io).catch(() => null)) ?? e;
  }
}

async function reason(io: QueueIo): Promise<Error | null> {
  const [lobby, search] = await Promise.all([io.get<Lobby>(LOBBY), io.get<{ errors?: SearchError[] }>(`${LOBBY}/matchmaking/search-state`).catch(() => null)]);
  const names = await partyNames(lobby, io);
  const why = whyRefused(lobby, search?.errors, (id) => names.get(id));
  return why ? new (longestPenalty(search?.errors, lobby.members) ? QueueHeld : Error)(why) : null;
}
