/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // percorso relativo: funziona sia in locale sia sotto una sottocartella (GitHub Pages)
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false, // registrazione in src/pwa.ts (stato mostrato nell'app)
      includeAssets: ["icons/*.png", "icons/favicon.svg", "splash/*.png"],
      manifest: {
        id: "./",
        name: "Bologna Central Navigator",
        short_name: "BO Centrale",
        description: "Mappa indoor offline della stazione di Bologna Centrale: binari, servizi, percorsi anche senza scale.",
        lang: "it",
        dir: "ltr",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "portrait",
        theme_color: "#0b4ea2",
        background_color: "#eceef1",
        categories: ["navigation", "travel", "utilities"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // precache: app, worker MapLibre, font, dati della stazione (circa 5 MB in tutto)
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,json,geojson}", "data/photos/*-t.jpg"],
        // + miniature delle foto (circa 2 MB); le foto grandi vanno nella cache "foto" quando si aprono
        // o con il tasto "Salva le foto" in Dati e fonti
        globIgnores: ["splash/**"], // le schermate di avvio servono solo all'installazione su iOS
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/data\/photos\/\d+\.jpg$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "foto", expiration: { maxEntries: 200 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { host: true, port: 5173 },
  // MapLibre 6 carica il worker ESM con un URL relativo al modulo: il pre-bundling di Vite lo romperebbe
  optimizeDeps: { exclude: ["maplibre-gl"] },
  build: { chunkSizeWarningLimit: 1600 },
  worker: { format: "es" },
  test: { include: ["tests/unit/**/*.test.ts"] },
});
