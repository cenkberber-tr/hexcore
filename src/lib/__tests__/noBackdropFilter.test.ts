import { expect, it } from "vitest";

const files = { ...import.meta.glob<string>("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }), ...import.meta.glob<string>("/src/**/*.css", { query: "?raw", import: "default", eager: true }) };

// The client's browser redraws only a part of what it blurs when something under it moves: a rectangle of
// the old picture stays (seen in the top bar on 2026-12-31). A still copy is blurred instead (BarBlur.tsx).
it("blurs nothing live", () => {
  expect(Object.entries(files).filter(([, s]) => /backdrop-blur|backdrop-filter:/.test(s)).map(([f]) => f)).toEqual([]);
});

// 0.4.0 gave the bar a GIF as it is: its blur was worked out for every frame.
it("blurs only the still picture of the player's own background", () => {
  expect(files["/src/components/layout/PageBackground.tsx"]).toContain("<BarBlur src={ownStillUrl(media)} />");
});

// The theme's filter over an endless film beside the pages is worked out for every frame as well.
it("keeps the theme's filter off the social column's films", () => {
  for (const f of ["PartyStatusCard", "ReceivedInvites"]) {
    const film = files[`/src/shell/${f}.tsx`]!.match(/<video [^\n]*/)![0];
    expect(film).toContain("own-art");
  }
});
