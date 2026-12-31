// In or out of the client with one action: the key, the button at the foot of Settings and its row in
// Settings › App and data all go through here, so they show the same and never run over each other.
import { create } from "zustand";
import { attachToClient, detachFromClient, isAttached, readClientIntegration, type ClientIntegration } from "@/lib/clientIntegration";
import { isTauri } from "@/lib/lcu";

/** The keys that take Hexcore out of the client and back in, as the button shows them (the maintainer's choice). */
export const ATTACH_KEYS = "Ctrl+H";
/** Not with Alt: AltGr, for the third signs of a Turkish keyboard, comes as Ctrl+Alt. */
export const isAttachKey = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey">) => e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "h";
/** No second change this soon after one. */
export const REST_MS = 3000;
/** Kept in the saved stores, which the view in the client and Hexcore's own window share: a press in one counts in the other. */
const STAMP = "hexcore:attachment-changed";

/** Earlier versions could hide the view and stay attached: attaching again brings it back. */
export const isInside = (s: ClientIntegration) => isAttached(s) && s.view;

export const isResting = (changedAt: number, now: number) => now >= changedAt && now - changedAt < REST_MS;

interface Attachment {
  state: ClientIntegration | null;
  /** A change runs, or has only just ended. */
  busy: boolean;
  read: () => Promise<void>;
  toggle: () => Promise<void>;
}

const stamp = () => localStorage.setItem(STAMP, String(Date.now()));

export const useAttachment = create<Attachment>((set, get) => ({
  state: null,
  busy: false,
  read: async () => {
    if (isTauri()) set({ state: await readClientIntegration().catch(() => null) });
  },
  toggle: async () => {
    if (!isTauri() || get().busy || isResting(Number(localStorage.getItem(STAMP)), Date.now())) return;
    set({ busy: true });
    stamp();
    try {
      await get().read();
      const state = get().state;
      if (state) await (isInside(state) ? detachFromClient() : attachToClient());
      await get().read();
    } finally {
      // Windows' question may have stood open for long: the rest counts from here.
      stamp();
      window.setTimeout(() => set({ busy: false }), REST_MS);
    }
  },
}));
