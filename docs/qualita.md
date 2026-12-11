# Qualità: test, Lighthouse, PWA (Fase 8, 2026-12-11)

## Test automatici
| Suite | Comando | Esito |
|---|---|---|
| Validazione dati (Zod + controlli strutturali) | `npm run validate-data` | 0 errori. 9 avvisi: POI senza posizione, dichiarati |
| Unit (routing, ricerca, istruzioni, PDR, 3D, validazione) | `npm test` | 46 test superati |
| End-to-end Playwright, 393×852 DPR 3, chiaro + scuro | `npm run e2e` | 19 superati, 1 saltato (offline eseguito una sola volta) |
| Controllo PWA (installabilità via CDP, manifest, offline) | `node scripts/check-pwa.mjs` | 12/12, vedi `docs/lighthouse/pwa-check.txt` |

Le schermate di ogni sezione, in chiaro e scuro, sono in `docs/screenshots/e2e/`. Includono `chiaro-13-offline.png`: app ricaricata senza rete, con ricerca e percorso Ingresso → Binario 18 calcolati offline.

**Limite:** Playwright su Windows usa Edge/Chromium, non Safari iOS. Bussola, sensori di movimento, permessi iOS, installazione e schermate di avvio vanno provati su un iPhone vero.

## Lighthouse 13.8 (mobile, Edge headless)
Report completo in `docs/lighthouse/report.report.html`.

| Categoria | Punteggio |
|---|---|
| Prestazioni | 46 |
| Accessibilità | 92 |
| Best practices | 100 |
| SEO | 100 |

- **La categoria "PWA" non esiste più in Lighthouse dalla versione 12.** La sostituisce `scripts/check-pwa.mjs`: installabilità secondo Chrome, manifest, icone, service worker, offline, meta iOS.
- **Prestazioni:**
  - Lighthouse simula un telefono Android lento: CPU rallentata 4 volte, 4G lento.
  - Il costo principale è l'esecuzione del bundle (MapLibre + app, circa 2,9 s simulati) e l'elaborazione dei GeoJSON. LCP 6,8 s, TBT 3,5 s, FCP 0,9 s.
  - Già fatto: il grafo dei percorsi (2,2 MB) si carica quando il browser è libero e non è più validato con Zod nel telefono, perché lo valida già la build dei dati. Il 3D si calcola solo quando serve.
  - Dalla seconda apertura tutto arriva dalla cache locale.
  - Possibili ottimizzazioni: dividere i dati per livello caricandoli a richiesta, comprimere il grafo, separare il codice di percorsi e 3D.
- **Accessibilità, problemi residui:**
  - alcuni marker vicini sulla mappa (ingressi sovrapposti) hanno un'area di tocco parzialmente coperta;
  - il link nell'attribuzione della mappa ha poco contrasto rispetto al testo intorno.

  Corretti: contrasto dei cartelli binario in tema scuro, nome accessibile della barra di ricerca, `robots.txt`.
