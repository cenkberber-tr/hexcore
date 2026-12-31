import { describe, expect, it } from "vitest";
import { MAX_READS, readPace, SILENT_MS } from "../readPace";

/** A client that can be made to hang: what it was asked waits until `answer` or `giveUp`. */
function made() {
  let clock = 0;
  const paced = readPace(() => clock);
  const open: { name: string; answer: () => void; giveUp: () => void }[] = [];
  const ask = (name: string, read = true) => {
    const p = paced(read, () => new Promise<string>((ok, no) => open.push({ name, answer: () => ok(name), giveUp: () => no("silence") })), (e) => e === "silence");
    p.catch(() => undefined);
    return p;
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { ask, open, settle, pass: (ms: number) => (clock += ms), names: () => open.map((o) => o.name) };
}

describe("reads at the client's pace", () => {
  it("leaves places free for what the player does", async () => {
    const c = made();
    for (let i = 0; i < 20; i++) void c.ask(`r${i}`);
    await c.settle();
    expect(c.open).toHaveLength(MAX_READS);
    void c.ask("click", false);
    await c.settle();
    expect(c.names()).toContain("click");
    c.open[0]!.answer();
    await c.settle();
    expect(c.names().slice(-1)).toEqual([`r${MAX_READS}`]);
  });

  it("asks a silent client one thing at a time, and goes on with its first answer", async () => {
    const c = made();
    void c.ask("first");
    c.pass(SILENT_MS + 1);
    for (let i = 0; i < 6; i++) void c.ask(`r${i}`);
    await c.settle();
    expect(c.names()).toEqual(["first", "r0"]);
    c.open[1]!.giveUp();
    await c.settle();
    expect(c.names()).toEqual(["first", "r0", "r1"]);
    c.open[2]!.answer();
    await c.settle();
    expect(c.names()).toEqual(["first", "r0", "r1", "r2", "r3", "r4", "r5"]);
  });

  it("isn't held up by one slow request while others are answered", async () => {
    const c = made();
    void c.ask("slow");
    c.pass(SILENT_MS + 1);
    void c.ask("quick");
    await c.settle();
    c.open[1]!.answer();
    await c.settle();
    c.pass(1000);
    c.open[0]!.giveUp();
    await c.settle();
    for (let i = 0; i < 4; i++) void c.ask(`r${i}`);
    await c.settle();
    expect(c.open).toHaveLength(6);
  });

  it("an error from the client is an answer", async () => {
    const paced = readPace(() => 0);
    await expect(paced(true, () => Promise.reject("silence"), (e) => e === "silence")).rejects.toBe("silence");
    await expect(paced(true, () => Promise.reject("404"), (e) => e === "silence")).rejects.toBe("404");
    await expect(paced(true, () => Promise.resolve(1), () => false)).resolves.toBe(1);
  });
});
