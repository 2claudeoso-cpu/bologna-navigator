import { defineConfig } from "@playwright/test";

/**
 * Test end-to-end sulla build di produzione (service worker attivo).
 * Viewport iPhone 15 Pro: 393×852, DPR 3, touch. Il motore è Chromium/Edge: Playwright su
 * Windows non esegue WebKit iOS, quindi il comportamento specifico di Safari va provato sul telefono.
 * Su questo PC il Chromium scaricato da Playwright non si avvia: di default si usa Edge (PW_CHANNEL).
 */
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);
const iphone = {
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  locale: "it-IT",
  channel,
  serviceWorkers: "allow" as const,
};

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:4173/", trace: "retain-on-failure" },
  projects: [
    { name: "iphone-chiaro", use: { ...iphone, colorScheme: "light" } },
    { name: "iphone-scuro", use: { ...iphone, colorScheme: "dark" } },
  ],
  webServer: {
    command: "npm run build && npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173/",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
