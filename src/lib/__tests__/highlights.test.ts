import { describe, expect, it } from "vitest";
import { clipOf } from "@/lib/highlights";

describe("a Highlight's name", () => {
  it("tells its match and number while it is the client's own", () => expect(clipOf("16-23_TR1-1761178202_05")).toEqual({ gameId: 1761178202, n: 5 }));
  it("tells nothing once renamed", () => {
    for (const name of ["Pentakill", "16-23_TR1", "", "16-23_TR1-1761178202_05 kopya"]) expect(clipOf(name)).toBeNull();
  });
});
