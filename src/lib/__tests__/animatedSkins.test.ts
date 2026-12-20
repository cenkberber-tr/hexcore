import { describe, expect, it } from "vitest";
import { animatedSkins } from "../animatedSkins";

const A = "/lol-game-data/assets/ASSETS/";

describe("animatedSkins", () => {
  const list = animatedSkins({
    "1": { id: 1001, name: "Still" },
    "2": { id: 2001, name: "Moving", splashVideoPath: `${A}a.webm`, splashPath: `${A}a.jpg` },
    "3": {
      id: 3001,
      name: "Staged",
      questSkinInfo: { tiers: [{ id: 3001, name: "Staged" }, { id: 3002, name: "Staged, last", splashVideoPath: `${A}B.webm`, tilePath: `${A}t.jpg` }] },
    },
  });
  it("keeps skins and stages that move", () => {
    expect([...list.keys()]).toEqual([2001, 3002]);
    expect(list.get(3002)).toMatchObject({ skinId: 3001, name: "Staged, last", tilePath: `${A}t.jpg` });
    expect(list.get(3002)!.video).toMatch(/\/assets\/b\.webm$/);
  });
});
