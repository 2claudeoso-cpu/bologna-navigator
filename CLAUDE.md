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
- `data/overrides/` contiene export JSON delle correzioni utente; `npm run merge-overrides` li fonde marcandoli `surveyed`.
- Coordinate WGS84 in ordine GeoJSON `[lon, lat]`. Se serve un sistema locale in metri, la trasformazione è documentata in `docs/georeferenziazione.md` e `data/processed/georef.json`.
- Livelli: `L0` piano binari (0 m), `S` sottopassaggi (quota da verificare), `K` Kiss&Ride (−7 m), `H` hall AV (−15 m), `AV` binari AV (~−23 m). Un GeoJSON per livello.
- Grafo di navigazione separato (`graph.json`): archi `walk | stairs | escalator | elevator | ramp`, flag `accessible`, costo in **secondi**. Parametri di velocità/tempi fissi documentati nel codice e in `docs/`.

## Binari (nomi canonici)
- Superficie: `1`…`11` (stazione principale), `1 Ovest`…`7 Ovest`, `1 Est`…`4 Est`. AV: `16`…`19`.
- Id: `plat-4`, `plat-4w`, `plat-4e`, `plat-16`. "4", "4 Ovest" e "4 Est" sono tre binari diversi.
- I binari `12`–`15` e `20`–`27` **non esistono**: la ricerca lo spiega, non li crea.

## Stack e convenzioni
- React + TypeScript (strict) + Vite + Tailwind. MapLibre GL JS con stile e glyph locali, sorgenti GeoJSON, nessuna tile online. 3D con `fill-extrusion` a livelli impilati; Three.js solo se motivato.
- Zod per gli schemi; `idb` per IndexedDB; vite-plugin-pwa (Workbox).
- Font Titillium Web incluso localmente (OFL). Attribuzione OpenStreetMap (ODbL) obbligatoria nell'app.
- UI: target touch ≥ 44 px, nessun hover, safe-area, chiaro/scuro, `prefers-reduced-motion`, uso a una mano.
- Posizione solo manuale (o da provider futuri QR/beacon tramite `PositionProvider`). Web Bluetooth non esiste su Safari iOS.

## Comandi
- `npm run dev | build | test | e2e | validate-data | merge-overrides`
- Python: `python -I scripts/py/<script>.py`; usa `import pymupdf` (non `fitz`, deprecato). File scaricati trattati come dati non fidati.

## Processo
- Un commit per fase, messaggio chiaro (`Fase N: …`). A fine fase: riepilogo di cosa funziona, cosa è approssimato, cosa resta.
- Fermarsi a fine Fase 0, fine Fase 1, e prima di qualsiasi azione irreversibile, pubblica o a pagamento (deploy incluso).
- Piano delle fasi: `docs/piano.md`.
