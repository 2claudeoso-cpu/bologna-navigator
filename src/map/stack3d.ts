import type { Feature, FeatureCollection, Polygon, MultiPolygon, Position as GPos } from "geojson";
import type { Asset, Level, Stair3D } from "../data/schema";
import type { LevelData } from "../data/load";
import type { Instruction } from "../routing/instructions";
import { movePoint } from "../position/pdr";

/**
 * Vista 3D con i fill-extrusion di MapLibre, in SCALA VERA anche in verticale.
 * - Piani alle loro quote (graph.json → levels): 0, ≈−5 (S, approssimata), −7, −15, −23 m.
 *   MapLibre non estrude sotto zero, quindi tutto è alzato di Z_OFFSET metri: conta solo la differenza.
 * - Scale fisse e mobili (data/processed/stairs3d.json) costruite gradino per gradino, con la loro
 *   larghezza (OSM, sagoma room=stairs o standard dichiarato) e il numero di gradini (OSM o dal dislivello).
 * - Ascensori: vani vuoti (pareti sottili), non colonne piene. Lato 2,2 m: misura standard, non rilevata.
 */
export const DEPTH_M: Record<Level, number> = { L0: 0, S: -5, K: -7, H: -15, AV: -23 };
export const Z_OFFSET = 24;
export const LEVEL_ORDER: Level[] = ["AV", "H", "K", "S", "L0"]; // dal basso verso l'alto
export const LEVEL_BASE: Record<Level, number> = Object.fromEntries(LEVEL_ORDER.map((l) => [l, Z_OFFSET + DEPTH_M[l]])) as Record<Level, number>;
export const ELEVATOR_SIDE_M = 2.2;
const RISER_M = 0.16;

/** Spessore (m) dei prismi per tipo di elemento: bassi, così piani a 2 m (S e K) non si compenetrano. */
const THICK: Record<string, number> = {
  building: 3,
  platform: 0.55,
  room: 1.2,
  "indoor-room": 1.2,
  "indoor-corridor": 0.15,
  "indoor-area": 0.15,
  "indoor-yes": 0.15,
  "pedestrian-area": 0.15,
  "hall-envelope": 0.1,
  "indoor-column": 1.8,
};

/** Larghezza (m) dei nastri per i percorsi a piedi (scale e scale mobili sono costruite a parte). */
const LINE_W: Record<string, number> = { path: 1.2 };

export interface Props3D {
  level: Level | "vertical";
  kind: string;
  base: number;
  top: number;
  name?: string;
}

type F3 = Feature<Polygon | MultiPolygon, Props3D>;

export function buildStack(levels: Record<Level, LevelData>, assets: Asset[], stairs: Stair3D[] = []): FeatureCollection<Polygon | MultiPolygon, Props3D> {
  const out: F3[] = [];
  for (const l of LEVEL_ORDER) {
    const base = LEVEL_BASE[l];
    for (const f of levels[l].features) {
      const g = f.geometry;
      const kind = String(f.properties?.kind ?? "");
      if (g?.type === "LineString" && LINE_W[kind] !== undefined) {
        const cs = g.coordinates as Array<[number, number]>;
        for (let k = 0; k < cs.length - 1; k++) {
          if (cs[k]![0] === cs[k + 1]![0] && cs[k]![1] === cs[k + 1]![1]) continue;
          out.push({ type: "Feature", geometry: segmentRect(cs[k]!, cs[k + 1]!, LINE_W[kind]!), properties: { level: l, kind, base, top: base + 0.12 } });
        }
        continue;
      }
      if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon")) continue;
      const t = THICK[kind];
      if (t === undefined) continue;
      // i multilivello (es. sagome delle scale) solo sul primo piano elencato
      const lv = f.properties?.levels as Level[] | undefined;
      if (lv && lv[0] !== l) continue;
      out.push({ type: "Feature", geometry: g, properties: { level: l, kind, base, top: base + t, name: f.properties?.name as string | undefined } });
    }
  }
  for (const s of stairs) out.push(...stairFeatures(s));
  // ascensori: vani vuoti dal piano più basso a 3 m sopra il più alto
  for (const a of assets.filter((x) => x.type === "elevator")) {
    const bases = a.levels.map((l) => LEVEL_BASE[l]);
    out.push({
      type: "Feature",
      geometry: hollowSquare(a.coord, ELEVATOR_SIDE_M, 0.18),
      properties: { level: "vertical", kind: "elevator", base: Math.min(...bases), top: Math.max(...bases) + 3, name: a.name },
    });
  }
  return { type: "FeatureCollection", features: out };
}

