// 4K splash art from Nerfplz (fan site), for the champion card's HD button.
// Riot's own sources stop at 1280×720; Nerfplz has 3840×2160 versions of most
// skins (1,796 of 2,179 on 2026-11-29) at
//   https://skins.nerfplz.com/hd/{skinId}/{english-skin-name}-3840x2160.jpg
// The file name is built from the English skin name; their pages are never
// read (their terms forbid scraping and bulk downloads). Only the image the
// user asked for is loaded, at most a few tries per skin, and the answer is
// remembered: a found URL for good, "none" for a week (Nerfplz adds art).
// The browser keeps the image itself: it's served as immutable for a year.
import { openUrl } from "@tauri-apps/plugin-opener";
import { loadGameData } from "./gameData";

const HOST = "https://skins.nerfplz.com/hd";
const SITE = "https://www.nerfplz.com/lol-splash-art";

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/** "Blood Knight Hecarim" → "blood-knight-hecarim", "PROJECT: Sivir" → "project-sivir". */
const slug = (s: string, amp = "and", apostrophe = "") =>
  fold(s)
    .replace(/['’]/g, apostrophe)
    .replace(/\./g, "")
    .replace(/&/g, amp)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** File names to try, most likely first (names with "&" or an apostrophe have a couple of spellings). */
export function candidates(skinId: number, englishName: string): string[] {
  const names = new Set([slug(englishName), slug(englishName, ""), slug(englishName, "and", "-")]);
  return [...names].map((n) => `${HOST}/${skinId}/${n}-3840x2160.jpg`);
}

/** Opens Nerfplz's splash page for a champion (the credit link), named by its English base skin. */
export async function openCredit(championKey: number) {
  const name = (await englishNames())[championKey * 1000]?.name;
  await openUrl(name ? `${SITE}/${slug(name)}/` : `${SITE}/`);
}

const STORE = "hexcore.hd-splash.v1";
const MISS_TTL = 7 * 24 * 3600_000;
/** skinId → 4K URL, or "none:<time>" when Nerfplz had none at that time. */
function remembered(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
function remember(skinId: number, url: string) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...remembered(), [skinId]: url }));
  } catch {
    /* private mode / full storage: just ask again next time */
  }
}

/** Resolves once the image is loaded (true) or fails (false). */
function loads(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

const englishNames = () => loadGameData<Record<string, { id: number; name: string }>>("skins.json", "en");

/** The loaded 4K image's URL for a skin, or null when Nerfplz has none. */
export async function findHdSplash(skinId: number): Promise<string | null> {
  const known = remembered()[skinId];
  if (known?.startsWith("none:")) {
    if (Date.now() - Number(known.slice(5)) < MISS_TTL) return null;
  } else if (known && (await loads(known))) {
    return known;
  }
  const name = (await englishNames())[skinId]?.name;
  if (!name) return null;
  for (const url of candidates(skinId, name)) {
    if (await loads(url)) {
      remember(skinId, url);
      return url;
    }
  }
  remember(skinId, `none:${Date.now()}`);
  return null;
}
