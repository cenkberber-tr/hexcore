// Image URLs from CommunityDragon (mirror of the client's own game-data plugin).
// Images are lazy-loaded by the <GameImage> component and cached by WebView2's HTTP cache.

const CDRAGON = "https://raw.communitydragon.org/latest";
const GAME_DATA = `${CDRAGON}/plugins/rcp-be-lol-game-data/global/default`;
const STATIC = `${CDRAGON}/plugins/rcp-fe-lol-static-assets/global/default`;

/**
 * The client's own essence and RP icons, everywhere an amount is shown: Blue Essence and RP from
 * its static assets (the top bar's), Orange Essence from the loot plugin's tray (the Loot bar's),
 * Mythic Essence the store's vector mark.
 */
export const ESSENCE_ICON = {
  blue: `${STATIC}/images/icon-be-150.png`,
  orange: `${CDRAGON}/plugins/rcp-fe-lol-loot/global/default/assets/tray_icons/currency_cosmetic.png`,
  mythic: `${STATIC}/images/currency/icons/mythic.svg`,
  rp: `${STATIC}/images/icon-rp-24.png`,
} as const;

/** The store's own pictures for these are bare file names it can't be asked for. */
export const BOOST_ICON = `${CDRAGON}/plugins/rcp-fe-lol-navigation/global/default/reward_ipboost_double.png`;
export const RUNE_PAGE_ICON = "https://d392eissrffsyf.cloudfront.net/en/live-banners/special/7RunePageBundle.jpg";

/** The essence icon for a loot currency id ("CURRENCY_champion" …), or null for anything else. */
export function essenceIconOf(lootId: string): string | null {
  if (lootId === "CURRENCY_champion") return ESSENCE_ICON.blue;
  if (lootId === "CURRENCY_cosmetic") return ESSENCE_ICON.orange;
  if (lootId === "CURRENCY_mythic") return ESSENCE_ICON.mythic;
  return null;
}

// The two images shown most often (grids of thousands) come from CommunityDragon's
// CDN routes: same files, but cached at the edge, so they stay fast when the raw
// mirror is slow or erroring (seen 2026-11-26: raw took 25-60 s per image or
// returned 520/522, cdn answered in 0.3 s).

const CDN = "https://cdn.communitydragon.org/latest";

export const profileIconUrl = (id: number) => `${CDN}/profile-icon/${id}`;

export const championIconUrl = (id: number) => `${CDN}/champion/${id}/square`;

/** Map a client-local `/lol-game-data/assets/...` path to its CommunityDragon mirror. */
export function lcuAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const prefix = "/lol-game-data/assets/";
  if (path.startsWith(prefix)) return `${GAME_DATA}/${path.slice(prefix.length).toLowerCase()}`;
  // Loot plugin assets, e.g. /fe/lol-loot/assets/loot_item_icons/currency_champion.png
  const fe = path.match(/^\/fe\/([a-z0-9-]+)\/(.+)$/i);
  if (fe) return `${CDRAGON}/plugins/rcp-fe-${fe[1]}/global/default/${fe[2]!.toLowerCase()}`;
  return null;
}

/**
 * Where a picture's address above is in the client's own files, through Hexcore's loopback server
 * (bridge.rs `client_picture`): the game data's jpg and png, champion and profile icons. Null for the
 * rest: the client hasn't its interface art there, and splashes still come from CommunityDragon.
 */
export function clientCopyUrl(src: string): string | null {
  let name: string | undefined;
  if (src.startsWith(`${GAME_DATA}/`)) name = src.slice(GAME_DATA.length + 1);
  else if (src.startsWith(`${CDN}/`)) {
    const icon = src.slice(CDN.length).match(/^\/(?:profile-icon\/(\d+)|champion\/(-?\d+)\/square)$/);
    name = icon?.[1] ? `v1/profile-icons/${icon[1]}.jpg` : icon?.[2] ? `v1/champion-icons/${icon[2]}.png` : undefined;
  }
  if (!name || !/^[\w\-./]+\.(?:jpe?g|png)$/.test(name) || /splash_(?:un)?centered|champion-splashes/.test(name)) return null;
  return `http://127.0.0.1:47311/client/${name}`;
}

/** Centered splash for a skin id (championId * 1000 + skin number); the client's profile backdrop too. */
export function skinSplashUrl(skinId: number): string {
  const champ = Math.floor(skinId / 1000);
  const num = skinId % 1000;
  return `https://cdn.communitydragon.org/latest/champion/${champ}/splash-art/centered/skin/${num}`;
}

