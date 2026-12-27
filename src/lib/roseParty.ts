// Rose's party mode: friends in the same game who both run Rose see each other's skins. Everything
// about it happens in Rose (its codes, its party server, what is shared); Hexcore only shows Rose's
// state and passes on what the player presses, as the button of Rose's own plugin does in the client.
import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { create } from "zustand";
import { isTauri } from "@/lib/lcu";
import { roseSend, useRose, type RoseMessage } from "@/lib/rose";
import { t, tk } from "@/i18n";

export interface PartyPeer {
  id: number;
  name: string;
  state: "waiting" | "connected" | "reconnecting" | "disconnected";
  inLobby: boolean;
}

type PartyAction = "enable" | "disable" | "add-peer";
interface Note {
  text: string;
  bad: boolean;
}

export interface PartyStore {
  /** Rose has said how its party mode stands. */
  known: boolean;
  enabled: boolean;
  reconnecting: boolean;
  /** Your code, for friends to paste. */
  token: string;
  peers: PartyPeer[];
  /** The request Rose hasn't answered yet. */
  pending: PartyAction | null;
  /** What is said under the switch, and under the box for a friend's code. */
  switchNote: Note | null;
  addNote: Note | null;
}

const OFF = { enabled: false, reconnecting: false, token: "", peers: [] as PartyPeer[] };
const FRESH: PartyStore = { known: false, ...OFF, pending: null, switchNote: null, addNote: null };
export const useRoseParty = create<PartyStore>(() => FRESH);

/** Rose's answers in its own English, in ours. */
const ANSWERS: Record<string, string> = {
  "Couldn't reach the party server: {error}": tk("Couldn't reach the party server: {error}"),
  "Connected to {name}": tk("Connected to {name}"),
  "Couldn't read your summoner ID - is the League client running?": tk("Your account couldn't be read. Is the client open?"),
  "Party mode is not enabled": tk("Party mode is off."),
  "Party mode not enabled": tk("Party mode is off."),
  "That's not a valid party token. Copy the whole token (it starts with ROSE:).": tk("That isn't a party code. Copy the whole code; it starts with ROSE:"),
  "That's your own token - send it to your friends instead": tk("That is your own code. Send it to your friends instead."),
  "You're linked to too many parties. Disable and re-enable party mode, then try again.": tk("You're linked to too many parties. Turn party mode off and on, then try again."),
  "This friend removed you from their party - they need to add your token back": tk("This friend removed you from their party. They have to add your code again."),
  "Joined, but your friend isn't online in party mode right now. They'll show up here as soon as their party mode is on.": tk("Joined, but your friend's party mode is off right now. They show up here once they turn it on."),
};
function say(text: unknown, template: unknown, values: unknown, fallback: string): string {
  const known = [template, text].find((x): x is string => typeof x === "string" && x in ANSWERS);
  if (known) return t(ANSWERS[known]!, (values && typeof values === "object" ? values : {}) as Record<string, string>);
  return typeof text === "string" && text ? text : fallback;
}

function peerOf(raw: unknown): PartyPeer | null {
  const p = raw as { summoner_id?: unknown; summoner_name?: unknown; connection_state?: unknown; in_lobby?: unknown } | null;
  if (typeof p?.summoner_id !== "number") return null;
  const said = String(p.connection_state ?? "").toLowerCase();
  const state = said === "connecting" || said === "handshaking" ? "waiting" : said === "connected" || said === "reconnecting" ? said : "disconnected";
  return { id: p.summoner_id, name: typeof p.summoner_name === "string" ? p.summoner_name : "", state, inLobby: !!p.in_lobby };
}

/** What a message of Rose makes of the party. */
export function partyAfter(s: PartyStore, m: RoseMessage): PartyStore {
  switch (m.type) {
    case "party-state": {
      const enabled = !!m.enabled;
      // An answer that got lost: the state says how it went.
      const settled = (s.pending === "enable" && enabled) || (s.pending !== "enable" && !enabled);
      return {
        ...s,
        known: true,
        ...(enabled ? { enabled, reconnecting: m.connection === "reconnecting", token: typeof m.my_token === "string" ? m.my_token : "", peers: (Array.isArray(m.peers) ? m.peers : []).flatMap((p) => peerOf(p) ?? []) } : OFF),
        pending: settled ? null : s.pending,
      };
    }
    case "party-enabled": {
      const pending = s.pending === "enable" ? null : s.pending;
      if (!m.success) return { ...s, pending, switchNote: { bad: true, text: say(m.error, m.errorTemplate, m.errorValues, t("Party mode could not be turned on.")) } };
      return { ...s, known: true, enabled: true, reconnecting: false, token: typeof m.token === "string" ? m.token : s.token, pending, switchNote: null };
    }
    case "party-disabled":
      return { ...s, ...OFF, pending: null, switchNote: null, addNote: null };
    case "party-peer-added":
      return {
        ...s,
        pending: s.pending === "add-peer" ? null : s.pending,
        addNote: m.success ? { bad: false, text: say(m.message, m.messageTemplate, m.messageValues, t("Friend connected.")) } : { bad: true, text: say(m.error, m.errorTemplate, m.errorValues, t("Could not connect to your friend.")) },
      };
    default:
      return s;
  }
}

const askState = () => void roseSend({ type: "party-get-state" }).catch(() => undefined);

let started = false;
function start() {
  if (started || !isTauri()) return;
  started = true;
  void listen<RoseMessage>("rose://message", ({ payload: m }) => {
    if (!m.type.startsWith("party-")) return;
    useRoseParty.setState((s) => partyAfter(s, m));
    if (m.type === "party-peer-added" || m.type === "party-peer-removed") askState();
  });
  const follow = (connected: boolean) => {
    if (connected) return askState();
    // Rose won't answer what it was asked before.
    useRoseParty.setState(FRESH);
  };
  useRose.subscribe((s, was) => s.status.connected !== was.status.connected && follow(s.status.connected));
  if (useRose.getState().status.connected) askState();
}

/** Listens to Rose's party mode, once. */
export function useRosePartyWatch() {
  useEffect(start, []);
}

/** Longer than Rose takes to give up on its server or a friend. */
const LIMIT_MS = 60_000;
let limit: number | undefined;

function ask(action: PartyAction, message: RoseMessage) {
  if (useRoseParty.getState().pending) return;
  const note = action === "add-peer" ? "addNote" : "switchNote";
  const fail = (text: string) => useRoseParty.setState((s) => (s.pending === action ? { pending: null, [note]: { bad: true, text } } : s));
  useRoseParty.setState({ pending: action, switchNote: null, addNote: null });
  window.clearTimeout(limit);
  limit = window.setTimeout(() => fail(t("Rose did not answer.")), LIMIT_MS);
  roseSend(message).catch(() => fail(t("Hexcore is not connected to Rose.")));
}

export const switchParty = (on: boolean) => ask(on ? "enable" : "disable", { type: on ? "party-enable" : "party-disable" });

/** A code as it was pasted: line breaks and spaces of a chat don't belong to it. */
export const cleanCode = (text: string) => text.replace(/\s+/g, "");
export const addPartyFriend = (code: string) => ask("add-peer", { type: "party-add-peer", token: cleanCode(code) });
export const removePartyFriend = (id: number) => void roseSend({ type: "party-remove-peer", summoner_id: id }).catch(() => undefined);
