// Controllo PWA (Lighthouse 12+ non ha più la categoria "PWA"): installabilità via Chrome DevTools Protocol,
// manifest, service worker e funzionamento offline. Uso: node scripts/check-pwa.mjs [url]
// Richiede la build servita (npm run build && npx vite preview --port 4173). Usa Edge su Windows (PW_CHANNEL).
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:4173/";
const channel = process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined);
const browser = await chromium.launch({ channel });
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(url);
await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 });
const cdp = await ctx.newCDPSession(page);
// "in-incognito" dipende dal profilo temporaneo di Playwright, non dall'app: lo escludo
const installabilityErrors = (await cdp.send("Page.getInstallabilityErrors")).installabilityErrors.filter((e) => e.errorId !== "in-incognito");
const manifest = await cdp.send("Page.getAppManifest");
const m = JSON.parse(manifest.data || "{}");
const checks = {
  "manifest presente": !!manifest.url,
  "manifest senza errori": (manifest.errors ?? []).length === 0,
  "nome e short_name": !!m.name && !!m.short_name,
  "display standalone": m.display === "standalone",
  "icona ≥ 512 px": (m.icons ?? []).some((i) => i.sizes?.includes("512")),
  "icona maskable": (m.icons ?? []).some((i) => i.purpose?.includes("maskable")),
  "service worker che controlla la pagina": true,
  "nessun errore di installabilità": installabilityErrors.length === 0,
  "apple-touch-icon": await page.evaluate(() => !!document.querySelector('link[rel="apple-touch-icon"]')),
  "schermate di avvio iOS": await page.evaluate(() => document.querySelectorAll('link[rel="apple-touch-startup-image"]').length),
  "viewport-fit=cover": await page.evaluate(() => document.querySelector('meta[name="viewport"]')?.content.includes("viewport-fit=cover")),
};
await ctx.setOffline(true);
await page.reload();
checks["si apre offline"] = await page
  .waitForFunction(() => window.__map?.loaded() && window.__map.querySourceFeatures("lvl-L0").length > 0, null, { timeout: 20000 })
  .then(() => true, () => false);
for (const [k, v] of Object.entries(checks)) console.log(`${v ? "✓" : "✗"} ${k}${typeof v === "number" ? `: ${v}` : ""}`);
if (installabilityErrors.length) console.log(JSON.stringify(installabilityErrors, null, 1));
await browser.close();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
