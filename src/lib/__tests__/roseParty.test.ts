import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { cleanCode, partyAfter, type PartyStore } from "@/lib/roseParty";

const off: PartyStore = { known: false, enabled: false, reconnecting: false, token: "", peers: [], pending: null, switchNote: null, addNote: null };

describe("Rose's party mode", () => {
  it("reads Rose's state, waiting friends too", () => {
    const s = partyAfter(off, { type: "party-state", enabled: true, connection: "online", my_token: "ROSE:x", peers: [{ summoner_id: 1, summoner_name: "A", connection_state: "connected", in_lobby: true, skin_selection: { skin_id: 5 } }, { summoner_id: 2, summoner_name: "?", connection_state: "Handshaking" }, { summoner_name: "no id" }] });
    expect(s).toMatchObject({ known: true, enabled: true, token: "ROSE:x" });
    expect(s.peers).toEqual([{ id: 1, name: "A", state: "connected", inLobby: true }, { id: 2, name: "?", state: "waiting", inLobby: false }]);
    expect(partyAfter(s, { type: "party-disabled" })).toMatchObject({ enabled: false, token: "", peers: [] });
  });
  it("ends a wait by the answer, or by the state when the answer was lost", () => {
    const on: PartyStore = { ...off, pending: "enable" };
    expect(partyAfter(on, { type: "party-enabled", success: true, token: "ROSE:y" })).toMatchObject({ enabled: true, token: "ROSE:y", pending: null });
    expect(partyAfter(on, { type: "party-state", enabled: true }).pending).toBeNull();
    expect(partyAfter(on, { type: "party-state", enabled: false }).pending).toBe("enable");
    expect(partyAfter({ ...off, enabled: true, pending: "add-peer" }, { type: "party-state", enabled: true }).pending).toBe("add-peer");
  });
  it("says what went wrong, in our words where Rose's are known", () => {
    const adding: PartyStore = { ...off, enabled: true, pending: "add-peer" };
    const own = partyAfter(adding, { type: "party-peer-added", success: false, error: "That's your own token - send it to your friends instead" });
    expect(own).toMatchObject({ pending: null, addNote: { bad: true, text: t("That is your own code. Send it to your friends instead.") } });
    expect(partyAfter(off, { type: "party-enabled", success: false, error: "Couldn't reach the party server: down", errorTemplate: "Couldn't reach the party server: {error}", errorValues: { error: "down" } }).switchNote).toEqual({ bad: true, text: t("Couldn't reach the party server: {error}", { error: "down" }) });
    expect(partyAfter(adding, { type: "party-peer-added", success: false, error: "New words" }).addNote?.text).toBe("New words");
  });
  it("takes a code pasted with line breaks", () => expect(cleanCode(" ROSE:ab\n cd ")).toBe("ROSE:abcd"));
});
