import type { Feature, FeatureCollection, Polygon, MultiPolygon, Position as GPos } from "geojson";
import type { Asset, Level } from "../data/schema";
import type { LevelData } from "../data/load";
import type { Instruction } from "../routing/instructions";
import { movePoint } from "../position/pdr";

/**
 * Vista 3D con i fill-extrusion di MapLibre (Three.js non serve: i piani sono prismi piatti
 * e i collegamenti verticali colonne). I piani sono impilati con una spaziatura ESAGERATA e
 * uniforme di 35 m, non in scala: le quote reali (0, ≈−5, −7, −15, −23 m) renderebbero
 * illeggibili sottopassaggi e Kiss&Ride, distanti solo 2 m, e su una stazione lunga ~600 m
 * piani a pochi metri si sovrapporrebbero visivamente. L'interfaccia lo dichiara.
 */
export const LEVEL_SPACING_M = 35;
export const LEVEL_ORDER: Level[] = ["AV", "H", "K", "S", "L0"]; // dal basso verso l'alto
export const LEVEL_BASE: Record<Level, number> = Object.fromEntries(LEVEL_ORDER.map((l, i) => [l, i * LEVEL_SPACING_M])) as Record<Level, number>;

/** Spessore (m) dei prismi per tipo di elemento. */
const THICK: Record<string, number> = {
  building: 3,
  platform: 1.2,
  room: 3,
  "indoor-room": 3,
  "indoor-corridor": 0.4,
  "indoor-area": 0.4,
  "indoor-yes": 0.4,
  "pedestrian-area": 0.3,
  "hall-envelope": 0.3,
  "indoor-column": 4,
};

/** Larghezza (m) dei nastri per le linee. */
const LINE_W: Record<string, number> = { path: 1.2, steps: 1.6, escalator: 1.4 };

export interface Props3D {
  level: Level | "vertical";
  kind: string;
  base: number;
  top: number;
  name?: string;
}

type F3 = Feature<Polygon | MultiPolygon, Props3D>;

export function buildStack(levels: Record<Level, LevelData>, assets: Asset[]): FeatureCollection<Polygon | MultiPolygon, Props3D> {
  const out: F3[] = [];
  for (const l of LEVEL_ORDER) {
    const base = LEVEL_BASE[l];
    for (const f of levels[l].features) {
      const g = f.geometry;
      const kind = String(f.properties?.kind ?? "");
      // percorsi, scale e scale mobili: nastri sottili (il Kiss&Ride su OSM ha solo questi)
      if (g?.type === "LineString" && LINE_W[kind] !== undefined) {
        const lv = f.properties?.levels as Level[] | undefined;
        if (lv && lv[0] !== l) continue;
        const cs = g.coordinates as Array<[number, number]>;
        for (let k = 0; k < cs.length - 1; k++) {
          if (cs[k]![0] === cs[k + 1]![0] && cs[k]![1] === cs[k + 1]![1]) continue;
          out.push({ type: "Feature", geometry: segmentRect(cs[k]!, cs[k + 1]!, LINE_W[kind]!), properties: { level: l, kind, base, top: base + 0.25 } });
        }
        continue;
      }
      if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon")) continue;
      const t = THICK[kind];
      if (t === undefined) continue;
      // edifici di superficie solo sul loro piano; i multilivello (es. scale) solo sul primo piano elencato
      const lv = f.properties?.levels as Level[] | undefined;
      if (lv && lv[0] !== l) continue;
      out.push({ type: "Feature", geometry: g, properties: { level: l, kind, base, top: base + t, name: f.properties?.name as string | undefined } });
    }
  }
  // collegamenti verticali: colonne tra il piano più basso e il più alto serviti
  for (const a of assets) {
    const bases = a.levels.map((l) => LEVEL_BASE[l]);
    const lo = Math.min(...bases);
    const hi = Math.max(...bases);
    out.push({
      type: "Feature",
      geometry: square(a.coord, a.type === "elevator" ? 2.6 : 1.4),
      properties: { level: "vertical", kind: a.type, base: lo, top: hi + 3, name: a.name },
    });
  }
  return { type: "FeatureCollection", features: out };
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

/** Rettangolo largo `w` metri attorno al segmento a→b (per il percorso in 3D). */
export function segmentRect(a: [number, number], b: [number, number], w: number): Polygon {
  const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const brg = (Math.atan2((b[0] - a[0]) * Math.cos(lat), b[1] - a[1]) * 180) / Math.PI;
  const p1 = movePoint(a, w / 2, brg - 90);
  const p2 = movePoint(b, w / 2, brg - 90);
  const p3 = movePoint(b, w / 2, brg + 90);
  const p4 = movePoint(a, w / 2, brg + 90);
  return { type: "Polygon", coordinates: [[p1, p2, p3, p4, p1] as GPos[]] };
}

/** Percorso in 3D: nastri sui piani + colonne nei cambi di piano. */
export function routeStack(ins: Instruction[] | null, activeIdx: number | null): FeatureCollection<Polygon, Props3D & { active: boolean }> {
  const feats: Array<Feature<Polygon, Props3D & { active: boolean }>> = [];
  for (const i of ins ?? []) {
    const active = activeIdx === i.index;
    if (i.toLevel) {
      const lo = Math.min(LEVEL_BASE[i.level], LEVEL_BASE[i.toLevel]);
      const hi = Math.max(LEVEL_BASE[i.level], LEVEL_BASE[i.toLevel]);
      feats.push({ type: "Feature", geometry: square(i.coords[0]!, 3.2), properties: { level: "vertical", kind: "route-vertical", base: lo + 1.2, top: hi + 2, active } });
      continue;
    }
    const base = LEVEL_BASE[i.level] + 1.3;
    for (let k = 0; k < i.coords.length - 1; k++) {
      feats.push({ type: "Feature", geometry: segmentRect(i.coords[k]!, i.coords[k + 1]!, 2.2), properties: { level: i.level, kind: i.approximate ? "route-approx" : "route", base, top: base + 0.8, active } });
    }
  }
  return { type: "FeatureCollection", features: feats };
}

/** La mia posizione in 3D: colonnina sul piano corrente. */
export function meStack(p: { coord: [number, number]; level: Level } | null): FeatureCollection<Polygon, Props3D> {
  if (!p) return { type: "FeatureCollection", features: [] };
  const base = LEVEL_BASE[p.level];
  return { type: "FeatureCollection", features: [{ type: "Feature", geometry: square(p.coord, 3), properties: { level: p.level, kind: "me", base, top: base + 6 } }] };
}
