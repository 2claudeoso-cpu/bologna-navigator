# Note sulle fonti — fatti estratti

Data di accesso di tutte le fonti: **2026-12-11**. Testi parafrasati, non copiati.

## 1. Grandi Stazioni — planimetria "Bologna Centrale – Piano Terra"
- URL: https://www.grandistazioni.it/content/dam/gs_rail/allegati/grandistazioni_2014/ART106_BOC_PT.pdf
- File: `gs/ART106_BOC_PT.pdf` (164 533 byte, HTTP 200). 1 pagina, 1024×768 pt, prodotto con cairo 1.16, creato il 2019-04-18.
- **Vettoriale**: 440 tracciati e 5004 segmenti; 41 testi; 3 immagini piccole (0,4 % della pagina). Nessun livello OCG.
- Estrazione in `gs/extract/`: `page-1.png` (200 dpi), `page-1.svg`, `page-1.text.json`, `page-1.drawings.json`, `page-1.local.geojson` (coordinate locali del PDF), `summary.json`.
- Contenuto:
  - Binari etichettati: 3, 4, 6, 7, 8, 9, 10, 11, su 4 isole (10/11, 8/9, 6/7, 4/3). **Non sono etichettati 1, 2 e 5**, né i binari Ovest, Est o AV.
  - Ascensori numerati n.1–n.4, uno per isola (10/11, 8/9, 6/7, 4/3), più n.5 nel fabbricato viaggiatori.
  - Tre linee tratteggiate attraversano i binari (sottopassaggi). Quella a ovest prosegue a sud del fabbricato.
  - Icone nel fabbricato: area di attesa (riquadrata in rosso), Polfer (riquadrata in rosso), totem assistenza clienti vicino all'ingresso ovest. Ci sono accessi pedonali principali (triangoli) a sud e a ovest. Icone aeroporto, bus e taxi lungo la "Strada Statale Porrettana".
  - In legenda compaiono anche scale mobili, servizi igienici, Sala Blu e metropolitana. Nel disegno non le ho identificate con certezza.
  - Riquadro in basso a destra: "Piano Alta Velocità – Piano Terra", schema 3D del piano terra.
- **Scala** (`scripts/py/scale_check.py`):
  - Il rapporto tra lunghezza della banchina e interasse delle isole 10/11 e 3/4 vale 4,80 sul PDF e 11,29 su OSM.
  - Le isole del PDF hanno tutte la stessa lunghezza, mentre su OSM le banchine vanno da 362 a 713 m.
  - **Conclusione: il disegno è schematico, non in scala.** Si usa per sapere quali elementi esistono e in che ordine, non per la geometria.

## 2. Grandi Stazioni — Informativa accessibilità (delibera ART 106/2018)
- URL: https://www.grandistazioni.it/it/l-azienda/a-r-t/informativa-accessibilita-di-stazione-ai-sensi-della-delibera-ar.html (HTTP 200)
- Per Bologna Centrale c'è **un solo documento**, "Piano Terra" (ART106_BOC_PT.pdf). Non esistono planimetrie pubbliche GS del piano −1 né dei livelli AV.
- Le stesse informazioni sono disponibili al call center 800 66 96 83 e sui totem in stazione, che segnalano anche le dotazioni fuori servizio.
- Nessuna data di aggiornamento. Il footer riporta © 2017.

