import { describe, expect, it } from "vitest";
import { CHAT_EMOTES, isBigEmoji, splitEmotes } from "../chatEmotes";
import { EMOJI_GROUPS, insertAt, searchEmoji } from "../emoji";

const show = (s: string) => splitEmotes(s).map((p) => (typeof p === "string" ? p : `[${p.code}]`));

describe("emotes in chat", () => {
  it("draws known codes and leaves everything else as written", () => {
    expect(show("hi :poro: there")).toEqual(["hi ", "[poro]", " there"]);
    expect(show(":poro::gg:")).toEqual(["[poro]", "[gg]"]);
    expect(show(":nope:poro:")).toEqual([":nope", "[poro]"]);
    expect(show("at 12:30:15 :unknown:")).toEqual(["at 12:30:15 :unknown:"]);
    expect(show("")).toEqual([]);
  });
  it("has one code and one picture per emote", () => {
    expect(new Set(CHAT_EMOTES.map((e) => e.code)).size).toBe(CHAT_EMOTES.length);
    expect(new Set(CHAT_EMOTES.map((e) => e.url)).size).toBe(CHAT_EMOTES.length);
    for (const e of CHAT_EMOTES) expect(e.code).toMatch(/^[a-z]+$/);
  });
  it("shows up to three emoji on their own larger", () => {
    for (const s of ["😀", "❤️ 👍", ":poro: 😀", "🤷"]) expect(isBigEmoji(s)).toBe(true);
    for (const s of ["", "gg 😀", "123", "😀😀😀😀", ":nope:"]) expect(isBigEmoji(s)).toBe(false);
  });
});

describe("the emoji picker", () => {
  it("has words in both languages for every emoji, and no emoji twice", () => {
    const all = EMOJI_GROUPS.flatMap((g) => g.list);
    for (const e of all) expect(e.char && e.en && e.tr, e.char).toBeTruthy();
    expect(all.map((e) => e.char).filter((c, i, l) => l.indexOf(c) !== i)).toEqual([]);
  });
  it("finds in either language, without Turkish marks", () => {
    const chars = (q: string) => searchEmoji(q).emoji.map((e) => e.char);
    expect(chars("gulme")).toContain("😂");
    expect(chars("GÜLME")).toContain("😂");
    expect(chars("laugh")).toContain("😂");
    expect(chars("kirik kalp")).toEqual(["💔"]);
    expect(chars("IŞIK")).toEqual([]);
    expect(searchEmoji(":poro").emotes.length).toBeGreaterThan(3);
    expect(searchEmoji("  ")).toEqual({ emotes: [], emoji: [] });
  });
  it("puts it at the cursor, over the selection, within the limit", () => {
    expect(insertAt("ab", 1, 1, "😀")).toEqual({ value: "a😀b", cursor: 3 });
    expect(insertAt("abc", 0, 3, ":gg:")).toEqual({ value: ":gg:", cursor: 4 });
    expect(insertAt("abc", 3, 3, "😀", 4)).toBeNull();
  });
});
