// The chat window (bottom right, as in the client): which conversations are
// open in it, which one is shown, and whether it is minimized. The window's
// height and "Show date lines" are kept; the client keeps the conversations.

import { create } from "zustand";
import { persist } from "@/stores/persist";
import { lcu } from "@/lib/lcu";

interface ChatStore {
  open: boolean;
  /** Conversation ids in the window's list, newest first. */
  ids: string[];
  active: string | null;
  /** Counts up each time a chat is asked for: the cursor goes to its box, the same chat's too. */
  asked: number;
  show: (id?: string) => void;
  hide: () => void;
  toggle: () => void;
  select: (id: string) => void;
  /** Takes a conversation off the window's list (the client keeps its history). */
  drop: (id: string) => void;
}

export const useChat = create<ChatStore>((set, get) => ({
  open: false,
  ids: [],
  active: null,
  asked: 0,
  show: (id) =>
    set((s) => {
      if (!id) return { open: true, asked: s.asked + 1, active: s.active ?? s.ids[0] ?? null };
      return { open: true, asked: s.asked + 1, active: id, ids: [id, ...s.ids.filter((x) => x !== id)] };
    }),
  hide: () => set({ open: false }),
  toggle: () => (get().open ? get().hide() : get().show()),
  select: (id) => set((s) => ({ active: id, asked: s.asked + 1 })),
  drop: (id) =>
    set((s) => {
      const ids = s.ids.filter((x) => x !== id);
      return { ids, active: s.active === id ? (ids[0] ?? null) : s.active, open: s.open && ids.length > 0 };
    }),
}));

/** What is written but not sent yet, for each chat; for as long as Hexcore runs. */
export const useChatDrafts = create<{ texts: Record<string, string>; write: (id: string, text: string | ((now: string) => string)) => void }>((set) => ({
  texts: {},
  write: (id, text) => set((s) => ({ texts: { ...s.texts, [id]: typeof text === "function" ? text(s.texts[id] ?? "") : text } })),
}));

/**
 * Opens the chat with a friend. A one-to-one conversation's id is the friend's
 * chat id ("puuid@region.pvp.net"); asking the client to open it first makes it
 * exist when the two have never talked.
 */
export async function openChatWith(friendId: string): Promise<void> {
  useChat.getState().show(friendId);
  await lcu.post("/lol-chat/v1/conversations", { id: friendId, type: "chat" }).catch(() => undefined);
}

interface ChatPrefs {
  /** The window's height, dragged from its top edge. */
  height: number;
  dateLines: boolean;
  setHeight: (h: number) => void;
  setDateLines: (v: boolean) => void;
}

export const CHAT_MIN_H = 260;
export const CHAT_DEFAULT_H = 364;

export const useChatPrefs = create<ChatPrefs>()(
  persist(
    (set) => ({
      height: CHAT_DEFAULT_H,
      dateLines: true,
      setHeight: (height) => set({ height }),
      setDateLines: (dateLines) => set({ dateLines }),
    }),
    { name: "hexcore-chat" },
  ),
);
