import { describe, expect, it } from "vitest";
import { BACKUP_PARTS, makeBackup, readBackup } from "@/lib/backup";

const saved: Record<string, string> = {
  "hexcore.settings": JSON.stringify({ state: { theme: "frost" }, version: 4 }),
  "hexcore.automation": JSON.stringify({ state: { autoAccept: true }, version: 4 }),
  "hexcore.saved-lobbies": JSON.stringify({ state: { lobbies: [{ lobbyName: "ours", password: "secret" }] } }),
  "hexcore.premium": JSON.stringify({ state: { license: {} } }),
  "hexcore-chat": JSON.stringify({ state: { messages: ["hi"] } }),
  "hexcore.presets": "broken{",
};
const read = (k: string) => saved[k] ?? null;

describe("backup", () => {
  it("keeps the player's own settings and nothing private", () => {
    const text = makeBackup(read, 5);
    expect(text).toContain("frost");
    expect(text).not.toContain("license");
    expect(text).not.toContain("messages");
    expect(text).toContain("ours");
    expect(text).not.toContain("secret");
    const got = readBackup(text)!;
    expect(got.at).toBe(5);
    expect(got.parts.map((p) => p.part.id)).toEqual(["settings", "automation", "lists"]);
    expect(got.parts[0]!.stores["hexcore.settings"]).toBe(saved["hexcore.settings"]);
  });
  it("never lists codes, accounts, chats or other players' names", () => {
    const keys = BACKUP_PARTS.flatMap((p) => p.keys);
    for (const k of ["hexcore.premium", "hexcore-chat", "hexcore.seen-players", "hexcore.past-names-archive", "hexcore-developer"]) expect(keys).not.toContain(k);
  });
  it("refuses other files, newer ones and stores it doesn't know", () => {
    for (const bad of ["", "[]", "{}", JSON.stringify({ kind: "hexcore-backup", version: 9, data: {} }), JSON.stringify({ kind: "x", version: 1, data: {} })]) expect(readBackup(bad)).toBeNull();
    const foreign = JSON.stringify({ kind: "hexcore-backup", version: 1, at: 1, data: { "hexcore.premium": { state: { license: {} } }, "hexcore.settings": "text", "hexcore.automation": { state: [] } } });
    expect(readBackup(foreign)).toBeNull();
  });
});
