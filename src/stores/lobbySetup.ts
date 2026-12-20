// Choices on the lobby-creation screens (play screen tabs/queue and the
// custom game form). The screen unmounts while you're in a lobby or a game, so
// these live here to come back as you left them. Memory only: a fresh app
// start begins with the defaults again.
import { create } from "zustand";

export interface CustomGameSetup {
  mapId: number | null;
  modeKey: string | null;
  name: string;
  password: string;
  teamSize: number;
  spectators: string;
  spectatorDelay: boolean;
  hidden: boolean;
  /** Howling Abyss look for ARAM: a MapSkin_… id, or "NONE" (random, the client default). */
  aramMap: string;
}

/** The last lobby made from the app: what was sent to POST /lol-lobby/v2/lobby, for the tray's "set up again". */
export interface LastLobby {
  label: string;
  body: unknown;
}

interface LobbySetupStore {
  category: string;
  group: string | null;
  queueId: number | null;
  custom: CustomGameSetup;
  lastLobby: LastLobby | null;
  setPlay: (p: Partial<Pick<LobbySetupStore, "category" | "group" | "queueId">>) => void;
  setCustom: (p: Partial<CustomGameSetup>) => void;
  setLastLobby: (l: LastLobby) => void;
}

export const useLobbySetup = create<LobbySetupStore>()((set) => ({
  category: "kPvP",
  group: null,
  queueId: null,
  custom: {
    mapId: null,
    modeKey: null,
    name: "",
    password: "",
    teamSize: 5,
    spectators: "AllAllowed",
    spectatorDelay: true,
    hidden: false,
    aramMap: "NONE",
  },
  lastLobby: null,
  setPlay: (p) => set(p),
  setCustom: (p) => set((s) => ({ custom: { ...s.custom, ...p } })),
  setLastLobby: (lastLobby) => set({ lastLobby }),
}));
