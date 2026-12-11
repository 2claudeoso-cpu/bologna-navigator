# Bologna Central Navigator

PWA offline per orientarsi dentro la stazione di Bologna Centrale: superficie, sottopassaggi, Kiss&Ride, hall AV e binari AV. Ottimizzata per iPhone (Safari) e installabile nella schermata Home.

**Regola dei dati: nessuna posizione inventata.** Ogni elemento mostra due stati separati:
- *esistenza*: ufficiale, secondaria o non verificata;
- *posizione*: rilevata, da mappa o approssimata.

Fonti e limiti sono in [docs/fonti.md](docs/fonti.md) e nella schermata «Dati e fonti» dell'app.

## Cosa fa
- **Mappa 2D** a 5 piani, tema chiaro e scuro, cartelli dei binari in stile RFI, schede con stati e fonti.
- **Vista 3D** con i piani impilati (distanza esagerata e dichiarata) e ascensori e scale come colonne.
- **Ricerca con sinonimi.** «4» restituisce 4, 4 Ovest e 4 Est con un avviso. «14» e «22» spiegano che quei binari non esistono.
- **Percorsi** più brevi o senza scale, con istruzioni passo passo, modalità viaggio a testo grande e piano B se un impianto è segnalato guasto.
- **Posizione:**
  - manuale, con badge sempre visibile;
  - bussola e navigazione a passi;
  - GPS solo come indizio in superficie.

  Il Wi-Fi non è leggibile e Web Bluetooth non esiste su Safari iOS: vedi [docs/posizionamento.md](docs/posizionamento.md).
- **Preferiti:** binario preferito, cronologia, percorsi recenti.
- **Correzioni dei dati:** si fanno sul telefono, si esportano in JSON e si fondono nei dati come «rilevate».
- **Offline completo** dopo la prima visita, con pulsante «Scarica per l'offline».

## Comandi
| Comando | Cosa fa |
|---|---|
| `npm install` | Dipendenze |
| `npm run dev` | Server di sviluppo (http://localhost:5173) |
| `npm run build` / `npm run preview` | Build di produzione con service worker / anteprima |
| `npm test` | Test unitari (Vitest) |
| `npm run e2e` | Test end-to-end (Playwright, viewport iPhone 15 Pro, chiaro/scuro, offline) |
| `npm run validate-data` | Validazione di dati e grafo |
| `npm run build-data` | Rigenera `data/processed` da OSM e dalle correzioni (Python, `.venv`) |
| `npm run merge-overrides -- file.json` | Fonde le correzioni esportate dall'app |
| `npm run route-demo -- <poiDa> <poiA>` | Stampa percorso e istruzioni |
| `node scripts/check-pwa.mjs` | Controllo di installabilità e offline |
| `node scripts/make-icons.mjs` | Rigenera icone e schermate di avvio |

Per rigenerare i dati serve Python: `python -m venv .venv` e poi `.venv\Scripts\pip install pymupdf shapely pyproj numpy`.

## Struttura
```
data/sources/    fonti grezze immutabili (PDF GS, OSM, note)
data/processed/  dati generati: livelli GeoJSON, grafo, POI, impianti
data/overrides/  correzioni rilevate sul posto
scripts/         estrazione e build dei dati (py), validazione e merge (ts), icone, controllo PWA
src/             app React + TypeScript (map/, routing/, search/, position/, ui/, app/, store/)
tests/           unit/ (Vitest) ed e2e/ (Playwright)
docs/            piano, fonti, grafo, posizionamento, qualità, installazione iPhone, schermate
```

## Pubblicazione (HTTPS)
Il service worker, la bussola e i sensori richiedono HTTPS. Il workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml) testa e pubblica su **GitHub Pages** a ogni push su `main`:

1. Crea un repository su GitHub e collega questo progetto: `git remote add origin …`, poi `git push -u origin main`.
2. Nel repository: **Settings → Pages → Source: GitHub Actions**.
3. Al termine del workflow l'app è su `https://<utente>.github.io/<repository>/`. Il percorso relativo (`base: "./"`) funziona anche in sottocartella.

**Alternativa Vercel:** importa il repository, preset «Vite», comando `npm run build`, cartella `dist`.

Installazione sull'iPhone: [docs/install-iphone.md](docs/install-iphone.md).

## Licenze e attribuzioni
- Mappa: © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/).
- Planimetria: Grandi Stazioni Rail (delibera ART 106/2018).
- Informazioni: RFI, FS Italiane.
- Font: Titillium Web (SIL OFL).
- Icona: originale del progetto.
