// Your teammates' names on the champion select screen and in its chat, as the client gives them.
import { useMemo, useRef } from "react";
import { useSummoners } from "@/hooks/useGameData";
import { isNameHidden, keepPlaces, teammateName, type TeammateName } from "@/lib/playerNames";
import type { ChampSelectPlayer, ChampSelectSession } from "@/lib/types";

export function useTeammateNames(session: ChampSelectSession): (p: ChampSelectPlayer) => TeammateName {
  // Only names the client shows, and sent without: a hidden one is never asked for.
  const lookedUp = useSummoners(session.myTeam.map((p) => (p.gameName || isNameHidden(p) ? 0 : (p.summonerId ?? 0))));
  const kept = useRef({ game: session.gameId, places: new Map<string, number>() });
  if (kept.current.game !== session.gameId) kept.current = { game: session.gameId, places: new Map() };
  const { places } = kept.current;
  useMemo(() => keepPlaces(places, session.myTeam), [places, session.myTeam]);
  return (p) => teammateName(p, places, p.summonerId ? lookedUp.get(p.summonerId)?.gameName : undefined);
}
