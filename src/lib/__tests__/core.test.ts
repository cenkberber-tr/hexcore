import { beforeEach, describe, expect, it } from "vitest";
import { t } from "@/i18n";
import tr from "@/i18n/tr.json";
import { useSettings } from "@/stores/settings";
import { duration, formatRank, isRanked, kda, winRate } from "@/lib/format";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { buildLinks, MULTI_SEARCH_SITES, multiSearchUrl, opggProfile, profileLinks, toMultiSearchSite, uggProfile } from "@/lib/external";
import { stripTags } from "@/lib/ddragon";
import { isPreset } from "@/stores/presets";

const setLang = (language: "en" | "tr") => useSettings.setState({ language });

describe("i18n", () => {
  beforeEach(() => setLang("en"));

  it("returns the English key unchanged", () => {
    expect(t("Profile Studio")).toBe("Profile Studio");
  });

  it("translates to Turkish", () => {
    setLang("tr");
    expect(t("Profile Studio")).toBe("Profil Stüdyosu");
  });

  it("interpolates variables in both languages", () => {
    expect(t("Level {n}", { n: 660 })).toBe("Level 660");
    setLang("tr");
    expect(t("Level {n}", { n: 660 })).toBe("660. Seviye");
  });

  it("falls back to English for unknown keys", () => {
    setLang("tr");
    expect(t("not a real key")).toBe("not a real key");
  });

  it("keeps every placeholder in Turkish translations", () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
    for (const [en, trText] of Object.entries(tr as Record<string, string>)) {
      expect(placeholders(trText), en).toBe(placeholders(en));
    }
  });
});

describe("format", () => {
  beforeEach(() => setLang("en"));

  it("formats ranks", () => {
    expect(formatRank("GOLD", "II")).toBe("Gold II");
    expect(formatRank("MASTER", "I")).toBe("Master");
    expect(formatRank("", "NA")).toBe("Unranked");
    expect(isRanked("NONE")).toBe(false);
    setLang("tr");
    expect(formatRank("DIAMOND", "II")).toBe("Elmas II");
  });

  it("computes KDA and win rate", () => {
    expect(kda(10, 2, 6)).toBe("8.00");
    expect(kda(3, 0, 4)).toBe("Perfect");
    expect(winRate(3, 1)).toBe("75%");
    expect(winRate(0, 0)).toBe("—");
  });

  it("formats durations", () => {
    expect(duration(1001)).toBe("16:41");
    expect(duration(65)).toBe("1:05");
  });
});

describe("assets", () => {
  it("maps client game-data paths to CommunityDragon", () => {
    expect(lcuAssetUrl("/lol-game-data/assets/ASSETS/Characters/Annie/Skins/Skin01/Images/annie_splash_tile_1.jpg")).toBe(
      "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/characters/annie/skins/skin01/images/annie_splash_tile_1.jpg",
    );
  });

  it("maps loot plugin paths", () => {
    expect(lcuAssetUrl("/fe/lol-loot/assets/loot_item_icons/currency_champion.png")).toBe(
      "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default/assets/loot_item_icons/currency_champion.png",
    );
  });

  it("rejects unknown paths", () => {
    expect(lcuAssetUrl("https://evil.example/x.png")).toBeNull();
    expect(lcuAssetUrl(null)).toBeNull();
  });

  it("splits skin ids into champion and skin number", () => {
    expect(skinSplashUrl(10033)).toBe("https://cdn.communitydragon.org/latest/champion/10/splash-art/centered/skin/33");
  });
});

describe("external links", () => {
  it("builds OP.GG and U.GG profile URLs with an encoded Riot ID", () => {
    expect(opggProfile("TR", "Some Name", "TR1")).toBe("https://op.gg/lol/summoners/tr/Some%20Name-TR1");
    expect(opggProfile("XX", "a", "b")).toBeNull();
    expect(uggProfile("EUW1", "ä/b", "x")).toBe("https://u.gg/lol/profile/euw1/%C3%A4%2Fb-x/overview");
  });

  it("offers every site that can place the player, in one order", () => {
    const links = profileLinks({ region: "TR", platformId: "TR1", gameName: "A B", tagLine: "TR1" });
    expect(links.map((l) => l.id)).toEqual(["opgg", "ugg", "log", "dpm", "deeplol"]);
    expect(links.find((l) => l.id === "deeplol")?.url).toBe("https://www.deeplol.gg/summoner/tr/A%20B-TR1");
    // Without a known region only DPM (which reads it from the Riot ID) is left.
    expect(profileLinks({ gameName: "A", tagLine: "B" }).map((l) => l.id)).toEqual(["dpm"]);
  });

  it("links every site's build guide for a champion", () => {
    const links = buildLinks({ alias: "MonkeyKing" });
    expect(links).toHaveLength(5);
    expect(links.find((l) => l.id === "opgg")?.url).toBe("https://op.gg/lol/champions/monkeyking/build");
    expect(links.find((l) => l.id === "dpm")?.url).toBe("https://dpm.lol/champions/MonkeyKing/build");
  });

  it("multi-searches only on sites that take names in the URL", () => {
    expect(MULTI_SEARCH_SITES.map((s) => s.id)).toEqual(["opgg", "ugg"]);
    expect(toMultiSearchSite("porofessor")).toBe("opgg");
    expect(toMultiSearchSite("ugg")).toBe("ugg");
    expect(multiSearchUrl("opgg", { webRegion: "tr" }, [{ gameName: "A", tagLine: "1" }])).toBe("https://op.gg/lol/multisearch/tr?summoners=A%231");
    expect(multiSearchUrl("ugg", { webRegion: "tr" }, [{ gameName: "A", tagLine: "1" }])).toBeNull();
  });
});

describe("ddragon text", () => {
  it("strips markup and keeps line breaks", () => {
    expect(stripTags("Deals <magicDamage>80</magicDamage> damage.<br><br>Heals.")).toBe("Deals 80 damage.\n\nHeals.");
  });
});

describe("preset import validation", () => {
  it("accepts well-formed presets", () => {
    expect(isPreset({ name: "A", iconId: 1, backgroundSkinId: 1000 })).toBe(true);
    expect(isPreset({ name: "A", iconId: 1, backgroundSkinId: 1000, statusMessage: "hi" })).toBe(true);
  });

  it("rejects malformed input", () => {
    expect(isPreset(null)).toBe(false);
    expect(isPreset({ name: "A", iconId: "1", backgroundSkinId: 1000 })).toBe(false);
    expect(isPreset({ name: "A", iconId: 1.5, backgroundSkinId: 1000 })).toBe(false);
    expect(isPreset({ iconId: 1, backgroundSkinId: 1000 })).toBe(false);
    expect(isPreset({ name: "A", iconId: 1, backgroundSkinId: 1000, statusMessage: 5 })).toBe(false);
  });
});