/**
 * The centred splash of the skin a client path belongs to (".../skins/skin11/images/…",
 * "…/champion-splashes/uncentered/103/103001.jpg"), whichever cut of it the path names. A narrow card
 * shows the middle of its picture: on the whole splash the champion often stands beside it and came out cut in half.
 */
export function centeredSplashUrl(championId: number, path?: string | null): string {
  const folder = path?.match(/\/skins\/skin(\d+)\//i);
  const file = path?.match(/\/(\d+)\.\w+$/);
  const num = folder ? Number(folder[1]) : file && Math.floor(Number(file[1]) / 1000) === championId ? Number(file[1]) % 1000 : 0;
  return skinSplashUrl(championId * 1000 + num);
}

/** A skin's whole splash, not cropped around the champion: what the client's skin pages show. */
export function skinFullSplashUrl(skinId: number): string {
  return skinSplashUrl(skinId).replace("/centered/", "/");
}

/** The winged ranked crest drawn around the profile icon (e.g. diamond.png). */
/**
 * The winged ranked frame the client draws around the profile icon. The ring's
 * transparent centre is a circle at 50 % x / 60 % y, 33.3 % of the image width
 * across (measured on the 554×717 and 2296×2976 versions).
 */
/** Challenge art from the client's static assets, e.g. `challenges-shared/icon-capstone.svg`. */
export const challengeArtUrl = (path: string) => `${STATIC}/images/${path}`;

export const rankedWingsUrl = (tier: string) => `${STATIC}/images/ranked-emblem/wings/wings_${tier.toLowerCase()}.png`;
export const WINGS_GEOMETRY = { holeWidth: 0.333, centerY: 0.6, aspect: 554 / 717 } as const;
/** The wings without their glow: the client draws these under the looping "magic" video. */
export const rankedWingsPlateUrl = (tier: string) => `${STATIC}/images/ranked-emblem/wings/wings_${tier.toLowerCase()}_plate.png`;
/** The wings unfolding (a Lottie film), as the client shows them on a crest that has just come. */
export const rankedWingsUnfoldUrl = (tier: string) => `${STATIC}/lottie/ranked/ranked-wing-${tier.toLowerCase()}.json`;
/** The crest's looping glow and bottom gem (played with mix-blend-mode: screen). */
export const rankedWingsMagicUrl = (tier: string) => `${STATIC}/videos/ranked/emblem-wings-magic-${tier.toLowerCase()}.webm`;
/** The small plate holding the division (I–IV) on top of the crest; tiers with divisions only. */
export const rankedDivisionPlateUrl = (tier: string) =>
  ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"].includes(tier.toUpperCase())
    ? `${STATIC}/images/ranked-emblem/tier/${tier.toLowerCase()}-plate.png`
    : null;

/**
 * Level frame ("prestige crest"): 21 themes, unlocked at level 1, 30, 50 and
 * then every 25 levels up to 500. Level 58 → theme 3 matched the account's
 * selectedPrestigeCrest. These are the 2022 redesigns (Piltover … Eternus);
 * the 512×512 image has a round hole 37.1 % of its width across, centred at
 * 50 % x / 46.6 % y (measured on themes 1, 3, 10 and 21).
 */
export function levelFrameTheme(level: number): number {
  if (level < 30) return 1;
  if (level < 50) return 2;
  return Math.min(21, Math.floor((level - 50) / 25) + 3);
}
export const levelFrameUrl = (level: number) =>
  `${STATIC}/images/uikit/themed-borders/theme-${levelFrameTheme(level)}-border.png`;
export const LEVEL_FRAME = { hole: 0.371, centerY: 0.466 } as const;
/** A level frame by its theme number (regalia's selectedPrestigeCrest). */
export const levelFrameThemeUrl = (theme: number) => `${STATIC}/images/uikit/themed-borders/theme-${Math.max(1, Math.min(21, theme))}-border.png`;

export const rankEmblemUrl = (tier: string) =>
  `${STATIC}/images/ranked-emblem/emblem-${tier.toLowerCase()}.png`;

export const rankMiniCrestUrl = (tier: string) =>
  `${STATIC}/images/ranked-mini-crests/${tier.toLowerCase()}.svg`;
