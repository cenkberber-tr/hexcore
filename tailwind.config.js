/** @type {import('tailwindcss').Config} */
// Palette follows the League client (Hextech) colour system, with surface tones
// taken from the LeagueAccounts "league" theme.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        hex: {
          black: "#010a13", // deepest client background
          bg: "#060e17",
          bg2: "#091722",
          panel: "#0b1924",
          raised: "#0f1f2b",
          line: "#233039",
          line2: "#3b4547",
        },
        gold: {
          1: "#f0e6d2", // primary text
          2: "#c8aa6e", // accent
          3: "#c89b3c",
          4: "#785a28",
          5: "#463714",
          6: "#32281e",
        },
        teal: {
          1: "#cdfafa",
          2: "#0ac8b9",
          3: "#0397ab",
          4: "#005a82",
          5: "#0a323c",
          soft: "#59c8c5",
        },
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
        // Headings: clean geometric sans that stays legible in Turkish caps (İ, Ş, Ğ).
        // TEST ONLY: "LoL Display" / "LoL Body" are the client's fonts, loaded by the dev app
        // from dev-fonts/ (src/devFonts.ts); elsewhere they are missing and the next font is used.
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
