// The ranks of you and your friends over the last week (lib/friendRanks.ts). Written only by the Engine.
import { create } from "zustand";
import { persist } from "@/stores/persist";
import type { RankHistory } from "@/lib/friendRanks";

export const FRIEND_RANKS_KEY = "hexcore.friend-ranks";
export const useFriendRanks = create<{ history: RankHistory }>()(persist(() => ({ history: {} as RankHistory }), { name: FRIEND_RANKS_KEY, version: 1 }));
