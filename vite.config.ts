/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // percorso relativo: funziona sia in locale sia sotto una sottocartella (GitHub Pages)
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { host: true, port: 5173 },
  // MapLibre 6 carica il worker ESM con un URL relativo al modulo: il pre-bundling di Vite lo romperebbe
  optimizeDeps: { exclude: ["maplibre-gl"] },
  build: { chunkSizeWarningLimit: 1600 },
  worker: { format: "es" },
  test: { include: ["tests/unit/**/*.test.ts"] },
});
