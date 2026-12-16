// Chat messages you sent, shown at once: a line appears the moment Enter is pressed, before the
// client has answered and long before its event makes the list fetch again. Each stays until
// the conversation's own list holds it (by the id the client gave it), then the real one takes
// its place without a flicker. A refused message is taken back and its text returned.
import { create } from "zustand";
import { lcu } from "@/lib/lcu";

export interface SentLine {
  /** Stable for the line's whole life, so it doesn't re-render as a new line. */
  key: string;
  body: string;
  /** The client's id once it has answered. */
  id?: string;
  timestamp: string;
}

interface PendingChat {
  byPath: Record<string, SentLine[]>;
  /** Ids of lines that were shown before the list had them: they don't animate in again. */
  shown: Set<string>;
}

export const usePendingChat = create<PendingChat>(() => ({ byPath: {}, shown: new Set() }));

let seq = 0;
const EMPTY: SentLine[] = [];

function update(path: string, f: (lines: SentLine[]) => SentLine[]) {
  usePendingChat.setState((s) => ({ byPath: { ...s.byPath, [path]: f(s.byPath[path] ?? EMPTY) } }));
}

/** Posts a message and shows it at once. Rejects (with the line taken back) if the client refuses. */
export async function sendChat(path: string, body: string, type: "chat" | "groupchat"): Promise<void> {
  const key = `sent-${++seq}`;
  update(path, (l) => [...l, { key, body, timestamp: new Date().toISOString() }]);
  try {
    const res = await lcu.post<{ id?: string } | undefined>(path, { body, type });
    const id = res && typeof res.id === "string" ? res.id : undefined;
    if (id) {
      usePendingChat.getState().shown.add(id);
      update(path, (l) => l.map((x) => (x.key === key ? { ...x, id } : x)));
    } else {
      // No id to match it by: the next fetch of the list shows it; drop it a little later.
      window.setTimeout(() => update(path, (l) => l.filter((x) => x.key !== key)), 1500);
    }
  } catch (e) {
    update(path, (l) => l.filter((x) => x.key !== key));
    throw e;
  }
}

/** The conversation's lines plus the ones you sent that it doesn't hold yet. */
export function useSentLines(path: string | null, ids: Set<string>): SentLine[] {
  const lines = usePendingChat((s) => (path ? (s.byPath[path] ?? EMPTY) : EMPTY));
  return lines.filter((l) => !l.id || !ids.has(l.id));
}

/** Forgets lines the list now holds (call after rendering, when the list changed). */
export function settleSent(path: string | null, ids: Set<string>) {
  if (!path) return;
  const lines = usePendingChat.getState().byPath[path];
  if (lines?.some((l) => l.id && ids.has(l.id))) update(path, (l) => l.filter((x) => !x.id || !ids.has(x.id)));
}
