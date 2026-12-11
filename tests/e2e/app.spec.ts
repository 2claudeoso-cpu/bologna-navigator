import { expect, test, type Page } from "@playwright/test";

const SHOTS = "docs/screenshots/e2e";

async function mapReady(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as unknown as { __map?: { loaded(): boolean; querySourceFeatures(s: string): unknown[] } }).__map;
    return !!m && m.loaded() && m.querySourceFeatures("lvl-L0").length > 0;
  }, null, { timeout: 30_000 });
  await page.waitForTimeout(600); // ultimi frame di rendering
}

async function shot(page: Page, name: string) {
  const scheme = test.info().project.name.replace("iphone-", "");
  await page.screenshot({ path: `${SHOTS}/${scheme}-${name}.png` });
}

const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name, exact: true });

async function planRoute(page: Page) {
  await tab(page, "Percorsi").click();
  const sec = page.locator('section[aria-label="Percorsi"]');
  await sec.getByLabel("Cerca la partenza").fill("ingresso principale");
  await sec.getByRole("button", { name: /Ingresso principale \(fabbricato viaggiatori\)/ }).first().click();
  await sec.getByLabel("Cerca l'arrivo").fill("18");
  await sec.getByRole("button", { name: /^Binario 18/ }).first().click();
  await expect(sec.getByRole("button", { name: "Avvia" })).toBeVisible();
  return sec;
}

test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await mapReady(page);
});

test("mappa iniziale: binari, selettore piano, attribuzione OSM", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Binario 10" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Piano binari/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("position-badge")).toContainText("non impostata");
  await expect(page.locator(".maplibregl-ctrl-attrib")).toContainText("OpenStreetMap");
  await shot(page, "01-mappa");
});

test("cambio piano: hall AV con area stimata dichiarata", async ({ page }) => {
  await page.getByRole("radio", { name: /Hall AV/ }).click();
  await expect(page.getByText("Area tratteggiata: ingombro stimato, non mappato")).toBeVisible();
  await shot(page, "02-hall-av");
});

test("scheda di un ascensore con stati e fonti", async ({ page }) => {
  await page.getByRole("button", { name: "Ascensore n.3 (binari 7/6)" }).click();
  const sheet = page.getByTestId("poi-sheet");
  await expect(sheet).toContainText("Ufficiale");
  await expect(sheet).toContainText("Da mappa");
  await expect(sheet).toContainText("Grandi Stazioni");
  await shot(page, "03-scheda-ascensore");
});

test("ricerca: 4 → tre binari con avviso; 14 e 22 non esistono; sinonimi", async ({ page }) => {
  await tab(page, "Cerca").click();
  const input = page.getByLabel("Cerca nella stazione");
  await input.fill("4");
  const sec = page.locator('section[aria-label="Cerca"]');
  await expect(sec.getByRole("alert")).toContainText("binari diversi");
  for (const n of ["Binario 4", "Binario 4 Ovest", "Binario 4 Est"]) await expect(sec.getByRole("button", { name: new RegExp(`^${n} Binario`) })).toBeVisible();
  await shot(page, "04-cerca-4");
  await input.fill("14");
  await expect(sec.getByRole("alert")).toContainText("non esiste");
  await shot(page, "05-cerca-14");
  await input.fill("22");
  await expect(sec.getByRole("alert")).toContainText("20 al 27");
  await input.fill("wc");
  await expect(sec.getByRole("button", { name: /Servizi igienici/ }).first()).toBeVisible();
});

test("percorso Ingresso principale → Binario 18, con e senza scale", async ({ page }) => {
  const sec = await planRoute(page);
  await expect(sec).toContainText("cambi di piano");
  await shot(page, "06-percorso");
  await sec.getByRole("switch").check();
  await expect(sec.getByRole("button", { name: "Avvia" })).toBeVisible();
  await expect(sec.getByText(/ascensore n\.5/).first()).toBeVisible();
  await shot(page, "07-percorso-senza-scale");
});

test("modalità viaggio passo passo", async ({ page }) => {
  const sec = await planRoute(page);
  await sec.getByRole("button", { name: "Avvia" }).click();
  await expect(page.getByText(/Passo 1 di \d+/)).toBeVisible();
  await page.getByRole("button", { name: "Fatto, avanti" }).click();
  await expect(page.getByText(/Passo 2 di \d+/)).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "08-viaggio");
});

test("collegamenti tra piani e sezione verticale", async ({ page }) => {
  await expect(page.getByRole("button", { name: /^Scale.*scende a piano −1/ }).first()).toBeAttached();
  await page.getByRole("button", { name: /Sezione della stazione/ }).click();
  const sec = page.getByRole("region", { name: "Sezione della stazione" });
  await expect(sec).toContainText("Hall AV");
  await expect(sec).toContainText("da verificare");
  await sec.getByRole("button", { name: /Apri Hall AV/ }).click();
  await expect(page.getByRole("radio", { name: /Hall AV/ })).toHaveAttribute("aria-checked", "true");
  await shot(page, "09b-sezione");
});

test("vista 3D con piani impilati", async ({ page }) => {
  await page.getByRole("button", { name: "Passa alla vista 3D" }).click();
  await expect(page.getByText(/piani distanziati di \d+ m, non in scala/)).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, "09-3d");
});

test("preferiti, uso offline, dati e fonti", async ({ page }) => {
  await tab(page, "Preferiti").click();
  await expect(page.getByTestId("offline-card")).toBeVisible();
  await shot(page, "10-preferiti");
  await page.getByRole("button", { name: /Dati e fonti/ }).click();
  await expect(page.getByText("ODbL 1.0")).toBeVisible();
  await shot(page, "11-dati-fonti");
});

test("pannello posizione: manuale, QR e beacon dichiarati non disponibili", async ({ page }) => {
  await page.getByRole("button", { name: "Imposta la mia posizione" }).click();
  await expect(page.getByText("Web Bluetooth non è disponibile su Safari iOS", { exact: false })).toBeVisible();
  await shot(page, "12-posizione");
});

test("offline: dopo la prima visita app, mappa, ricerca e percorsi funzionano senza rete", async ({ page, context }) => {
  test.skip(test.info().project.name !== "iphone-chiaro", "basta una volta");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  // attende che il precache contenga anche il grafo dei percorsi
  await page.waitForFunction(async () => !!(await caches.match(new URL("data/graph.json", document.baseURI).href, { ignoreSearch: true })), null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await mapReady(page);
  await expect(page.getByRole("button", { name: "Binario 10" })).toBeVisible();
  await tab(page, "Cerca").click();
  await page.getByLabel("Cerca nella stazione").fill("bar");
  await expect(page.locator('section[aria-label="Cerca"]').getByRole("button").first()).toBeVisible();
  const sec = await planRoute(page);
  await expect(sec).toContainText("cambi di piano");
  await tab(page, "Preferiti").click();
  await expect(page.getByTestId("offline-card")).toContainText("Senza rete");
  await expect(page.getByTestId("offline-card")).toContainText("10/10 file");
  await shot(page, "13-offline");
  await context.setOffline(false);
});
