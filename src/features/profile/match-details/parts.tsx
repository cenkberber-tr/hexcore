// What the match list and the match details window share: the client's art, the results' names and
// colours, the map's name, and how a duration and a date are written.

import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import type { HistoryResult } from "@/lib/matchOverview";
import type { MatchGame, MatchParticipantStats } from "@/lib/types";
import { t, tk } from "@/i18n";

export const MH = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-match-history/global/default";

export type Stats = MatchParticipantStats & {
  gameEndedInEarlySurrender?: boolean;
  causedEarlySurrender?: boolean;
  earlySurrenderAccomplice?: boolean;
  teamEarlySurrendered?: boolean;
  gameEndedInIGNBSurrender?: boolean;
  wasSevereTransgressor?: boolean;
  roleBoundItem?: number;
};
/** A game of the list: one participant, the player it is about. */
export type Game = Omit<MatchGame, "participants"> & {
  gameModeMutators?: string[];
  endOfGameResult?: string;
  participants: { participantId?: number; championId: number; spell1Id: number; spell2Id: number; stats: Stats }[];
};

export const RESULT_LOOK: Record<HistoryResult, { label: string; color: string }> = {
  victory: { label: tk("Victory"), color: "#0acbe6" },
  defeat: { label: tk("Defeat"), color: "#ff2345" },
  remake: { label: tk("Remake"), color: "#a09b8c" },
  "remake-loss": { label: tk("Loss (remake)"), color: "#ff2345" },
  "remake-leaver": { label: tk("Leaver (remake)"), color: "#ff2345" },
  terminated: { label: tk("Terminated"), color: "#a09b8c" },
};

/** Map names without a map skin (skins such as Koeshin Pass come from the client's map list). */
const MAP_NAME: Record<number, string> = { 11: tk("Summoner's Rift"), 12: tk("Howling Abyss"), 30: tk("Arena") };

interface MapEntry {
  id: number;
  gameMode?: string;
  gameMutator: string;
  name: string;
  assets?: Record<string, string>;
}
type Place = Pick<Game, "mapId" | "gameModeMutators" | "gameMode">;

/** A game's map: its name, and the client's result icon for it (a still one and a moving one). */
export function useMaps() {
  const { data: maps } = useLcuQuery<MapEntry[]>("/lol-maps/v2/maps", { retry: false });
  const skinOf = (g: Place) => {
    const played = (g.gameModeMutators ?? []).map((m) => m.toLowerCase());
    return played.length ? maps?.find((m) => m.id === g.mapId && m.gameMutator && played.includes(m.gameMutator.toLowerCase())) : undefined;
  };
  return {
    name: (g: Place) => skinOf(g)?.name ?? (MAP_NAME[g.mapId] ? t(MAP_NAME[g.mapId]!) : ""),
    icons: (g: Place, won: boolean) => {
      const map = skinOf(g) ?? maps?.find((m) => m.id === g.mapId && m.gameMode === g.gameMode && !m.gameMutator) ?? maps?.find((m) => m.id === g.mapId);
      const key = won ? "icon-victory" : "icon-defeat";
      const url = (path: string | undefined) => (path ? lcuAssetUrl(`/${path.replace(/^\//, "")}`) : null);
      return { image: url(map?.assets?.[key]), video: url(map?.assets?.[`${key}-video`]) };
    },
  };
}

export const durationText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const dateText = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};
