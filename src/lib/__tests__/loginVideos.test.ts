import { describe, expect, it } from "vitest";
import { isSilent, siteVideos, youtubeId } from "../loginVideos";

const file = (n: number) => `https://cmsassets.rgpub.io/sanity/files/dsfx7636/news/${String(n).repeat(40)}.webm?accountingTag=LoL`;
const card = (n: number, title: string, more: object = {}) => ({
  title,
  imageMedia: { url: "https://cmsassets.rgpub.io/sanity/images/dsfx7636/news/x-1280x720.png?accountingTag=LoL" },
  videoMedia: { sources: [{ src: file(n) }] },
  action: { payload: { url: "https://www.youtube.com/watch?v=abc" } },
  ...more,
});
const champions = ["Shyvana", "Viego", "Ahri", "Vel'Koz", "Vi"];
const kinds = (cards: object[], section = "media") => siteVideos(cards, section, champions).map((v) => v.kind);

describe("the sound", () => {
  it("comes from the YouTube video a link leads to", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=T6O2SzonZy8&t=3")).toBe("T6O2SzonZy8");
    expect(youtubeId("https://youtu.be/T6O2SzonZy8")).toBe("T6O2SzonZy8");
    expect(youtubeId("https://lolincinemas.com/")).toBeNull();
    expect(youtubeId(null)).toBeNull();
  });
  it("is known to be missing from some", () => {
    expect(isSilent("d03fdfe8cd3772d1ec88d3fb3c0e34cf6347ce79")).toBe(true);
    expect(isSilent("f".repeat(40))).toBe(false);
  });
});

describe("siteVideos", () => {
  it("sorts them into kinds", () => {
    expect(kinds([card(1, "2026 Dünya Şampiyonası Şarkısı Müzik Klibi")])).toEqual(["worlds"]);
    expect(kinds([card(1, "T1, The Ascended: Worlds 2025 Skins Trailer")])).toEqual(["worlds"]);
    expect(kinds([card(1, "Shyvana, the Half-Dragon")])).toEqual(["champions"]);
    expect(kinds([card(1, "Vel'Koz's Return")])).toEqual(["champions"]);
    expect(kinds([card(1, "SALVATION: 2026 Season One Cinematic")])).toEqual(["cinematics"]);
    expect(kinds([card(1, "Final Week")], "esports")).toEqual(["worlds"]);
  });

  it("does not take a skin or a band for a champion's release", () => {
    expect(kinds([card(1, "Exalted Skin: Revenant Reign Viego"), card(2, "K/DA Ahri Unbound Mini Cinematic"), card(3, "Video")])).toEqual(["cinematics", "cinematics", "cinematics"]);
  });

  it("leaves out TFT, Classic and cards without a video", () => {
    expect(
      kinds([
        card(1, "Set Cinematic", { tags: [{ machineName: "teamfight_tactics_" }] }),
        card(2, "League Classic Cinematic"),
        card(3, "Arena", { tags: [{ machineName: "classic" }] }),
        card(4, "Only on YouTube", { videoMedia: undefined }),
      ]),
    ).toEqual([]);
  });

  it("takes files from Riot's CMS only, and makes site paths whole", () => {
    expect(kinds([card(1, "Elsewhere", { videoMedia: { sources: [{ src: "https://example.com/a.webm" }] } })])).toEqual([]);
    const [v] = siteVideos([card(1, "The Demon's Hand", { action: { payload: { url: "/en-us/news/game-updates/x" } } })], "game-updates", champions);
    expect(v?.link).toBe("https://www.leagueoflegends.com/en-us/news/game-updates/x");
  });
});
