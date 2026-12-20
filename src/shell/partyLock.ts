// When another party can't be joined: during champion select or a game (it would pull you out of
// it), and for invites also while searching, as in the client.
import { createContext, useContext } from "react";

const PLAYING = new Set(["ChampSelect", "GameStart", "InProgress", "Reconnect"]);
const SEARCHING = new Set(["Matchmaking", "ReadyCheck"]);

export interface PartyLock {
  /** Joining a friend's open lobby is off. */
  join: boolean;
  /** Accepting an invite is off. */
  accept: boolean;
  /** Your own party, which can't be joined again. */
  partyId: string | null;
}

export function partyLock(phase: string | null | undefined, draft: boolean, partyId: string | null): PartyLock {
  const playing = draft || PLAYING.has(phase ?? "");
  return { join: playing, accept: playing || SEARCHING.has(phase ?? ""), partyId };
}

export const PartyLockContext = createContext<PartyLock>({ join: false, accept: false, partyId: null });
export const usePartyLock = () => useContext(PartyLockContext);
