import { beforeEach, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const chatFails = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/lcu", () => ({
  lcu: {
    put: async (path: string, body: unknown) => {
      if (chatFails.on) throw new Error("no chat");
      sent.push(`${path} ${JSON.stringify(body)}`);
    },
  },
}));
vi.mock("@/lib/profileActions", () => ({ applyIcon: async (id: number) => void sent.push(`icon ${id}`) }));
vi.mock("@/lib/regalia", () => ({ setRegalia: async (c: unknown) => void sent.push(`regalia ${JSON.stringify(c)}`) }));
vi.mock("@/lib/challengePrefs", () => ({ updateChallengePrefs: async (p: unknown) => void sent.push(`prefs ${JSON.stringify(p)}`) }));
const { saveIdentity } = await import("@/lib/identity");

beforeEach(() => {
  sent.length = 0;
  chatFails.on = false;
});

it("shows a title you don't own in chat only", async () => {
  await saveIdentity({ chatTitle: "abc", titleId: undefined });
  expect(sent).toEqual(['/lol-chat/v1/me {"lol":{"playerTitleSelected":"abc"}}']);
  chatFails.on = true;
  await expect(saveIdentity({ chatTitle: "abc" })).rejects.toThrow("no chat");
});

it("puts a title of your own on the profile, and chat follows if it can", async () => {
  await saveIdentity({ chatTitle: "mine", titleId: 7 });
  expect(sent).toEqual(['prefs {"titleId":7}', '/lol-chat/v1/me {"lol":{"playerTitleSelected":"mine"}}']);
  chatFails.on = true;
  await expect(saveIdentity({ chatTitle: "mine", titleId: 7 })).resolves.toBeUndefined();
});

it("takes the frame off without touching the challenge preferences", async () => {
  await saveIdentity({ crest: { type: "none" } });
  expect(sent).toEqual(['regalia {"crest":"none"}']);
});
