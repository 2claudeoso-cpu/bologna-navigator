# Bologna Central Navigator — Piano (Fase 0)

## Contesto
PWA reale, offline, per orientarsi dentro Bologna Centrale (superficie + sottopassaggi + stazione AV sotterranea), ottimizzata per iPhone 15 Pro / Safari iOS. Vincolo centrale: **nessun dato inventato**. Ogni elemento porta `existence` (official | secondary | unverified) e `position` (surveyed | derived | approximate), sempre visibili in UI.

## Ambiente (deciso)
- Progetto in `C:\Users\danie\Documents\bologna-navigator` (sposto la sessione lì dopo l'ok).
- Installo con winget: `OpenJS.NodeJS.LTS`, `Git.Git`; con pip: `pymupdf`, `shapely`, `pyproj`, `numpy`.
- Git: repo locale, un commit per fase. Se non c'è un'identità git globale ti chiedo nome/email al primo commit.

## Architettura

```
bologna-navigator/
  CLAUDE.md                 regole e convenzioni (vedi sotto)
  data/
    sources/                grezzi immutabili: PDF GS, overpass.json, notes.md, PNG render
    processed/              generati dagli script, mai editati a mano
      levels/{L0,S,K,H,AV}.geojson
      pois.json  graph.json  georef.json
    overrides/              export dal device da fondere (surveyed)
  scripts/
    py/  extract_pdf.py  fetch_overpass.py  georef.py  build_levels.py
    ts/  validate-data.ts  merge-overrides.ts
  docs/  fonti.md  georeferenziazione.md  posizionamento.md  install-iphone.md
  src/
    data/      schema Zod, loader, override layer (idb)
    routing/   graph, A*, Dijkstra fallback, istruzioni turn-by-turn
    search/    indice, sinonimi, regole binari (4/4 Ovest/4 Est, 12–15, 20–27)
    position/  PositionProvider (Manual impl; stub Beacon/QR), compass
    map/       MapLibre: stile locale, layer per livello, 2D/3D
    ui/        tab bar, sheet, ricerca, percorsi, preferiti, Dati e fonti
  public/      icone, splash, glyph PBF locali, font Titillium Web
  tests/       vitest (unit) + playwright (e2e)
```

**Dati e coordinate.** WGS84 come sistema di riferimento. La planimetria GS (se vettoriale) viene georeferenziata con una trasformazione affine stimata ai minimi quadrati su punti di controllo comuni con OSM (testate banchine, spigoli fabbricato viaggiatori); residui e RMS documentati in `docs/georeferenziazione.md` e `georef.json`. Se l'errore è troppo alto, uso un sistema locale in metri con trasformazione dichiarata. Livelli interrati (K, H, AV): se non esiste planimetria pubblica, geometria schematica allineata al camerone ~640×56 m sotto gli ex binari 12–15, marcata `position: approximate`.

**Modello.** POI `{id, name, category, level, geometry, info, sources[], existence, position, updatedAt}`; grafo `{nodes, edges}` con `type: walk|stairs|escalator|elevator|ramp`, `accessible`, costo in secondi (velocità di cammino + tempi fissi per ascensore/scale mobili, documentati). Validazione Zod + `npm run validate-data` (id duplicati, nodi isolati, POI senza nodo, archi verso nodi inesistenti, livelli sconosciuti).

**Routing.** A* con euristica = distanza euclidea / velocità massima (ammissibile); Dijkstra come fallback e come verifica nei test. Modalità "senza scale" esclude stairs+escalator; se il binario non è raggiungibile senza scale lo dico, non invento un percorso.

**Mappa.** MapLibre GL JS, stile JSON locale, solo sorgenti GeoJSON, nessuna tile online. Le etichette richiedono glyph SDF: li genero in locale da Titillium Web (range Latin) e li metto in `public/glyphs`. 3D con `fill-extrusion`: MapLibre non supporta altezze negative, quindi impilo i livelli con offset verticale fittizio (AV in basso → L0 in alto), esagerazione dichiarata in UI, colonne estruse per ascensori/scale. Three.js solo se questo non basta (lo motiverò).

**Posizione.** Solo manuale (tap su mappa o POI), badge "manuale/rilevata". Bussola via `DeviceOrientationEvent.requestPermission()` (gesto utente, iOS) e `webkitCompassHeading`. `PositionProvider` interfaccia con `ManualProvider` reale e stub `QrProvider`/`BeaconProvider`; documento che Web Bluetooth non esiste su Safari iOS.

**Persistenza.** idb: preferiti, binario preferito, cronologia, percorsi recenti, override utente (export/import JSON). `merge-overrides.ts` fonde gli override nei dati sorgente come `surveyed`.

**PWA.** vite-plugin-pwa (Workbox, injectManifest o generateSW), precache app+dati+font+glyph; pulsante "Scarica per l'offline" con stato e dimensione (Cache Storage + `navigator.storage.estimate()`), `navigator.storage.persist()`. Manifest, apple-touch-icon, splash iOS generati da un'icona sorgente.

**Design.** Tailwind con token: blu FS, numeri binario in quadrati blu, Titillium Web locale (OFL, via @fontsource), chiaro/scuro, safe-area, target ≥44 px, niente hover, uso a una mano (controlli in basso), `prefers-reduced-motion`.

## Fasi (un commit ciascuna + riepilogo funziona/approssimato/da fare)
0. **Piano + CLAUDE.md** — dopo l'ok: sposto la sessione, installo toolchain, `git init`, scrivo CLAUDE.md. **Stop.**
1. **Fonti e geometria** — scarico PDF GS, analisi PyMuPDF (`get_drawings`, `get_text("dict")`), render PNG delle pagine per te, export SVG→GeoJSON se vettoriale; Overpass (verifico la bbox su OSM prima), JSON grezzo; lettura delle 4 pagine RFI/FS/GS → `notes.md` con URL e data; ricontrollo dei "fatti già verificati" (incluso binario 5 e ascensori); `docs/fonti.md` per livello/gruppo. Se una fonte non risponde te lo dico. **Stop e report.**
2. **Dati e grafo** — schema Zod, build dei GeoJSON per livello, POI, grafo, `validate-data`, test Vitest su validazione e routing (incluso Ingresso principale → Binario 18 con e senza scale).
3. **Shell app + mappa 2D** — Vite/React/TS/Tailwind, tab bar, selettore piano, controlli mappa, vista iniziale, tema chiaro/scuro.
4. **Ricerca e navigazione** — sinonimi, regole binari, partenza/arrivo anche da mappa, linea percorso, metri/minuti/svolte/cambi piano, passo passo, modalità viaggio a testo grande.
5. **Posizione, bussola, preferiti, override, "Dati e fonti"** con legenda stati, link e attribuzione OSM (ODbL).
6. **3D** — livelli impilati con fill-extrusion e collegamenti verticali.
7. **Offline/PWA** — service worker, download offline, persist, manifest e icone iOS.
8. **Test e consegna** — Playwright 393×852 DPR 3, screenshot di ogni schermata chiaro/scuro, test offline; Lighthouse; istruzioni install iPhone. **Stop prima del deploy** (richiede tuo account GitHub/Vercel e rende pubblico il sito).

## CLAUDE.md (contenuto previsto)
- Regola d'oro: mai inventare; ogni elemento con `existence`+`position`+`sources[]`; dati mancanti → `approximate` dichiarato.
- `data/sources/` immutabile; `data/processed/` solo da script; ogni fonte con URL e data di accesso in `notes.md`.
- Nomi binari canonici: `"4"`, `"4 Ovest"`, `"4 Est"`, `"16"`…`"19"`; id `plat-4`, `plat-4w`, `plat-4e`. Binari 12–15 e 20–27 non esistono.
- Livelli: `L0`, `S`, `K`, `H`, `AV` con quote nominali 0, ~−5?, −7, −15, −23 (quota S da verificare).
- Coordinate WGS84 [lon, lat]; costi grafo in secondi.
- Script: `npm run dev|build|test|e2e|validate-data|merge-overrides`; Python con `python -I` sui file scaricati.
- Un commit per fase; nessun deploy o azione a pagamento senza ok.
- Attribuzione OSM obbligatoria; iOS Safari è il target primario.

## Verifica
- Fase 1: PNG delle pagine del PDF ti mostro, conteggi elementi Overpass, `fonti.md`.
- Dalla Fase 2: `npm run validate-data` verde, `npm test` (routing A* = Dijkstra sui casi test, ricerca "4"/"14"/"22", validazione).
- Fase 3+: preview nel browser integrato a 393×852; Fase 8: suite Playwright chiaro/scuro + offline, Lighthouse report.

## Rischi noti
- PDF GS potrebbe essere raster o non più online → solo immagine di riferimento o segnalazione.
- Siti RFI/FS spesso bloccano client automatici → provo il browser integrato; se falliscono te lo dico.
- Interrati AV: probabilmente nessuna planimetria pubblica → geometria `approximate` finché non arriva un rilievo.
