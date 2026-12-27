import { describe, expect, it } from "vitest";
import { championIconUrl, clientCopyUrl, lcuAssetUrl, profileIconUrl, skinSplashUrl } from "@/lib/assets";

const OWN = "http://127.0.0.1:47311/client/";

describe("pictures from the client's own files", () => {
  it("finds icons and the game data's pictures", () => {
    expect(clientCopyUrl(championIconUrl(99))).toBe(`${OWN}v1/champion-icons/99.png`);
    expect(clientCopyUrl(profileIconUrl(29))).toBe(`${OWN}v1/profile-icons/29.jpg`);
    expect(clientCopyUrl(lcuAssetUrl("/lol-game-data/assets/ASSETS/Characters/Lux/lux_splash_tile_7.jpg")!)).toBe(`${OWN}assets/characters/lux/lux_splash_tile_7.jpg`);
  });
  it("leaves the rest where it is", () => {
    for (const src of [
      skinSplashUrl(99007),
      lcuAssetUrl("/lol-game-data/assets/ASSETS/Characters/Lux/Skins/Skin07/Images/lux_splash_uncentered_7.jpg")!,
      lcuAssetUrl("/lol-game-data/assets/v1/champion-splashes/99/99007.jpg")!,
      lcuAssetUrl("/lol-game-data/assets/ASSETS/a.webm")!,
      lcuAssetUrl("/fe/lol-loot/assets/a.png")!,
      "https://ddragon.leagueoflegends.com/cdn/img/champion/Lux.png",
    ])
      expect(clientCopyUrl(src), src).toBeNull();
  });
});
