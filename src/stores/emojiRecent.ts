// The emoji and emotes you used last in chat, newest first ("😀" or ":poro:").
import { create } from "zustand";
import { persist } from "@/stores/persist";

/** Four rows of the picker. */
export const RECENT_MAX = 32;

interface EmojiRecent {
  used: string[];
  use: (text: string) => void;
}

export const useEmojiRecent = create<EmojiRecent>()(
  persist((set) => ({ used: [], use: (text) => set((s) => ({ used: [text, ...s.used.filter((x) => x !== text)].slice(0, RECENT_MAX) })) }), { name: "hexcore.emoji-recent", version: 1 }),
);
