import { create } from "zustand";

export type NoticeKind = "info" | "success" | "error";

export interface Notice {
  id: number;
  kind: NoticeKind;
  title: string;
  detail?: string;
  at: number;
  read: boolean;
}

interface NotificationStore {
  items: Notice[];
  toasts: Notice[];
  push: (kind: NoticeKind, title: string, detail?: string) => void;
  dismissToast: (id: number) => void;
  /** Held with the pointer: it doesn't go away under it, even when its time is up. */
  hold: (id: number) => void;
  release: (id: number) => void;
  markAllRead: () => void;
  clear: () => void;
}

let nextId = 1;
let held: number | null = null;
/** Its time ran out while it was held. */
let late = false;

export const useNotifications = create<NotificationStore>((set, get) => ({
  items: [],
  toasts: [],
  push: (kind, title, detail) => {
    const n: Notice = { id: nextId++, kind, title, detail, at: Date.now(), read: false };
    set((s) => ({ items: [n, ...s.items].slice(0, 50), toasts: [...s.toasts, n].slice(-4) }));
    setTimeout(() => {
      if (held === n.id) late = true;
      else get().dismissToast(n.id);
    }, 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  hold: (id) => {
    held = id;
    late = false;
  },
  release: (id) => {
    if (held !== id) return;
    held = null;
    // A moment more, so it isn't gone the instant it is let go.
    if (late) setTimeout(() => get().dismissToast(id), 1500);
  },
  markAllRead: () => set((s) => ({ items: s.items.map((i) => ({ ...i, read: true })) })),
  clear: () => set({ items: [] }),
}));

export const notify = {
  info: (t: string, d?: string) => useNotifications.getState().push("info", t, d),
  success: (t: string, d?: string) => useNotifications.getState().push("success", t, d),
  error: (t: string, d?: string) => useNotifications.getState().push("error", t, d),
};
