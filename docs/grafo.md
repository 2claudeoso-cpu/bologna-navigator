# Dati elaborati e grafo di navigazione (Fase 2)

Generati da `npm run build-data` (`scripts/py/build_data.py`) a partire da `data/sources/osm/overpass.json`.
Controllati da `npm run validate-data` e dai test (`npm test`).

## File
| File | Contenuto |
|---|---|
| `data/processed/levels/{L0,S,K,H,AV}.geojson` | Banchine, locali, aree interne, binari, percorsi, scale ed edifici di ogni livello, con `existence`, `position` e `sources` |
| `data/processed/graph.json` | Nodi (`id`, `level`, `coord`), archi (`walk | stairs | escalator | elevator | ramp`, `accessible`, `oneway`, `costS`) |
| `data/processed/pois.json` | POI con stati e fonti. `geometry: null` = esistenza nota ma posizione non disponibile |
| `data/processed/assets.json` | Ascensori e scale mobili con id stabile e stato live (`unknown` finché non c'è una fonte) |
| `data/processed/build-report.json` | Statistiche, raggiungibilità dall'ingresso principale, avvisi |

## Livelli
OSM `level` → app: 0 → L0, −1 → S, −2 → K, −3 → H, −4 → AV. Il livello 1 (Marconi Express) è fuori ambito.

Gli elementi senza `level` diventano −1 o −2 se hanno `tunnel`/`layer` negativo, altrimenti 0. L'origine del livello è scritta in `levelHow`/`levelNote`.

Quote nominali: L0 0, **S −5 (nessuna fonte, approssimata)**, K −7, H −15, AV −23 (FS).

## Costi (secondi)
| Tipo | Formula | Parametri |
|---|---|---|
| walk | lunghezza / 1,25 m/s | |
| ramp | lunghezza / 1,0 m/s | |
| stairs | lunghezza / 0,6 m/s + 2 s per metro di dislivello | |
| escalator | 5 s + lunghezza / 0,5 m/s, solo nel verso di `conveying` | |
| elevator | 30 s di attesa + 1,5 s per metro di dislivello | |

Sono valori di progetto, non misure: si possono tarare con rilievi sul posto. Gli stessi parametri sono in `graph.json → params`.

## Come si costruisce il grafo
1. **Vie lineari OSM** (footway, corridor, steps, path, platform; service con `foot=yes` o marciapiede al livello K): un nodo per ogni coppia (nodo OSM, livello).
2. **Scale e scale mobili** con `level=a;b`: collegano i nodi di estremità. Il livello di ogni estremità viene dalle vie che la toccano; se è ambiguo, da `incline`.
3. **Ascensori** (`highway=elevator` con più livelli): un nodo per livello, collegati tra loro.
4. **Aree** (pedonali, `indoor=corridor/area/yes`, anche multipoligoni): archi "a vista" tra i nodi dentro l'area (`synthetic`).
5. **Banchine**: un nodo nel punto rappresentativo del poligono, collegato ai nodi dentro la banchina (margine di 3 m: alcuni ascensori OSM cadono sul bordo).
6. **POI**: collegati al nodo più vicino dello stesso livello (≤ 40 m; tra 40 e 80 m l'arco è `approximate`).

## Parti approssimate (archi `approximate: true`)
- **Hall AV (−15 m), tratto centrale.** OSM mappa come area percorribile solo la parte ovest. Uso un'area stimata: l'involucro delle banchine AV (571 × 23 m) allargato fino alla larghezza del camerone indicata da FS (≈ 56 m).
- **Livello K (−7 m).** Collego solo sbarchi vicini (≤ 25 m) dentro lo stesso involucro, per non far camminare sulla strada del Kiss&Ride.
- **Banchine di testa Ovest ed Est**: nessuna via OSM ci entra. Collegamento per prossimità (≤ 25 m dal bordo), annotato in `info.accessDerivation`.
- **Due POI** (Chef Express nella hall AV, Yuzuya) sono collegati con un tratto finale approssimato.

## Nomi degli ascensori dalla planimetria GS
- n.1–n.4: l'ascensore L0–S che sta dentro la banchina delle isole 10/11, 8/9, 6/7 e 4/3 → `existence: official`.
- n.5: l'unico ascensore L0–S fuori dalle banchine e a sud della banchina 1.

## Stato attuale (build del 2026-12-11)
- 1603 nodi, 8722 archi, 119 POI (9 senza posizione), 58 impianti (15 ascensori, 43 scale mobili). Dati elaborati: circa 2,8 MB.
- Dall'ingresso principale sono **raggiungibili tutti i binari tranne 1 Est e 2 Est**: la banchina OSM esiste ma non è collegata alla rete pedonale.
- **Senza scale non sono raggiungibili** 1 Est, 2 Est, 2 Ovest, 3 Ovest, 4 Ovest e 5 Ovest, anche se RFI li dà in piano o con rampa. Mancano collegamenti pedonali su OSM: da rilevare.
- Esempio Ingresso principale → Binario 18:
  - più breve: 242 m, circa 5 min, 3 tratti approssimati;
  - senza scale: 260 m, circa 6 min, ascensori n.5 → L0–S nord → L0–K–H → H–AV, 1 tratto approssimato.

## Piano B e stato live
Ogni arco `elevator` o `escalator` ha un `assetId` stabile (`elev-n<osm>`, `esc-w<osm>`). `Router.planB(from, to, assetsBloccati)` ricalcola senza quegli impianti. Se non esiste alternativa restituisce `null`, e l'app lo dirà invece di inventare un percorso.
