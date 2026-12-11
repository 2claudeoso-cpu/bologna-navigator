/**
 * PDR (pedestrian dead reckoning): passi dall'accelerometro + direzione dalla bussola,
 * a partire da una posizione nota, con aggancio al percorso o ai corridoi del grafo.
 * Funzioni pure, testate in tests/unit/pdr.test.ts.
 */

const R = 6371008.8;

/** Sposta un punto [lon, lat] di `meters` verso `bearingDeg` (da nord, senso orario). */
export function movePoint(p: [number, number], meters: number, bearingDeg: number): [number, number] {
  const b = (bearingDeg * Math.PI) / 180;
  const dLat = (meters * Math.cos(b)) / R;
  const dLon = (meters * Math.sin(b)) / (R * Math.cos((p[1] * Math.PI) / 180));
  return [p[0] + (dLon * 180) / Math.PI, p[1] + (dLat * 180) / Math.PI];
}

function toXY(p: [number, number], o: [number, number]): [number, number] {
  return [((p[0] - o[0]) * Math.PI * R * Math.cos((o[1] * Math.PI) / 180)) / 180, ((p[1] - o[1]) * Math.PI * R) / 180];
}
function fromXY(xy: [number, number], o: [number, number]): [number, number] {
  return [o[0] + (xy[0] * 180) / (Math.PI * R * Math.cos((o[1] * Math.PI) / 180)), o[1] + (xy[1] * 180) / (Math.PI * R)];
}

export interface Projection {
  point: [number, number];
  distanceM: number;
  /** metri percorsi lungo la polilinea fino al punto proiettato */
  alongM: number;
  totalM: number;
}

/** Proiezione di un punto sulla polilinea più vicina. */
export function projectOnPolyline(p: [number, number], line: Array<[number, number]>): Projection | null {
  if (line.length === 0) return null;
  if (line.length === 1) {
    const d = Math.hypot(...toXY(p, line[0]!));
    return { point: line[0]!, distanceM: d, alongM: 0, totalM: 0 };
  }
  const o = line[0]!;
  const P = toXY(p, o);
  let best: Projection | null = null;
  let along = 0;
  let total = 0;
  const segs = line.slice(1).map((b, i) => [toXY(line[i]!, o), toXY(b, o)] as const);
  for (const [a, b] of segs) total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (const [a, b] of segs) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / len2));
    const q: [number, number] = [a[0] + t * dx, a[1] + t * dy];
    const d = Math.hypot(P[0] - q[0], P[1] - q[1]);
    if (!best || d < best.distanceM) best = { point: fromXY(q, o), distanceM: d, alongM: along + t * Math.sqrt(len2), totalM: total };
    along += Math.sqrt(len2);
  }
  return best;
}

/**
 * Rilevatore di passi: picchi del modulo dell'accelerazione (con gravità) filtrato.
 * Soglie tipiche per telefono in mano: picco > 10,8 m/s², almeno 280 ms tra due passi.
 */
export class StepDetector {
  private filtered = 9.81;
  private rising = false;
  private lastPeak = -Infinity;
  private lastValue = 9.81;
  constructor(
    private readonly threshold = 10.8,
    private readonly minIntervalMs = 280,
    private readonly alpha = 0.25,
  ) {}

  /** Restituisce true se il campione chiude un passo. */
  push(ax: number, ay: number, az: number, tMs: number): boolean {
    const mag = Math.sqrt(ax * ax + ay * ay + az * az);
    this.filtered = this.alpha * mag + (1 - this.alpha) * this.filtered;
    const v = this.filtered;
    let step = false;
    if (v > this.lastValue) this.rising = true;
    else if (this.rising && v < this.lastValue) {
      // massimo locale appena superato
      if (this.lastValue > this.threshold && tMs - this.lastPeak >= this.minIntervalMs) {
        step = true;
        this.lastPeak = tMs;
      }
      this.rising = false;
    }
    this.lastValue = v;
    return step;
  }
}

export const DEFAULT_STEP_M = 0.7;
/** Oltre questa distanza dal percorso l'aggancio non si applica (l'utente è fuori percorso). */
export const SNAP_MAX_M = 12;