/** Quote di partenza e arrivo di una rampa (dal basso verso l'alto). */
export function stairZ(s: Stair3D): { z0: number; z1: number; steps: number } {
  const lo = s.levels[0]!;
  const z0 = LEVEL_BASE[lo];
  if (s.sameLevel) {
    const n = s.stepCount ?? 3;
    return { z0, z1: z0 + n * RISER_M, steps: n };
  }
  const z1 = LEVEL_BASE[s.levels[s.levels.length - 1]!];
  return { z0, z1, steps: s.stepCount ?? Math.max(3, Math.round((z1 - z0) / RISER_M)) };
}

/**
 * Una rampa gradino per gradino: ogni gradino è un blocco largo quanto la rampa, alla sua quota.
 * Scale fisse: lastra inclinata spessa 0,5 m + corrimano (se OSM non dice handrail=no).
 * Scale mobili: nastro più fitto con sotto la trave, più due balaustre in vetro alte 1 m.
 */
export function stairFeatures(s: Stair3D): F3[] {
  const out: F3[] = [];
  const { z0, z1, steps } = stairZ(s);
  const esc = s.type === "escalator";
  const pts = s.coords as Array<[number, number]>;
  const L = polyLength(pts);
  if (L < 0.5) return out;
  const n = esc ? Math.max(steps, Math.round(L / 0.45)) : steps;
  const w = s.width;
  for (let i = 0; i < n; i++) {
    const a = pointAt(pts, (L * i) / n);
    const b = pointAt(pts, (L * (i + 1)) / n);
    const top = z0 + ((z1 - z0) * (i + 1)) / n;
    out.push({ type: "Feature", geometry: segmentRect(a, b, w), properties: { level: "vertical", kind: esc ? "esc-step" : "stair-step", base: top - (esc ? 0.9 : 0.5), top } });
    const edge = (side: 1 | -1, thick: number) => {
      const off = (w / 2 - thick / 2) * side;
      return segmentRect(offset(a, b, off).a, offset(a, b, off).b, thick);
    };
    if (esc) {
      for (const side of [1, -1] as const) out.push({ type: "Feature", geometry: edge(side, 0.12), properties: { level: "vertical", kind: "esc-glass", base: top, top: top + 1.0 } });
    } else if (s.handrail !== "no") {
      for (const side of [1, -1] as const) {
        out.push({ type: "Feature", geometry: edge(side, 0.07), properties: { level: "vertical", kind: "handrail", base: top + 0.85, top: top + 0.95 } });
        // montanti circa ogni 5 gradini, e all'inizio e alla fine della rampa
        if (i % 5 === 0 || i === n - 1) {
          const o = offset(a, b, (w / 2 - 0.05) * side);
          out.push({ type: "Feature", geometry: square(o.a, 0.06), properties: { level: "vertical", kind: "handrail", base: top, top: top + 0.95 } });
        }
      }
    }
  }
  return out;
}

function polyLength(p: Array<[number, number]>) {
  let t = 0;
  for (let i = 0; i < p.length - 1; i++) t += metres(p[i]!, p[i + 1]!);
  return t;
}

function metres(a: [number, number], b: [number, number]) {
  const k = Math.PI / 180;
  const dx = (b[0] - a[0]) * k * 6371008.8 * Math.cos(((a[1] + b[1]) / 2) * k);
  const dy = (b[1] - a[1]) * k * 6371008.8;
  return Math.hypot(dx, dy);
}

/** Punto a distanza d (m) lungo la polilinea. */
function pointAt(p: Array<[number, number]>, d: number): [number, number] {
  let acc = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const L = metres(p[i]!, p[i + 1]!);
    if (acc + L >= d && L > 0) {
      const t = (d - acc) / L;
      return [p[i]![0] + t * (p[i + 1]![0] - p[i]![0]), p[i]![1] + t * (p[i + 1]![1] - p[i]![1])];
    }
    acc += L;
  }
  return p[p.length - 1]!;
}

