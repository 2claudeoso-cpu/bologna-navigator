import type { Level } from "../data/schema";

/**
 * Posizione dell'utente. `source` determina il badge sempre visibile:
 * - manual: impostata toccando la mappa o un POI ("manuale")
 * - gps: Geolocation del browser, solo come indizio in superficie ("rilevata", con precisione)
 * - pdr: stimata contando i passi da un punto noto ("stimata")
 * - qr / beacon: provider futuri ("rilevata")
 */
export type PositionSource = "manual" | "gps" | "pdr" | "qr" | "beacon";

export interface UserPosition {
  coord: [number, number];
  level: Level;
  source: PositionSource;
  /** raggio di incertezza in metri, se noto */
  accuracyM?: number;
  /** il piano non viene dal sensore (GPS): è quello scelto dall'utente */
  levelAssumed?: boolean;
  updatedAt: number;
  label?: string;
}

/** Interfaccia comune per sorgenti di posizione (GPS, QR, beacon). Il PDR è separato perché parte da una posizione nota. */
export interface PositionProvider {
  readonly id: PositionSource;
  readonly label: string;
  /** false con motivo, se la piattaforma non lo supporta */
  available(): { ok: true } | { ok: false; reason: string };
  start(onUpdate: (p: Omit<UserPosition, "level" | "updatedAt"> & { level?: Level }) => void, onError: (msg: string) => void): void;
  stop(): void;
}

export function badgeFor(p: UserPosition | null): { label: string; tone: "manual" | "detected" | "estimated" | "none" } {
  if (!p) return { label: "Posizione non impostata", tone: "none" };
  switch (p.source) {
    case "manual":
      return { label: "Manuale", tone: "manual" };
    case "pdr":
      return { label: "Stimata (passi)", tone: "estimated" };
    default:
      return { label: p.accuracyM ? `Rilevata ±${Math.round(p.accuracyM)} m` : "Rilevata", tone: "detected" };
  }
}
