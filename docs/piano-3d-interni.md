# Piano di lavoro: 3D leggibile e vista dall'interno

Bozza dell'11/12/2026, da approvare fase per fase.

## Il problema

Oggi si capisce solo il piano binari. Mancano in particolare:

- **Collegamenti tra piani.** Scale, scale mobili e ascensori sono pallini uguali agli altri POI. Non si vede da dove partono, dove arrivano, né quanto scendono.
- **Distanze.** Non c'è una scala grafica. Il percorso indica il tempo, ma non i metri tratto per tratto.
- **3D.** I piani sono lastre colorate distanziate "non in scala". Banchine, binari e scale non hanno forma.
- **Realtà.** Nessuna foto: non si può riconoscere un posto prima di arrivarci.

Il riferimento è il disegno tecnico mandato dall'utente: scale con gradini veri, corrimano, travi, legno e acciaio, linee nere sui bordi.

## Regole che restano valide

- Nessuna posizione inventata. Ogni oggetto 3D nasce da un dato esistente: OSM, planimetria GS o rilievo.
- Le forme generate in modo procedurale (gradini, corrimano) si basano su posizione e dislivello reali. Quando la larghezza o il numero di gradini non sono noti, l'oggetto viene marcato "forma stimata" e l'app lo mostra.
- `data/sources/` resta immutabile. Modelli e foto elaborate stanno in `data/processed/` e li genera uno script.
- Un commit per fase, con una pausa per l'approvazione prima di passare alla fase successiva.

---

## Fase 9 — Leggibilità 2D (prima di tutto, è la più utile)

1. **Pittogrammi dei collegamenti.**
   - Simboli grandi e distinti per scala fissa, scala mobile (con il verso, ▲ o ▼) e ascensore.
   - Ogni simbolo porta un'etichetta di destinazione, per esempio "−3 Hall AV".
   - I pittogrammi li disegniamo noi in SVG, nello stile dei cartelli di stazione.
2. **Connettori evidenziati.**
   - Sul piano corrente si vedono la traccia della rampa o della scala (dalle way OSM `highway=steps` e `conveying=*`) e il suo verso.
   - Il punto di arrivo compare sull'altro piano, con un richiamo.
3. **Scala grafica e distanze.**
   - Barra metrica sulla mappa.
   - Nel percorso, metri e minuti per ogni tratto: "120 m · 2 min a piedi, poi scala mobile ▼ 1 piano".
4. **Sezione verticale.**
   - Un piccolo spaccato laterale con i 5 piani alle quote vere (0, S, −7, −15, −23 m).
   - Mostra dove si trova l'utente e quali collegamenti uniscono i piani.
   - Toccare un piano lo apre.
5. **Distanza dal punto scelto.** Toccando un POI, la scheda dice: "da te: 180 m, circa 3 min, 1 cambio di piano".

**Lacuna dichiarata:** la quota dei sottopassaggi (S) non è nota. Nello spaccato compare come "quota da verificare".

## Fase 10 — 3D vero (stile disegno tecnico)

CLAUDE.md prevede Three.js "solo se motivato". Qui il motivo c'è: `fill-extrusion` di MapLibre non sa fare gradini, corrimano, trasparenze o una camera dentro un edificio.

1. **Modello generato dai dati in fase di build** (`scripts/ts/build-model.ts`, che produce `data/processed/model/*.glb`). Contiene:
   - **Banchine**: lastre alla quota del piano, con la linea gialla di sicurezza.
   - **Binari**: rotaie, traverse e massicciata. Per AV 16–19 la galleria con le pareti.
   - **Scale fisse**: gradini veri. Il numero si ricava dal dislivello: alzata 16 cm, pedata 30 cm. Corrimano ai lati.
   - **Scale mobili**: la stessa geometria, più balaustre in vetro e una freccia animata nel verso di marcia.
   - **Ascensori**: vani vetrati che attraversano davvero i piani, con le porte ai piani serviti.
   - **Pareti e pilastri**: solo dove esistono in OSM o in planimetria, altrimenti nulla.
2. **Stile visivo come il riferimento.**
   - Colori piatti: acciaio grigio, pavimenti chiari, legno per gli arredi.
   - Contorni neri (`EdgesGeometry`) e una leggera ombreggiatura.
   - Niente lucidi o effetti "da videogioco".
