// The client's own interface pictures (frames, buttons, icons) in the theme's colours. They come
// from another site as finished pictures, so they can't be coloured like our own parts; one filter
// over them turns their gold into the theme's accent and their blue-green into its second colour.
// Greys, reds and greens stay.
//
// It lies on every picture of the client's interface plugins ("rcp-fe-lol-…") that stands alone: an
// <img>, a <video>, or an empty box with one behind it; and on the game modes' icons. A new one follows by itself. By hand: the
// class `theme-art` for a picture this doesn't find (from elsewhere, or behind other things), and
// `own-art` for one that must keep its colours. Both do nothing in the original theme.
import { DEFAULT_THEME, movedTones, themeOf, type Rgb } from "@/lib/themes";

type Matrix = [Rgb, Rgb, Rgb];

const cross = (a: Rgb, b: Rgb): Rgb => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const GREY: Rgb = [1, 1, 1];
/** How much of a tone's distance from the main hue is kept, as for the tones themselves (`movedTones`). */
const OFF_HUE = 0.3;

/**
 * Greys stay, `from` becomes `to`, and what lies between follows: a pale gold becomes a pale accent.
 * Rows of the matrix, for colours of 0 to 1.
 */
export function recolour(from: Rgb, to: Rgb): Matrix {
  // The third direction: the hue turned a quarter.
  const side = cross(GREY, from);
  const turned = cross(GREY, to).map((v) => v * OFF_HUE) as Rgb;
  // The matrix that takes [grey, from, side] apart, times where each goes.
  const det = GREY.reduce((sum, v, i) => sum + v * cross(from, side)[i]!, 0);
  const parts = [cross(from, side), cross(side, GREY), cross(GREY, from)].map((r) => r.map((v) => v / det)) as Matrix;
  return [0, 1, 2].map((row) => [0, 1, 2].map((col) => GREY[row]! * parts[0]![col]! + to[row]! * parts[1]![col]! + turned[row]! * parts[2]![col]!)) as Matrix;
}

/** A colour matrix of a filter: the new colour, fully opaque. */
const colourRows = (m: Matrix) => `${m.map((r) => `${r.map((v) => v.toFixed(4)).join(" ")} 0 0`).join(" ")} 0 0 0 0 1`;
/** One that keeps only how much of `r g b` a pixel has, as its opacity: nothing up to a small amount, then quickly all. */
const maskRows = (r: number, g: number, b: number) => `0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${[r, g, b].map((v) => v * 20).join(" ")} 0 -0.3`;

/** The filter's inside, or null for the original's colours. */
export function artFilter(choice: string): string | null {
  if (themeOf(choice).id === DEFAULT_THEME) return null;
  const { gold, teal } = movedTones(choice);
  const unit = (c: Rgb) => c.map((v) => v / 255) as Rgb;
  const step = (id: string, tone: { from: Rgb; to: Rgb }, one: string, two: string, under: string) => `
    <feColorMatrix in="SourceGraphic" values="${colourRows(recolour(unit(tone.from), unit(tone.to)))}" result="${id}"/>
    <feColorMatrix in="SourceGraphic" values="${one}" result="${id}1"/>
    <feColorMatrix in="SourceGraphic" values="${two}" result="${id}2"/>
    <feComposite in="${id}" in2="${id}1" operator="in"/><feComposite in2="${id}2" operator="in"/>
    <feComposite in2="${under}" operator="atop" result="${id}Done"/>`;
  // Gold: more red and green than blue (a red has less green). Blue-green: more green than red, and
  // blue close behind it (a green has much less).
  return step("gold", gold, maskRows(1, 0, -1), maskRows(0, 1, -1), "SourceGraphic") + step("teal", teal, maskRows(-1, 1, 0), maskRows(0, -0.7, 1), "goldDone");
}

/**
 * Pictures whose gold means something, by a part of their address: ranks, currencies, mastery, honor,
 * rarities, rewards, artwork. Not a word of the site's own address or of a style ("dragon", "background").
 */
const OWN_COLOURS = [
  "ranked-emblem", "ranked-mini-crests", "videos/ranked/", "division_icon", "themed-borders", "emblem_level", "mastery-", "champion-mastery/", "honor", "trophies", "grade-",
  "crystal_", "crystal-levels", "icon-token", "challenge-", "vgn_",
  "currency", "icon-rp", "icon-be", "mythic", "spark", "essence", "tray_icons", "item_icons", "category_icons", "chest", "material_", "reward_ipboost", "rewardicons",
  "gems/", "rarity", "tooltips/", "borders/", "finisher", "icon-legacy", "sale", "chroma-icon", "icon-chroma",
  "perks/images/construct", "inventory_card", "precision/", "domination/", "sorcery/", "inspiration/", "resolve/", "spells/spells_", "poro", "background.", "backgrounds/", "/background/", "match-history/global/default/map", "minion-", "-dragons", "grub", "subteams", "nexus", "sanctum",
  "position-assignment-intro/", "lol-loot/global/default/assets/videos", "reroll_crafter/",
];

/** Where the filter lies; Tailwind's own filters (brightness, grey…) go on working on top of it. */
function artRule(): string {
  const not = (attr: string) => `:not(.own-art, ${OWN_COLOURS.map((part) => `[${attr}*="${part}" i]`).join(", ")})`;
  const ours = ["blur", "brightness", "contrast", "grayscale", "hue-rotate", "invert", "saturate", "sepia", "drop-shadow"].map((f) => `var(--tw-${f})`).join(" ");
  return `.theme-art, .nav-tab::before, :is(img, video):is([src*="game-select-icon"], [src*="/icon-empty"]), :is(img, video)[src*="/rcp-fe-lol-"]${not("src")}, :empty[style*="/rcp-fe-lol-"]:not([style*="mask"])${not("style")} { filter: url(#theme-art) ${ours}; }`;
}

/** The rule's stylesheet. Made in script: a `<style>` put on the page is blocked by the release build's CSP. */
let sheet: CSSStyleSheet | null = null;

/** Puts the theme's filter on the page, and the rule that says where it lies. */
export function applyArtFilter(choice: string) {
  const inside = artFilter(choice);
  let box = document.getElementById("theme-art-box");
  const others = document.adoptedStyleSheets.filter((s) => s !== sheet);
  if (!inside) {
    document.adoptedStyleSheets = others;
    return box?.remove();
  }
  if (!box) {
    box = document.createElement("div");
    box.id = "theme-art-box";
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    document.body.append(box);
  }
  box.innerHTML = `<svg width="0" height="0"><filter id="theme-art" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">${inside}</filter></svg>`;
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(artRule());
  }
  document.adoptedStyleSheets = [...others, sheet];
}
