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
  /** `quiet`: only in the bell's list, where something else on the screen says it already. */
  push: (kind: NoticeKind, title: string, detail?: string, quiet?: boolean) => void;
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

/** Goes by itself after a while; not while it is held, be it for the second time. */
function goAfter(id: number, ms: number) {
  setTimeout(() => {
    if (held === id) late = true;
    else useNotifications.getState().dismissToast(id);
  }, ms);
}

export const useNotifications = create<NotificationStore>((set) => ({
  items: [],
  toasts: [],
  push: (kind, title, detail, quiet = false) => {
    const n: Notice = { id: nextId++, kind, title, detail, at: Date.now(), read: false };
    if (quiet) return set((s) => ({ items: [n, ...s.items].slice(0, 50) }));
    set((s) => {
      // The same thing again while it still shows (one button pressed several times): one, not a pile.
      const shown = s.toasts.find((x) => x.kind === kind && x.title === title && x.detail === detail);
      return { items: [n, ...s.items.filter((x) => x.id !== shown?.id)].slice(0, 50), toasts: [...s.toasts.filter((x) => x !== shown), n].slice(-4) };
    });
    goAfter(n.id, 4500);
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
    if (late) goAfter(id, 1500);
  },
  markAllRead: () => set((s) => ({ items: s.items.map((i) => ({ ...i, read: true })) })),
  clear: () => set({ items: [] }),
}));

export const notify = {
  info: (t: string, d?: string) => useNotifications.getState().push("info", t, d),
  success: (t: string, d?: string) => useNotifications.getState().push("success", t, d),
  error: (t: string, d?: string) => useNotifications.getState().push("error", t, d),
};