3. **Quote verticali in scala vera.** Si toglie la scritta "non in scala". Un comando permette di allargare i piani, per vedere tra uno e l'altro.
4. **Taglio per piano.** Il piano scelto è pieno; quelli sopra diventano trasparenti o vengono nascosti con un piano di taglio.
5. **Percorso in 3D.** Un nastro colorato che segue il grafo e scende lungo scale e ascensori, con la posizione dell'utente.
6. **Prestazioni su iPhone.**
   - Instancing per gradini e traverse e livelli di dettaglio (LOD).
   - Peso del modello sotto 5 MB, salvato per l'uso offline.
   - Obiettivo: 60 fps sul 15 Pro.

## Fase 11 — Vista dall'interno ("omino")

Due modi che si completano.

**A. Vista interna nel modello 3D (sempre disponibile, anche offline)**

- Un tasto "omino". Si trascina sulla mappa oppure si tocca "guarda da qui".
- La camera si mette ad altezza occhi (1,6 m) sul piano corrente.
- Si cammina con tap sulle frecce lungo il grafo, come in Street View, ma dentro il modello generato.
- In modalità viaggio si può seguire il percorso in prima persona: "ecco la scala mobile che devi prendere".

**B. Foto reali posizionate**

- Un'icona fotocamera sulla mappa nel punto e nella direzione dello scatto. Toccandola si apre la foto, o il panorama 360° se c'è.
- Ogni foto mostra autore, licenza e data.

**Fonti per le foto, già verificate:**

| Fonte | Cosa c'è | Uso | Note |
|---|---|---|---|
| Wikimedia Commons, `Category:Bologna Centrale train station` | circa 80 foto: facciata, binari di superficie, tabelloni; solo 4 della stazione AV sotterranea | sì, offline | Licenze CC e attribuzione obbligatoria. Quasi tutte senza coordinate: posizione `approximate` da assegnare a mano |
| Mapillary | sequenze intorno alla stazione, sul piazzale e alcune sui binari; gli interni sono quasi assenti | sì, link o viewer online; offline solo per le immagini scaricate | Licenza CC-BY-SA. L'API richiede un token gratuito, quindi serve un account dell'utente. Posizione GPS = `derived` |
| Foto o video girati dall'utente in stazione | tutto quello che serve, compresi gli interni AV | **la fonte migliore** | Posizione `surveyed`. Si possono anche caricare su Mapillary |
| Video YouTube e foto di siti o giornali | molti | **no** | Coperti da copyright, e i termini di YouTube vietano di scaricarli. Si possono solo linkare |
| Google Street View | forse alcuni interni | solo link | Non si può scaricare né riusare offline (termini Google) |

**Organizzazione delle foto:**

- `data/sources/photos/<fonte>/`: originali, immutabili, con `notes.md` (URL, autore, licenza, data di accesso).
- `scripts/py/build_photos.py` fa tre cose:
  - ridimensiona in WebP (1280 px più miniatura);
  - legge l'EXIF (GPS e direzione);
  - scrive `data/processed/photos.json` con `id, file, fonte, autore, licenza, url, data, livello, posizione + stato, direzione, POI vicini, tag` (per esempio "scala mobile", "tabellone", "ingresso").
- Fotogrammi da video: solo da video propri o con licenza libera. Si estrae un fotogramma ogni 1–2 m di cammino (ffmpeg) e si scartano quelli mossi.
- In "Dati e fonti" compare l'elenco delle foto con licenze e attribuzioni.

## Fase 12 — Rifinitura, test e deploy

- Test e2e per sezione verticale, 3D, omino e foto.
- Controllo del peso offline.
- Prova su iPhone reale.
- Lighthouse.
- Aggiornamento di CLAUDE.md e `docs/`.
- Deploy, previa approvazione.

---

## Decisioni dell'utente (11/12/2026)

1. **Three.js**: sì.
2. **Mapillary**: sì, l'utente crea l'account quando serve (Fase 11B).
3. **Foto proprie**: no. Si usano solo foto con licenza libera: Commons, Flickr CC e Mapillary. Le foto "piene online" di blog e siti sono protette da copyright.
4. **Peso offline**: va bene anche con le foto.

## Stato

- Fase 9: fatta. Contiene:
  - cartelli dei collegamenti (`src/map/connectors.ts`);
  - frecce delle scale mobili;
  - barra della scala;
  - sezione verticale (`src/ui/SectionView.tsx`);
  - distanza "da te" nella scheda.

## Ordine consigliato

