// TEST ONLY: the client's own fonts (Beaufort for LoL, Spiegel), so the layout can be
// matched to the client pixel for pixel. They are unpacked from the local client install
// into the git-ignored `dev-fonts/` folder and loaded by the dev app only: the release
// bundle never contains or references them. Remove this file (and the two families in
// tailwind.config.js) when the final fonts are chosen.

const FACES: [family: string, weight: number, style: "normal" | "italic", file: string][] = [
  // Same weights as the client's own fonts.css.
  ["LoL Body", 400, "normal", "Spiegel-Regular"],
  ["LoL Body", 700, "normal", "Spiegel-SemiBold"],
  ["LoL Body", 900, "normal", "Spiegel-Bold"],
  ["LoL Body", 400, "italic", "Spiegel-RegularItalic"],
  ["LoL Body", 700, "italic", "Spiegel-SemiBoldItalic"],
  ["LoL Body", 900, "italic", "Spiegel-BoldItalic"],
  ["LoL Display", 300, "normal", "BeaufortforLOL-Light"],
  ["LoL Display", 400, "normal", "BeaufortforLOL-Regular"],
  ["LoL Display", 500, "normal", "BeaufortforLOL-Medium"],
  ["LoL Display", 700, "normal", "BeaufortforLOL-Bold"],
  ["LoL Display", 900, "normal", "BeaufortforLOL-Heavy"],
  ["LoL Display", 300, "italic", "BeaufortforLOL-LightItalic"],
  ["LoL Display", 400, "italic", "BeaufortforLOL-Italic"],
  ["LoL Display", 500, "italic", "BeaufortforLOL-MediumItalic"],
  ["LoL Display", 700, "italic", "BeaufortforLOL-BoldItalic"],
  ["LoL Display", 900, "italic", "BeaufortforLOL-HeavyItalic"],
];

export function loadDevFonts() {
  // Through the FontFace API, not a <style> tag: Tauri adds a nonce to the page's CSP, so
  // inline style elements are refused; fonts only need font-src ('self').
  for (const [family, weight, style, file] of FACES) {
    const face = new FontFace(family, `url("/dev-fonts/${file}.otf") format("opentype")`, { weight: String(weight), style });
    document.fonts.add(face);
    face.load().catch((e) => console.warn("dev font", file, e));
  }
}
