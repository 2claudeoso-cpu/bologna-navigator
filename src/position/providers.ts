import type { PositionProvider } from "./types";

/**
 * GPS del browser. In stazione dà solo un indizio in superficie (10–50 m) e NON conosce il piano:
 * il piano resta quello scelto dall'utente (levelAssumed). Sottoterra di solito non funziona.
 */
export class GeolocationProvider implements PositionProvider {
  readonly id = "gps" as const;
  readonly label = "GPS (solo superficie)";
  private watch: number | null = null;

  available() {
    if (!("geolocation" in navigator)) return { ok: false as const, reason: "Il browser non offre la geolocalizzazione." };
    if (!window.isSecureContext) return { ok: false as const, reason: "La geolocalizzazione richiede HTTPS." };
    return { ok: true as const };
  }

  start(onUpdate: Parameters<PositionProvider["start"]>[0], onError: (m: string) => void) {
    this.stop();
    this.watch = navigator.geolocation.watchPosition(
      (p) => onUpdate({ coord: [p.coords.longitude, p.coords.latitude], source: "gps", accuracyM: p.coords.accuracy, levelAssumed: true }),
      (e) => onError(e.code === e.PERMISSION_DENIED ? "Permesso di posizione negato." : e.code === e.TIMEOUT ? "Posizione non disponibile (tempo scaduto)." : "Posizione non disponibile qui."),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }

  stop() {
    if (this.watch !== null) navigator.geolocation.clearWatch(this.watch);
    this.watch = null;
  }
}

/** QR code fissi in stazione: interfaccia pronta, richiede cartelli installati con l'autorizzazione del gestore. */
export class QrProvider implements PositionProvider {
  readonly id = "qr" as const;
  readonly label = "QR code di stazione";
  available() {
    return { ok: false as const, reason: "Nessun QR di posizione installato in stazione (richiede l'autorizzazione di Grandi Stazioni/RFI)." };
  }
  start(_u: Parameters<PositionProvider["start"]>[0], onError: (m: string) => void) {
    onError(this.available().reason);
  }
  stop() {}
}

/** Beacon Bluetooth: Web Bluetooth non esiste su Safari iOS; servirebbe un'app nativa. */
export class BeaconProvider implements PositionProvider {
  readonly id = "beacon" as const;
  readonly label = "Beacon Bluetooth";
  available() {
    return { ok: false as const, reason: "Web Bluetooth non è disponibile su Safari iOS: i beacon richiedono un'app nativa e impianti installati in stazione." };
  }
  start(_u: Parameters<PositionProvider["start"]>[0], onError: (m: string) => void) {
    onError(this.available().reason);
  }
  stop() {}
}