/** Segmento a→b spostato lateralmente di `off` metri (positivo = a destra del verso di marcia). */
function offset(a: [number, number], b: [number, number], off: number) {
  const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const brg = (Math.atan2((b[0] - a[0]) * Math.cos(lat), b[1] - a[1]) * 180) / Math.PI;
  return { a: movePoint(a, off, brg + 90) as [number, number], b: movePoint(b, off, brg + 90) as [number, number] };
}

/** Quadrato di lato `side` metri centrato in `c`. */
export function square(c: [number, number], side: number): Polygon {
  const h = side / 2;
  const n = movePoint(c, h, 0);
  const s = movePoint(c, h, 180);
  const nw = movePoint(n, h, 270);
  const ne = movePoint(n, h, 90);
  const se = movePoint(s, h, 90);
  const sw = movePoint(s, h, 270);
  return { type: "Polygon", coordinates: [[nw, ne, se, sw, nw]] };
}

/** Quadrato vuoto (vano): anello esterno e foro interno, pareti spesse `wall` metri. */
export function hollowSquare(c: [number, number], side: number, wall: number): Polygon {
  const outer = square(c, side).coordinates[0]!;
  const inner = square(c, side - 2 * wall).coordinates[0]!.slice().reverse();
  return { type: "Polygon", coordinates: [outer, inner] };
}

/** Rettangolo largo `w` metri attorno al segmento a→b. */
export function segmentRect(a: [number, number], b: [number, number], w: number): Polygon {
  const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const brg = (Math.atan2((b[0] - a[0]) * Math.cos(lat), b[1] - a[1]) * 180) / Math.PI;
  const p1 = movePoint(a, w / 2, brg - 90);
  const p2 = movePoint(b, w / 2, brg - 90);
  const p3 = movePoint(b, w / 2, brg + 90);
  const p4 = movePoint(a, w / 2, brg + 90);
  return { type: "Polygon", coordinates: [[p1, p2, p3, p4, p1] as GPos[]] };
}

/** Percorso in 3D: nastri sui piani; nei cambi di piano un nastro inclinato (scale) o una colonna (ascensore). */
export function routeStack(ins: Instruction[] | null, activeIdx: number | null): FeatureCollection<Polygon, Props3D & { active: boolean }> {
  const feats: Array<Feature<Polygon, Props3D & { active: boolean }>> = [];
  for (const i of ins ?? []) {
    const active = activeIdx === i.index;
    if (i.toLevel) {
      const za = LEVEL_BASE[i.level];
      const zb = LEVEL_BASE[i.toLevel];
      const a = i.coords[0]!;
      const b = i.coords[i.coords.length - 1]!;
      if (i.type === "elevator" || metres(a, b) < 1.5) {
        feats.push({ type: "Feature", geometry: square(a, 1.2), properties: { level: "vertical", kind: "route-vertical", base: Math.min(za, zb) + 0.3, top: Math.max(za, zb) + 1.5, active } });
        continue;
      }
      const n = 24;
      for (let k = 0; k < n; k++) {
        const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as [number, number];
        const q = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n] as [number, number];
        const z = za + ((zb - za) * (k + 0.5)) / n + 1.1;
        feats.push({ type: "Feature", geometry: segmentRect(p, q, 0.9), properties: { level: "vertical", kind: "route-vertical", base: z, top: z + 0.35, active } });
      }
      continue;
    }
    const base = LEVEL_BASE[i.level] + 0.6;
    for (let k = 0; k < i.coords.length - 1; k++) {
      feats.push({ type: "Feature", geometry: segmentRect(i.coords[k]!, i.coords[k + 1]!, 1.6), properties: { level: i.level, kind: i.approximate ? "route-approx" : "route", base, top: base + 0.35, active } });
    }
  }
  return { type: "FeatureCollection", features: feats };
}

/** La mia posizione in 3D: colonnina alta come una persona sul piano corrente. */
export function meStack(p: { coord: [number, number]; level: Level } | null): FeatureCollection<Polygon, Props3D> {
  if (!p) return { type: "FeatureCollection", features: [] };
  const base = LEVEL_BASE[p.level];
  return { type: "FeatureCollection", features: [{ type: "Feature", geometry: square(p.coord, 0.9), properties: { level: p.level, kind: "me", base, top: base + 1.8 } }] };
}
