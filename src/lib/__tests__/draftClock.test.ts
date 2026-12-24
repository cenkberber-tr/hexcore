import { describe, expect, it } from "vitest";
import app from "@/App.tsx?raw";
import screen from "@/features/champselect/ChampSelectScreen.tsx?raw";
import cache from "@/shell/PageCache.tsx?raw";

// What a running clock or a page change must not redraw: easy to undo without noticing.
describe("only what changed redraws", () => {
  it("keeps the draft's clock out of the screen itself", () => {
    expect(screen).toContain("useDraftClock(session.timer)");
    expect(screen).not.toContain("useClockValue");
  });
  it("gives the page cache one draw function for good", () => {
    expect(app).toContain("<PageCache render={drawPage} />");
    expect(cache).toContain("const PageView = memo(");
  });
  it("counts only the pages against the memory limit inside the client", () => {
    expect(cache).toContain("pagesMemoryMb");
  });
});
