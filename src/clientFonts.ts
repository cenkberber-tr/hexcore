// The League client's own fonts (Beaufort for LoL and Spiegel), loaded from CommunityDragon's
// rcp-fe-lol-typekit mirror in both development and release builds. Bundled Montserrat and
// Source Sans 3 remain as automatic offline fallbacks in tailwind.config.js.

const FONT_ROOT = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-typekit/global/default/fonts";

const FACES: [family: string, weight: number, style: "normal" | "italic", path: string][] = [
  // Same weights and styles as the client's fonts.css.
  ["LoL Body", 400, "normal", "spiegel/spiegel-regular.otf"],
  ["LoL Body", 700, "normal", "spiegel/spiegel-semibold.otf"],
  ["LoL Body", 900, "normal", "spiegel/spiegel-bold.otf"],
  ["LoL Body", 400, "italic", "spiegel/spiegel-regularitalic.otf"],
  ["LoL Body", 700, "italic", "spiegel/spiegel-semibolditalic.otf"],
  ["LoL Body", 900, "italic", "spiegel/spiegel-bolditalic.otf"],
  ["LoL Display", 300, "normal", "beaufort/beaufortforlol-light.otf"],
  ["LoL Display", 400, "normal", "beaufort/beaufortforlol-regular.otf"],
  ["LoL Display", 500, "normal", "beaufort/beaufortforlol-medium.otf"],
  ["LoL Display", 700, "normal", "beaufort/beaufortforlol-bold.otf"],
  ["LoL Display", 900, "normal", "beaufort/beaufortforlol-heavy.otf"],
  ["LoL Display", 300, "italic", "beaufort/beaufortforlol-lightitalic.otf"],
  ["LoL Display", 400, "italic", "beaufort/beaufortforlol-italic.otf"],
  ["LoL Display", 500, "italic", "beaufort/beaufortforlol-mediumitalic.otf"],
  ["LoL Display", 700, "italic", "beaufort/beaufortforlol-bolditalic.otf"],
  ["LoL Display", 900, "italic", "beaufort/beaufortforlol-heavyitalic.otf"],
];

export function loadClientFonts() {
  if (typeof FontFace === "undefined" || typeof document === "undefined") return;
  // Through the FontFace API (not an inline <style> tag, which Tauri's CSP blocks).
  for (const [family, weight, style, path] of FACES) {
    const face = new FontFace(family, `url("${FONT_ROOT}/${path}") format("opentype")`, {
      weight: String(weight),
      style,
      display: "swap",
    });
    document.fonts.add(face);
    void face.load().catch(() => undefined);
  }
}
