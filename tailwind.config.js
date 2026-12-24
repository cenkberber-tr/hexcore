/** @type {import('tailwindcss').Config} */
// Palette follows the League client (Hextech) colour system, with surface tones
// taken from the LeagueAccounts "league" theme.
const tones = (names) => Object.fromEntries(names.map((n) => [n, `rgb(var(--${n}) / <alpha-value>)`]));

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // The gold, teal and dark tones are variables (src/index.css), so a theme can move them (src/lib/themes.ts).
      colors: {
        ...tones(["hex-black", "hex-bg", "hex-bg2", "hex-panel", "hex-raised", "hex-line", "hex-line2"]),
        // gold-1 primary text, gold-2 accent, gold-soft the client's nav text.
        ...tones(["gold-1", "gold-2", "gold-3", "gold-4", "gold-5", "gold-6", "gold-soft"]),
        ...tones(["teal-1", "teal-2", "teal-3", "teal-4", "teal-5", "teal-soft", "smoke"]),
        grey: {
          1: "#a09b8c",
          2: "#5b5a56",
          3: "#3c3c41",
          4: "#1e2328",
          muted: "#a1afb4",
          faint: "#7c8d98",
        },
        win: "#0acbe6",
        loss: "#e84057",
      },
      fontFamily: {
        // "LoL Display" / "LoL Body" are loaded from CommunityDragon (src/clientFonts.ts),
        // with bundled Montserrat / Source Sans 3 as offline fallbacks.
        display: ['"LoL Display"', "Montserrat", "Segoe UI", "sans-serif"],
        body: ['"LoL Body"', '"Source Sans 3"', "Segoe UI", "sans-serif"],
        mono: ['"Cascadia Mono"', "Consolas", "monospace"],
      },
      letterSpacing: { client: "0.075em" },
      borderRadius: { none: "0" },
      keyframes: {
        pulseGold: { "0%,100%": { opacity: "0.55" }, "50%": { opacity: "1" } },
        spin360: { to: { transform: "rotate(360deg)" } },
        pageIn: { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        pageFade: { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: {
        "pulse-gold": "pulseGold 1.8s ease-in-out infinite",
        "spin-slow": "spin360 1.4s linear infinite",
        "page-in": "pageIn 0.22s cubic-bezier(0.22, 1, 0.36, 1)",
        "page-fade": "pageFade 0.22s cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};
