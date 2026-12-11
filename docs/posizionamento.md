# Posizionamento e dati live — decisioni (2026-12-11)

## Cosa non si può fare in una PWA su iPhone
- **Leggere il Wi-Fi** (reti e potenza del segnale): nessuna API in Safari. Anche un'app nativa iOS richiede permessi speciali di Apple.
- **Web Bluetooth (beacon)**: non esiste in Safari iOS.
- **Frecce in realtà aumentata sulla fotocamera**: WebXR non è supportato su Safari iOS. Servirebbe un'app nativa con ARKit.

## Cosa si fa
1. **Manuale**: tocco sulla mappa o su un POI ("sono all'ascensore n.3"). Badge "manuale".
2. **GPS** (`navigator.geolocation`): solo come indizio in superficie (10–50 m), con cerchio di precisione. Mai usato per dedurre il piano. Badge "rilevata".
3. **PDR, navigazione a passi**: si parte da una posizione nota, si contano i passi (DeviceMotion) e si segue la bussola (`webkitCompassHeading`, permesso iOS su gesto). La posizione viene agganciata agli archi del grafo. I cambi di piano si deducono dall'arco verticale percorso. Il riallineamento avviene sui punti di riferimento (`landmark` nei nodi). Deriva prevista: 5–10 % della distanza.
4. **QR o beacon futuri**: interfaccia `PositionProvider`. Richiedono l'autorizzazione del gestore per installarli.

## Stato degli impianti
- **Fonte ufficiale verificata:** la pagina RFI "Stato ascensori e rampe".
  - Non è in tempo reale: elenca le variazioni oltre le 24 ore.
  - Riguarda solo ascensori e rampe.
  - Riporta "aggiornato il 14/03/2021".
  - Nessuna API.
- **Grandi Stazioni**: segnala i guasti solo su totem e call center.
- **Piano:**
  - un piccolo server intermediario (serverless) che legge le fonti pubbliche e restituisce JSON. Richiede l'account dell'utente: da chiedere prima;
  - un tasto "segnala guasto" che esclude subito l'impianto (`Router.planB`).

  L'app resta utilizzabile offline e mostra l'ora dell'ultimo aggiornamento.
