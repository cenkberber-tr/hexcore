import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// Tauri expects a fixed port and no screen clearing so Rust errors stay visible.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/setup/**", "**/release/**", "**/dev-fonts/**"] },
    // Browser preview only: patch notes pages, which the app reads through Rust (fetch_news_page).
    proxy: { "/__lolnews": { target: "https://www.leagueoflegends.com", changeOrigin: true, rewrite: (p) => p.replace(/^\/__lolnews/, "") } },
  },
  build: { target: "es2021", sourcemap: false, chunkSizeWarningLimit: 800 },
  // The stylesheet as it is, for the test of the theme's tones; others stay empty.
  test: { css: { include: [/src\/index\.css/] } },
});
