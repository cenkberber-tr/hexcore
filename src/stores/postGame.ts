import { create } from "zustand";
import type { LpNotification } from "@/lib/lpChange";
import type { PostGame } from "@/lib/postGame";
import type { GameChallenge, MasteryUpdate, PassBanner, XpBlock } from "@/lib/progression";

/** What a sample needs beyond the game itself (live games read it from the client's session). */
export interface PostGamePlace {
  mapId?: number;
  mapName?: string;
  mapIcon?: string;
  /** The map's picture behind the scoreboard (a client path). */
  mapArt?: string;
  queueId?: number;
  queueName?: string;
}

/** What the Progression tab shows, when it isn't read from the client (the dev app's sample). */
export interface SampleProgress {
  pass?: { banner: PassBanner; before: number };
  mastery?: MasteryUpdate;
  xp?: XpBlock;
  challenges?: GameChallenge[];
  party?: EogStatus;
  honors?: ReceivedHonor[];
}

/** /lol-lobby/v2/party/eog-status: who of the party is back in the lobby, still here, or gone. */
export interface EogStatus {
  readyPlayers?: string[];
  eogPlayers?: string[];
  leftPlayers?: string[];
  partySize?: number;
}

/** /lol-honor-v2/v1/recognition: one entry per honor received this game. */
export interface ReceivedHonor {
  senderPuuid: string;
  voterRelationship?: string;
}

interface PostGameStore {
  /** The finished game whose screen was left for another page; the Play button brings it back. */
  leftGameId: number | null;
  setLeft: (id: number | null) => void;
  /** The screen is up: the top bar keeps only the player card. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The dev app's sample: your last match, as the end-of-game screen would show it. */
  sample: { game: PostGame; place: PostGamePlace; lp?: LpNotification; progress?: SampleProgress } | null;
  setSample: (s: PostGameStore["sample"]) => void;
}

export const usePostGame = create<PostGameStore>((set) => ({
  leftGameId: null,
  setLeft: (leftGameId) => set({ leftGameId }),
  open: false,
  setOpen: (open) => set({ open }),
  sample: null,
  setSample: (sample) => set({ sample }),
}));
