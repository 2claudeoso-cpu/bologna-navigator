# Fonti e affidabilità per livello

Stato al 2026-12-11. I dettagli di ogni fonte sono in [data/sources/notes.md](../data/sources/notes.md).

## Sintesi
- **Geometria reale = OpenStreetMap.** Copre tutti e 5 i livelli con banchine, ascensori, scale mobili, corridoi e locali, ognuno con il tag `level`.
- **Planimetria GS = schematica.** Il disegno non è in scala: i rapporti di lunghezza differiscono di 2,35 volte rispetto a OSM e le banchine sono disegnate tutte uguali. Serve come conferma ufficiale di **esistenza e ordine** (isole, ascensori n.1–n.5, sottopassaggi, servizi nel fabbricato). Non la georeferenzio: un'affine non può correggere un disegno schematico.
- **RFI, FS e GS = esistenza ufficiale** (binari, accessibilità, servizi, quote dei livelli AV). Non danno posizioni.
- Quindi `position: derived` vale solo dove la geometria viene da OSM. `existence: official` vale dove RFI, FS o GS confermano l'elemento; altrimenti resta `secondary` (solo OSM).
- **Coordinate:** WGS84 direttamente da OSM. Non serve un sistema locale.

## Mappatura dei livelli
| App | Quota | Fonte quota | Livello OSM |
|---|---|---|---|
| L0 piano binari | 0 m | — | `0` |
| S sottopassaggi | non dichiarata (≈ −5 m?) | **nessuna fonte**: quota approssimata | `-1` |
| K Kiss&Ride | −7 m | FS | `-2` |
| H hall AV | −15 m | FS | `-3` |
| AV binari 16–19 | ≈ −23 m | FS | `-4` |

## Per gruppo di elementi
| Gruppo | Esistenza | Geometria | Cosa resta approssimato o aperto |
|---|---|---|---|
| Binari 1, 3, 4, 6–11 | official (RFI) + GS | **derived** (banchine OSM) | — |
| Binario 2 | official (RFI, con ascensore) | **assente su OSM** | Posizione sconosciuta. Lo marco `unverified` senza geometria finché non c'è un rilievo. Non lo disegno. |
| Binario 5 (principale) | **non confermato**: RFI cita solo 5 Ovest, OSM non lo ha | — | Ipotesi: non esiste (porterebbe il totale a 21). La ricerca lo segnalerà come "da verificare". |
| 1–7 Ovest, 1–4 Est | official (RFI) | derived (OSM) | La banchina 6/7 Ovest e quelle Est 1/2 e 3/4 sono condivise: corretto, non è un errore. |
| Binari AV 16–19 | official (RFI AV, FS) | derived (OSM, livello −4) | — |
| Ascensori L0↔S (isole + fabbricato) | official (GS n.1–n.5, RFI) | derived (OSM, 6 nodi) | L'ascensore a nord (44.50710) c'è solo su OSM: `secondary`. |
| Ascensori S↔K, K/H, H↔AV | secondary (OSM); RFI AV conferma "ascensore fino al binario" | derived (OSM) | Livelli collegati presi dai tag OSM. |
| Scale mobili | secondary (OSM); GS solo in legenda | derived (OSM, 43 vie con verso) | Il verso di marcia può cambiare: lo indico come informativo. |
| Scale fisse | secondary (OSM) | derived (OSM) | — |
| Sottopassaggi (3) | official (GS, tratteggi) + secondary (ferrovie.it, non riletto) | derived (corridoi OSM a −1) | Larghezze dai poligoni indoor OSM, dove ci sono. |
| Corridoi e locali indoor | secondary (OSM) | derived | Copertura indoor OSM da verificare livello per livello in Fase 2. |
| Servizi del fabbricato (biglietterie, farmacia, edicola, bar…) | official (RFI elenco) + secondary (OSM, posizione) | derived (OSM) | Le insegne commerciali cambiano spesso: il dato OSM è del 2026-07. |
| Area d'attesa, Polfer, totem (L0) | official (GS) | **approximate**: solo icona sullo schema GS, da riportare a mano sul fabbricato OSM | Nessuna geometria reale. |
| Sala Blu | official (RFI: orari) | **approximate**: posizione assente sia su GS che su OSM | Da rilevare. |
| Bagni | official (RFI, FS) | derived dove OSM li ha (−1 accessibili); approximate altrove | Su OSM mancano i bagni della hall AV. |
| Servizi hall AV | official (FS) | derived solo dove OSM li ha (Chef Express); **approximate** per biglietterie self, desk info ed edicola | Da rilevare. |
| Kiss&Ride (−7 m) | official (FS) ma "non ancora operativo" per FS; OSM mappa parcheggio e taxi | derived (OSM) | Stato operativo da verificare: in app lo indico con un avviso. |
| Ingressi (storica, via de' Carracci, Ponte Matteotti) | official (FS) | derived (OSM entrance) | Da associare uno per uno ai nodi OSM in Fase 2. |
| Taxi, bus, terminal aeroporto | official (GS) + secondary (OSM) | derived (OSM) | — |

## Fonti non disponibili
- Non esistono planimetrie GS pubbliche oltre il piano terra: niente piano −1, Kiss&Ride, hall o binari AV.
- Lo stato in tempo reale di ascensori e rampe (pagina RFI dedicata) non è stato letto ed è fuori dall'uso offline.
- La pagina ferrovie.it del 2013 sui sottopassaggi non è stata riletta.