## 3. RFI — Bologna Centrale
- URL: https://www.rfi.it/it/stazioni/bologna-centrale.html (HTTP 200, testo server-side)
- **21 binari** viaggiatori in totale. La pagina non li elenca per nome.
- Etichette che compaiono nelle liste di accessibilità: 1–4 (anche EST e OVEST), 5 **solo OVEST**, 6 e 7 (anche OVEST), 8–11.
- Percorso senza barriere, in piano o con rampa: 1, 1 Est, 1 Ovest, 2 Est, 2 Ovest, 3 Est, 3 Ovest, 4 Est, 4 Ovest, 5 Ovest, 6 Ovest, 7 Ovest. **Compare anche il binario 1**, che il brief non citava.
- Percorso con ascensore: **2, 3, 4, 6, 7, 8, 9, 10, 11** (né 1 né 5).
- Percorso tattile: 1, 1E, 1O, 2E, 2O, 3, 3O, 4, 4O, 5O, 6, 6O, 7, 7O, 8, 9, 10, 11.
- Marciapiede rialzato: 1, 1E, 1O, 2E, 2O, 3, 3E, 3O, 4, 4E, 4O, 5O, 6, 6O, 7, 7O, 8, 9, 10, 11.
- Sottopassaggi e scale mobili non sono menzionati.
- Ascensori: orari allineati al primo e all'ultimo treno. Fuori servizio e dislivelli possono cambiare l'accessibilità.
- Servizi (senza posizione): biglietteria, spazi per l'attesa, bagni (anche accessibili), Polfer, Freccia Lounge, deposito bagagli, bar e ristorazione, edicola, tabacchi, distributori, libreria, supermercato/minimarket, shopping, farmacia/parafarmacia, servizi finanziari e postali, parcheggi con posti riservati, fermata bus, servizi bici e auto. Il taxi non è menzionato.
- **Sala Blu Bologna**: assistenza 7:45–22:30, richiesta di persona o per telefono fino a 1 ora prima.
- Stazione AV non menzionata. Nessuna data; footer © 2019.

## 4. RFI — Bologna Centrale AV
- URL: https://www.rfi.it/it/stazioni/bologna-centrale-av.html (HTTP 200)
- 4 binari viaggiatori: **16, 17, 18, 19**.
- Percorso in piano o con rampa: **non presente**.
- Con ascensore, percorso tattile e marciapiede rialzato: 16, 17, 18, 19.
- Servizi: spazi per l'attesa, bagni (anche accessibili), "Sala Freccia", bar e ristorazione, distributori, parcheggi riservati, informazioni sonore e visive. Stessa Sala Blu Bologna (7:45–22:30, fino a 1 ora prima).
- Nessuna profondità, livello o ingresso. Nessuna data; footer © 2019.

## 5. FS Italiane — Bologna Centrale AV
- URL: https://www.fsitaliane.it/it/innovazione/tecnologie-per-i-trasporti/le-principali-stazioni-av/bologna-centrale-av.html (HTTP 200)
- Camerone: circa 640 m di lunghezza, 56 m di larghezza, 23 m di profondità. Tre livelli interrati:
  - **piano AV a circa −23 m**: 4 binari e 2 banchine, nessun servizio elencato;
  - **hall AV a −15 m**: biglietterie self-service, desk informativi, bagni, bar, edicola;
  - **Kiss&Ride a −7 m**: strada sotterranea longitudinale collegata al parcheggio Salesiani, accessibile da via Fioravanti e dall'asse Nord-Sud. La pagina lo dice **"non ancora operativo"**.
- Ingressi: dalla stazione storica, dall'atrio di via de' Carracci (dove i sottopassi esistenti portano verso il centro) e da Ponte Matteotti.
- Nessun conteggio di scale mobili o ascensori. Nessuna data della pagina.