Fase 9 (2D leggibile), poi 10 (3D), poi 11A (omino nel modello), poi 11B (foto), poi 12. La 9 da sola risolve gran parte del "non si capisce nulla".
- Fase 10 (prima parte, su richiesta: "leva le colonne, scale in 3D a dimensione reale"). Fatta con MapLibre, Three.js non è ancora servito:
  - quote verticali vere;
  - 100 rampe costruite gradino per gradino. Larghezza: 1 da OSM, 48 misurate nelle sagome `room=stairs`, 51 stimate e dichiarate;
  - scale mobili con balaustre in vetro;
  - corrimano;
  - vani ascensore trasparenti.

  Resta da fare: pareti e banchine con il bordo giallo, contorni neri, Three.js per la vista interna (Fase 11).
- Fase 10b: vista 3D in Three.js (`src/three/`), caricata solo all'apertura del 3D. Contiene:
  - contorni neri;
  - scale con gradini in legno, corrimano e montanti;
  - scale mobili in acciaio con balaustre in vetro;
  - binari con massicciata e rotaie (scartamento 1,435 m);
  - banchine alte 0,55 m con la linea gialla a 0,6 m dal bordo;
  - pareti dei locali a 1,2 m (spaccato) e pilastri;
  - hall AV come pavimento stimato con bordo tratteggiato;
  - cartelli dei binari.

  Il piano scelto è pieno, quelli sopra sono quasi trasparenti; sono evidenziati solo i collegamenti che lo toccano. Un tocco su un piano lo seleziona. Percorso e posizione sono in 3D.
- Fase 10c: ritocchi al 3D.
  - Tolte 13 rampine della città che cadevano fuori dal confine della stazione (giardini, marciapiedi). Restano le rampe tra piani diversi e quelle dentro la stazione.
  - L'inquadratura parte più vicina e sul piano scelto; se il punto inquadrato è fuori dal piano, si sposta al suo centro.
  - I piani sopra quello scelto sono nascosti; un tasto li mostra in trasparenza.
  - Cartelli dei collegamenti in 3D (gli stessi della mappa: ▲/▼ e piano), nomi degli edifici al piano 0 e dei piani sotto. Hall AV indicata come "area stimata".
  - Bussola (tocco: nord in alto) e tasto per la vista dall'alto.
  - Pensiline dalle tettoie OSM (building=roof) dentro la stazione, a 4 m: altezza dichiarata come stima. Pavimenti dei corridoi chiari con contorno.
- Fase 11A: vista omino nel modello (`src/three/walk.ts`).
  - Tasto con l'omino nella vista 3D: si entra a 1,6 m di altezza sul piano scelto, dalla propria posizione se è su quel piano, altrimenti dal punto del grafo più vicino a quello inquadrato (preferendo punti di solo cammino).
  - Si cammina solo sui nodi del grafo di navigazione: nessuna posizione nuova. I tratti a piedi sono raggruppati per direzione (settori di 40°, passi di circa 18 m); scale, scale mobili e ascensori sono sempre offerti, uno per tipo e piano d'arrivo. Le scale mobili solo nel loro verso.
  - Frecce a terra: bianche (a piedi), blu (cambio piano), arancioni (sul percorso calcolato). Trascinare gira lo sguardo; tasti Avanti, gira a sinistra e a destra, e un tasto per ogni cambio piano. Da tastiera: frecce ed Esc.
  - Nella vista omino le pareti dei locali passano da 1,2 a 3 m (altezza indicativa, non misurata).
  - Resta da fare: foto reali posizionate (11B, serve il token Mapillary dell'utente per le sequenze; Commons senza token).
- Fase 11B (Commons): 63 foto con licenza libera da Wikimedia Commons (`scripts/py/fetch_commons.py`, `build_photos.py`, scelte in `photos_curation.py`). 49 file scartati con motivo: deposito locomotive, cabine, immagini storiche, dettagli tecnici, una con coordinate a 70 km.
  - 30 foto hanno una posizione approssimativa (coordinate della fotocamera su Commons). Le altre sono legate solo al piano o ai binari citati nel testo (es. la sala dei binari AV 16–19).
  - In app: fotocamere sulla mappa da vicino (raggruppate entro 20 m), foto nella scheda del luogo, "Foto reali qui vicino" nella vista omino, visore con autore, licenza e stato della posizione, sezione in Dati e fonti con il salvataggio offline (~21 MB). Le miniature (~2 MB) sono sempre offline.
  - Mancano: interni della hall AV (−3) e dei sottopassaggi (−1), Kiss&Ride (−2): su Commons non ci sono. Mapillary (serve il token dell'utente) e Flickr CC restano da provare.
