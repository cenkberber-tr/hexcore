// Full custom-lobby snapshots saved by the user from an active custom lobby,
// including configuration, local player position, and every bot on both teams.
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface SavedLobbyBot {
  teamId: "100" | "200";
  championId: number;
  difficulty: string;
  position: string;
}

export interface SavedLobbyMember {
  summonerId: number;
  puuid?: string;
  name: string;
}

export interface SavedLobby {
  id: string;
  presetName: string;
  createdAt: number;
  kind?: "custom" | "matchmade";
  lobbyName: string;
  password: string;
  mapId: number;
  gameMode: string;
  queueId?: number;
  mutatorId?: number;
  mutatorName?: string;
  teamSize: number;
  spectatorPolicy: string;
  spectatorDelayEnabled?: boolean;
  hidePublicly?: boolean;
  aramMapMutator?: string;
  partyType?: "open" | "closed";
  localPosition?: string;
  localSecondPosition?: string;
  invitedMembers?: SavedLobbyMember[];
  bots: SavedLobbyBot[];
}

export type NewSavedLobby = Omit<SavedLobby, "id" | "createdAt">;

interface SavedLobbiesStore {
  lobbies: SavedLobby[];
  /** Saves under presetName; an existing entry with the same name is replaced. */
  save: (entry: NewSavedLobby) => SavedLobby;
  remove: (id: string) => void;
}

const MAX_SAVED_LOBBIES = 24;

export const useSavedLobbies = create<SavedLobbiesStore>()(
  persist(
    (set) => ({
      lobbies: [],
      save: (entry) => {
        let created!: SavedLobby;
        set((s) => {
          const cleanName = entry.presetName.trim();
          const same = s.lobbies.find((l) => l.presetName.toLowerCase() === cleanName.toLowerCase());
          created = {
            ...entry,
            kind: entry.kind ?? "custom",
            presetName: cleanName,
            bots: entry.bots.map((b) => ({ ...b })),
            invitedMembers: entry.invitedMembers?.map((m) => ({ ...m })),
            id: same?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            createdAt: Date.now(),
          };
          const rest = s.lobbies.filter((l) => l.id !== created.id);
          return { lobbies: [created, ...rest].slice(0, MAX_SAVED_LOBBIES) };
        });
        return created;
      },
      remove: (id) => set((s) => ({ lobbies: s.lobbies.filter((l) => l.id !== id) })),
    }),
    { name: "hexcore.saved-lobbies", version: 1 },
  ),
);
