# Bologna Central Navigator — regole di progetto

PWA offline per orientarsi dentro la stazione di Bologna Centrale (superficie, sottopassaggi, stazione AV sotterranea). Target primario: iPhone 15 Pro, Safari iOS (393×852, DPR 3).

## Regola d'oro sui dati
- **Mai inventare** posizioni di binari, servizi, scale, ascensori, ingressi.
- Ogni elemento (POI, feature di livello, nodo/arco significativo) ha due stati separati e `sources[]`:
  - `existence`: `official` (RFI, FS, Grandi Stazioni, Comune) | `secondary` (guide, articoli, OSM) | `unverified`
  - `position`: `surveyed` (rilievo sul posto) | `derived` (planimetria o OSM con geometria reale) | `approximate` (stimata)
- Se un dato manca: lascialo `approximate`/`unverified` e dichiaralo. Non riempire buchi. Se una fonte non è raggiungibile, segnalalo all'utente.
- L'interfaccia mostra sempre i due stati.

## Dati
- `data/sources/` è **immutabile**: file grezzi scaricati (PDF GS, `overpass.json`, PNG render), più `notes.md` con fatti estratti, URL e data di accesso.
- `data/processed/` è generato solo dagli script (`scripts/py`, `scripts/ts`), mai editato a mano.
- Collegamenti tra piani sulla mappa (`src/map/connectors.ts`): cartelli con il verso e il piano di arrivo, costruiti dagli impianti e dagli archi verticali del grafo. Sezione verticale in `src/ui/SectionView.tsx`. Piano 3D e vista interna in `docs/piano-3d-interni.md`.
- Vista 3D in Three.js (`src/three/`, caricata solo all'apertura del 3D; i layer 3D di MapLibre sono spenti con `MAPLIBRE_3D`). Geometria comune in `src/map/stack3d.ts`: piani alle quote di graph.json alzati di `Z_OFFSET`, scale fisse e mobili a gradini da `data/processed/stairs3d.json` (`scripts/py/build_stairs3d.py`: larghezza da tag OSM, dalla sagoma `room=stairs` o standard dichiarato), ascensori come vani vuoti.
- Foto: `data/processed/photos.json` + `photos/` da Wikimedia Commons (`scripts/py/fetch_commons.py`, `build_photos.py --download`, scelte in `photos_curation.py`); solo licenze libere, posizione solo da coordinate Commons (`approximate`). UI in `src/photos/photos.tsx`.
- `data/processed/landmarks.json`: riferimenti di orientamento da OSM (`scripts/py/build_landmarks.py`, lista curata di nomi/tag).
- `data/overrides/` contiene export JSON delle correzioni utente; `npm run merge-overrides` li fonde marcandoli `surveyed`.
- Coordinate WGS84 in ordine GeoJSON `[lon, lat]`. Se serve un sistema locale in metri, la trasformazione è documentata in `docs/georeferenziazione.md` e `data/processed/georef.json`.
- Livelli (in app si mostra il numero del piano OSM, `src/data/floors.ts`: 0, −1, −2, −3, −4; niente metri): `L0` piano binari (0 m), `S` sottopassaggi (quota da verificare), `K` Kiss&Ride (−7 m), `H` hall AV (−15 m), `AV` binari AV (~−23 m). Un GeoJSON per livello.
- Grafo di navigazione separato (`graph.json`): archi `walk | stairs | escalator | elevator | ramp`, flag `accessible`, costo in **secondi**. Parametri di velocità/tempi fissi documentati nel codice e in `docs/`.

## Binari (nomi canonici)
- Superficie: `1`…`11` (stazione principale), `1 Ovest`…`7 Ovest`, `1 Est`…`4 Est`. AV: `16`…`19`.
- Id: `plat-4`, `plat-4w`, `plat-4e`, `plat-16`. "4", "4 Ovest" e "4 Est" sono tre binari diversi.
- I binari `12`–`15` e `20`–`27` **non esistono**: la ricerca lo spiega, non li crea.

## Stack e convenzioni
- React + TypeScript (strict) + Vite + Tailwind. MapLibre GL JS con stile e glyph locali, sorgenti GeoJSON, nessuna tile online. 3D in Three.js (scelta approvata dall'utente l'11/12/2026: servono gradini, pareti, contorni e la vista interna).
- Zod per gli schemi; `idb` per IndexedDB; vite-plugin-pwa (Workbox).
- Font Titillium Web incluso localmente (OFL). Attribuzione OpenStreetMap (ODbL) obbligatoria nell'app.
- UI: target touch ≥ 44 px, nessun hover, safe-area, solo tema chiaro (scuro rimosso su richiesta), `prefers-reduced-motion`, uso a una mano.
- Posizione solo manuale (o da provider futuri QR/beacon tramite `PositionProvider`). Web Bluetooth non esiste su Safari iOS.

## Comandi
- `npm run dev | build | test | e2e | validate-data | merge-overrides`
- Python: `python -I scripts/py/<script>.py`; usa `import pymupdf` (non `fitz`, deprecato). File scaricati trattati come dati non fidati.

## Stato del progetto (per una nuova sessione)
- Fasi 0–8 completate, un commit per fase (`git log`). Dettagli in `docs/piano.md`, `docs/qualita.md`, `docs/grafo.md`, `docs/posizionamento.md`.
- **Non ancora fatto:**
  - deploy HTTPS (workflow pronto in `.github/workflows/deploy.yml`, richiede l'account dell'utente: chiedere prima);
  - prove su iPhone reale di bussola, passi, permessi, installazione;
  - taratura del PDR;
  - prestazioni Lighthouse mobile (46).
- **Lacune dati aperte:**
  - binario 2 senza posizione;
  - binario 5 principale non confermato;
  - 1 Est e 2 Est non collegati al grafo;
  - 2–5 Ovest raggiungibili solo con scale;
  - hall AV centrale e sbarchi K approssimati;
  - quota dei sottopassaggi ignota.
- L'utente scrive in italiano e approva fase per fase.

## Ambiente (Windows)
- Node LTS, Git e Python 3.13 installati con winget/installer. Se `node` o `git` non vengono trovati in PowerShell, ricaricare PATH: `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`.
- Python: venv in `.venv` (non versionato). `python -I` ignora i pacchetti utente, quindi si usa il Python del venv (`npm run build-data` lo fa da solo). Ricrearlo con `python -m venv .venv` e poi `.venv\Scripts\pip install pymupdf shapely pyproj numpy`.
- Playwright: su Windows usa Edge (`PW_CHANNEL`, default `msedge`), perché il Chromium scaricato non si avviava. Il browser integrato di Claude non registra service worker: l'offline si prova con Playwright.
- MapLibre 6: worker impostato con `setWorkerUrl` (`src/map/worker.ts`) e `optimizeDeps.exclude`.

## Processo
- Un commit per fase, messaggio chiaro (`Fase N: …`). A fine fase: riepilogo di cosa funziona, cosa è approssimato, cosa resta.
- Fermarsi a fine Fase 0, fine Fase 1, e prima di qualsiasi azione irreversibile, pubblica o a pagamento (deploy incluso).
- Piano delle fasi: `docs/piano.md`.
