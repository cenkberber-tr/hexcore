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
  markAllRead: () => void;
  clear: () => void;
}

let nextId = 1;

export const useNotifications = create<NotificationStore>((set) => ({
  items: [],
  toasts: [],
  push: (kind, title, detail) => {
    const n: Notice = { id: nextId++, kind, title, detail, at: Date.now(), read: false };
    set((s) => ({ items: [n, ...s.items].slice(0, 50), toasts: [...s.toasts, n].slice(-4) }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== n.id) })), 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  markAllRead: () => set((s) => ({ items: s.items.map((i) => ({ ...i, read: true })) })),
  clear: () => set({ items: [] }),
}));

export const notify = {
  info: (t: string, d?: string) => useNotifications.getState().push("info", t, d),
  success: (t: string, d?: string) => useNotifications.getState().push("success", t, d),
  error: (t: string, d?: string) => useNotifications.getState().push("error", t, d),
};
