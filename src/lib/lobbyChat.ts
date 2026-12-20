// What the lobby's chat shows of the room's messages, as the client does.
import { tk } from "@/i18n";

/** The client's own lines about the room, by the message's body. */
export const SYSTEM_LINES: Record<string, string> = {
  joined_room: tk("{name} joined the lobby"),
  left_room: tk("{name} left the lobby"),
};

/**
 * chat: a player's message; room: someone came or left; notice: text from the client;
 * celebration: the client's gold lines. Null: not shown (codes Hexcore has no words for).
 */
export function chatLineKind(m: { type: string; body: string }): "chat" | "room" | "notice" | "celebration" | null {
  if (m.type === "groupchat" || m.type === "chat") return "chat";
  if (m.type === "system") return Object.prototype.hasOwnProperty.call(SYSTEM_LINES, m.body) ? "room" : null;
  if (!m.body.trim()) return null;
  if (m.type === "information") return "notice";
  return m.type === "celebration" ? "celebration" : null;
}
