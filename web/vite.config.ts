import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// GitHub Pages: https://<vartotojas>.github.io/<repo>/  -> BASE_PATH=/<repo>/
const base = process.env.BASE_PATH || "/";

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/apple-touch-icon.png", "icons/favicon.svg"],
      manifest: {
        name: "Eurolygos Fantasy padėjėjas",
        short_name: "EL Fantasy",
        description: "Eurolygos Fantasy Challenge prognozės, penketas, kapitonas ir mainai",
        lang: "lt",
        start_url: base,
        scope: base,
        display: "standalone",
        orientation: "portrait",
        background_color: "#0d1117",
        theme_color: "#0d1117",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "index.html",
        runtimeCaching: [
          {
            // Duomenys: pirmiausia tinklas (šviežia), be ryšio – paskutinė turima versija.
            urlPattern: ({ url }) => url.pathname.includes("/data/") && url.pathname.endsWith(".json"),
            handler: "NetworkFirst",
            options: {
              cacheName: "elf-data",
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 20 },
            },
          },
        ],
      },
    }),
  ],
  test: { environment: "node" },
});
