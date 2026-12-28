// What there is to say about the one-to-one chats: which stand first, and which have something new
// to tell the player of while they are elsewhere. No screen and no requests here.

export interface ChatState {
  id: string;
  gameName?: string;
  name?: string;
  unreadMessageCount?: number;
  isMuted?: boolean;
  lastMessage?: { id: string; body: string; fromId: string; timestamp: string; type?: string } | null;
}

const at = (c: ChatState) => (c.lastMessage ? Date.parse(c.lastMessage.timestamp) || 0 : null);

/** The latest message first; a chat just opened, with nothing written in it yet, over all. */
export const newestFirst = <T extends ChatState>(list: T[]): T[] =>
  [...list].sort((a, b) => {
    const [x, y] = [at(a), at(b)];
    if (x === null || y === null) return Number(y === null) - Number(x === null);
    return y - x;
  });

/** Unread messages that count: a muted chat's don't, as in the client. */
export const countedUnread = (c: ChatState): number => (c.isMuted ? 0 : (c.unreadMessageCount ?? 0));

/**
 * The chats with a message that came since `seen` was last filled, and fills it. The first look only
 * learns what is there. Yours, read ones and muted chats say nothing.
 */
export function freshChats<T extends ChatState>(seen: Map<string, string>, list: T[], myId: string | undefined, first: boolean): T[] {
  const out: T[] = [];
  for (const c of list) {
    const m = c.lastMessage;
    if (!m) continue;
    const known = seen.get(c.id) === m.id;
    seen.set(c.id, m.id);
    if (!known && !first && m.fromId !== myId && (m.type ?? "chat") === "chat" && countedUnread(c) > 0) out.push(c);
  }
  return out;
}