## 6. OpenStreetMap (Overpass API)
- File: `osm/overpass.json`, riepilogo in `osm/inspect.txt`. Script: `scripts/py/fetch_overpass.py`, `scripts/py/inspect_osm.py`.
- Bbox **44.5020,11.3330,44.5100,11.3520**: quella del brief, allargata di circa 100–150 m per includere Piazzale Ovest, Ponte Matteotti e via de' Carracci. La stazione (n12294207488) è a 44.50588, 11.34334, quindi la bbox del brief era corretta.
- Endpoint: overpass.kumi.systems. overpass-api.de ha risposto 502, private.coffee con una risposta vuota, mail.ru con un certificato non valido.
- 3240 elementi. Base dati OSM aggiornata al 2026-07-28T02:16Z.
- **Livelli OSM** (dedotti dai tag):

  | OSM | App | Contenuto |
  |---|---|---|
  | 0 | L0 | piano binari |
  | −1 | S | sottopassaggi (bagni accessibili, ATM) |
  | −2 | K | Kiss & Ride, con parcheggio e taxi |
  | −3 | H | hall AV (Chef Express) |
  | −4 | AV | banchine 16;17 e 18;19 |

  Il livello 1 è la banchina del Marconi Express (monorotaia per l'aeroporto).
- Banchine con ref:
  - superficie: 1, 3, 4, 6, 7, 8, 9, 10, 11;
  - Ovest: 1, 2, 3, 4, 5, 6/7;
  - Est: 1/2, 3/4;
  - AV: 16;17 e 18;19, a livello −4.
  - **Non esistono banchine né stop_position con ref "2" o "5"** nella stazione principale.
- Ascensori: 15.
  - 6 tra i livelli 0 e −1, allineati a lon ≈ 11.3431. Coincidono con le 4 isole e il fabbricato (n.1–n.5 del PDF), più uno a nord (44.50710).
  - 1 tra −1 e −2, a est.
  - 2 tra 0, −2 e −3.
  - 6 tra −3 e −4.
- Scale mobili (conveying): 43, con livelli e verso. Scale (highway=steps): 109. Corridoi: 93. Locali indoor=room: 85.
- POI con nome al livello 0 nel fabbricato (sintesi): biglietterie Trenitalia e Italo, Casa Italo, Freccia Club, farmacia, Ki Point (bagagli), Kibag, edicola Piazzale Ovest, tabacchi, Autogrill Café, KFC, Vyta e diversi negozi. Taxi (w447736853) davanti al fabbricato.
- Licenza: © OpenStreetMap contributors, ODbL 1.0. L'attribuzione è obbligatoria nell'app.

## 7. Verifica dei "fatti già verificati" del brief
| Fatto del brief | Esito |
|---|---|
| 21 binari in superficie | ✅ RFI: 21 binari viaggiatori. Ma 1–11 + 7 Ovest + 4 Est fa 22. Ipotesi coerente con OSM e RFI: **il binario 5 della stazione principale non esiste** (RFI cita solo "5 Ovest" e OSM non ha né banchina né fermata 5). Resta da confermare. |
| 1–11 principale, 1–7 Ovest, 1–4 Est | ⚠️ Ovest ed Est confermati da RFI e OSM. Per la stazione principale vedi sopra (5 assente). Il **binario 2** è nell'elenco ascensori RFI, ma su OSM non c'è né banchina né stop "2": posizione da verificare. |
| Accesso in piano/rampa per 1–4 Est e 1–7 Ovest | ✅ Confermato. In più RFI elenca anche il **binario 1**. |
| Ascensore per 2, 3, 4, 6, 7, 8, 9, 10, 11 | ✅ Confermato da RFI. Il 5 non compare: coerente con l'ipotesi che non esista. |
| AV: camerone 640×56 m, K −7 m, H −15 m, binari 16–19 a −23 m su 2 banchine | ✅ FS e RFI AV. Kiss&Ride "non ancora operativo" per FS, ma OSM mappa parcheggio e taxi a −2: stato attuale da verificare sul posto. |
| Servizi hall AV | ✅ FS: biglietterie self, desk info, bagni, bar, edicola. |
| Ingressi AV: stazione storica, via de' Carracci, Ponte Matteotti | ✅ FS. |
| Tre sottopassaggi prolungati fino alle scale mobili AV (ferrovie.it, 2013) | 🟡 La pagina ferrovie.it non è stata riletta in questa fase. Il PDF GS mostra 3 tratteggi trasversali e OSM ha scale mobili tra −1 e −2 / −2 e −3 coerenti. Esistenza "secondary". |
| Legenda planimetria GS | ✅ Confermata dal testo estratto. |
| Servizi RFI e Sala Blu 7:45–22:30, fino a 1 ora prima | ✅ RFI. Il nome è "Freccia Lounge" su RFI e "Freccia Club" su OSM. |
