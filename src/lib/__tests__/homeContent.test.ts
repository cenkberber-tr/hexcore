// The LoL home pages as the client sends them (shapes from 26.24).
import { describe, expect, it } from "vitest";
import { hasEnded, isEnding, toHomePage } from "@/lib/homeContent";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-19T12:00:00Z");
const at = (ms: number) => new Date(NOW + ms).toISOString();

describe("when a home page ends", () => {
  it("drops ended pages and marks those ending within two days", () => {
    expect(hasEnded(at(-1), NOW)).toBe(true);
    expect(isEnding(at(-1), NOW)).toBe(false);
    expect(isEnding(at(2 * DAY), NOW)).toBe(true);
    expect(isEnding(at(2 * DAY + 1), NOW)).toBe(false);
  });
  it("keeps pages without an end", () => {
    expect(hasEnded(undefined, NOW)).toBe(false);
    expect(isEnding(undefined, NOW)).toBe(false);
  });
});

const card = (title: string) => ({ title, action: { type: "lc_clash" }, media: { url: "https://x/card.webp" } });
const masthead = (templateType: string) => ({
  type: "leagueClientMastheadContentBlock",
  templateType,
  header: { subtitle: "ARAM Cup: <br>19-20 December", media: { url: "https://x/logo.webp" }, description: { body: "Win  a cup" } },
});
const groups = { type: "leagueClientTabContent", leagueClientTabContentGroups: [{ tabLabel: "Schedule", ctas: [card("Upcoming")] }, { tabLabel: "Rewards", ctas: [] }] };

describe("toHomePage", () => {
  it("reads the title picture, the subtitle's lines and the picture cards", () => {
    const page = toHomePage({ blades: [masthead("default"), groups] });
    expect(page.titleImage).toBe("https://x/logo.webp");
    expect(page.subtitle).toBe("ARAM Cup:\n19-20 December");
    expect(page.description).toBe("Win a cup");
    expect(page.cardGroups).toEqual([{ label: "Schedule", cards: [card("Upcoming")] }]);
  });
  it("keeps ranked's rewards and wide banners apart from the cards", () => {
    const page = toHomePage({ blades: [masthead("ranked"), { ...groups, leagueClientTabContentGroups: [{ tabLabel: "Rewards", ctas: [], hasCampaignTracker: true, campaignTracker: { campaignId: "S3_Ranked" } }, ...groups.leagueClientTabContentGroups] } as never] });
    expect(page.cardGroups).toEqual([]);
    expect(page.ranked).toEqual({ series: "S3_Ranked", banners: [card("Upcoming")] });
    expect(toHomePage({ blades: [masthead("default"), groups] }).ranked).toBeNull();
  });
  it("uses a skin's own picture when the page has one", () => {
    const skin = (itemId: string, media?: object) => ({ mediaGalleryItemID: itemId, header: { title: "*A", links: [{ title: "*A", media, action: { type: "lc_store_paw", payload: { inventoryType: "CHAMPION_SKIN", itemId } } }] } });
    const page = toHomePage({ blades: [{ type: "mediaGallery", items: [skin("13013", { url: "https://x/ryze.jpg" }), skin("55006")] } as never] });
    expect(page.skins).toEqual([
      { id: 13013, fallbackName: "A", picture: "https://x/ryze.jpg" },
      { id: 55006, fallbackName: "A", picture: null },
    ]);
  });
});
