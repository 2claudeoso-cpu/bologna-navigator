# Installare l'app su iPhone

Requisito: l'app deve essere pubblicata su un indirizzo **HTTPS** (GitHub Pages o Vercel, Fase 8). Il service worker, la bussola e i sensori di movimento non funzionano su `http://`.

1. Apri l'indirizzo dell'app in **Safari**. Le altre app di navigazione su iOS non installano le PWA allo stesso modo.
2. Aspetta che la mappa sia caricata. Poi vai in **Preferiti → Uso offline** e tocca **«Scarica per l'offline»**. Lo stato deve indicare 9/9 file.
3. Tocca il pulsante **Condividi** (il quadrato con la freccia) → **«Aggiungi alla schermata Home»** → **Aggiungi**.
4. Apri l'app dall'icona nella schermata Home: si apre a tutto schermo, con la sua schermata di avvio.
5. Prova in **modalità aereo**: mappa, ricerca e percorsi devono funzionare.

## Permessi
- **Bussola e conteggio passi**: iOS li chiede quando tocchi «Bussola» o «Navigazione a passi» nel pannello posizione. Se li neghi per errore, chiudi completamente l'app e riaprila.
- **Posizione (GPS)**: si attiva solo da «GPS (solo superficie)». Dà un indizio approssimato all'aperto.

## Aggiornamenti
Quando c'è rete, l'app scarica la nuova versione in background e la usa alla riapertura successiva.

## Limiti noti di iOS
- Safari può cancellare i dati di siti non usati per settimane. Aggiungere l'app alla schermata Home e concedere l'archiviazione persistente riduce il rischio. «Scarica per l'offline» la richiede, ma la scelta è di iOS.
- Non c'è Web Bluetooth (beacon) né lettura del Wi-Fi: la posizione è manuale o stimata con i passi (vedi `docs/posizionamento.md`).
