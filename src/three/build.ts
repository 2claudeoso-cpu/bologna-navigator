import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Feature, Polygon, MultiPolygon, Position as GPos } from "geojson";
import type { AppData } from "../data/load";
import type { Level, Stair3D } from "../data/schema";
import { DEPTH_M, LEVEL_ORDER, Z_OFFSET, buildStack, stairFeatures, type Props3D } from "../map/stack3d";

/**
 * Modello 3D della stazione in coordinate locali (metri): x = est, y = quota vera (0 … −23 m),
 * z = −nord. Tutta la geometria viene dai dati (livelli OSM, stairs3d.json, impianti): qui si
 * aggiungono solo dettagli "di disegno" derivati da quella geometria (rotaie lungo i binari OSM,
 * linea gialla lungo il bordo delle banchine OSM, pareti sul perimetro dei locali OSM).
 * Misure standard dichiarate: scartamento 1,435 m, linea gialla a 0,6 m dal bordo, pareti alte 1,2 m
 * (spaccato, non l'altezza reale), banchine alte 0,55 m.
 */

export const ORIGIN: [number, number] = [11.3428, 44.5063];
const R = 6371008.8;
const KX = (Math.PI / 180) * R * Math.cos((ORIGIN[1] * Math.PI) / 180);
const KY = (Math.PI / 180) * R;

/** lon/lat → [est, nord] in metri dall'origine */
export function en(c: readonly number[]): [number, number] {
  return [(c[0]! - ORIGIN[0]) * KX, (c[1]! - ORIGIN[1]) * KY];
}
/** lon/lat + quota → punto della scena */
export function v3(c: readonly number[], y: number) {
  const [e, n] = en(c);
  return new THREE.Vector3(e, y, -n);
}

export const COLORS = {
  bg: 0xeef0f3,
  slab: 0xe2e6eb,
  floorPath: 0xf7f8fa,
  platform: 0xd3dceb,
  yellow: 0xf2c200,
  rail: 0x5d636c,
  ballast: 0xb8b0a2,
  wall: 0xf5f6f8,
  column: 0xc4cad3,
  building: 0xe3e6ea,
  stationBuilding: 0xc9d6ea,
  stairTread: 0xb07a4f,
  steel: 0x3a3f47,
  escStep: 0x6b7480,
  glass: 0x9fc3ea,
  elevator: 0x8fb4e0,
  approx: 0xd97a00,
  edge: 0x1b1f26,
  route: 0xd97a00,
  me: 0x2a7de1,
} as const;

type Bucket = Map<string, THREE.BufferGeometry[]>;
const push = (b: Bucket, k: string, g: THREE.BufferGeometry) => {
  const a = b.get(k);
  if (a) a.push(g);
  else b.set(k, [g]);
};

/** Poligono GeoJSON (lon/lat) → prisma tra le quote y0 e y1. */
export function prism(rings: GPos[][], y0: number, y1: number): THREE.BufferGeometry | null {
  const toV2 = (r: GPos[]) => r.map((c) => new THREE.Vector2(...en(c)));
  const outer = toV2(rings[0]!);
  if (outer.length < 4) return null;
  const shape = new THREE.Shape(outer);
  for (const h of rings.slice(1)) shape.holes.push(new THREE.Path(toV2(h)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, y1 - y0), bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

/** Trave lungo il segmento a→b (coordinate [est, nord]), larga w, tra le quote y0 e y1. */
export function beam(a: [number, number], b: [number, number], w: number, y0: number, y1: number): THREE.BufferGeometry | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return null;
  const g = new THREE.BoxGeometry(len, Math.max(0.01, y1 - y0), w);
  g.rotateY(Math.atan2(dy, dx)); // asse x della scatola lungo a→b (z = −nord)
  g.translate((a[0] + b[0]) / 2, (y0 + y1) / 2, -(a[1] + b[1]) / 2);
  return g;
}

/** Ring in [est, nord], orientato in senso antiorario (per avere la normale interna a sinistra). */
function ccw(r: Array<[number, number]>) {
  let s = 0;
  for (let i = 0; i < r.length - 1; i++) s += r[i]![0] * r[i + 1]![1] - r[i + 1]![0] * r[i]![1];
  return s >= 0 ? r : r.slice().reverse();
}

const ys = (p: Props3D) => ({ y0: p.base - Z_OFFSET, y1: p.top - Z_OFFSET });

export interface LevelModel {
  level: Level;
  group: THREE.Group;
  materials: THREE.Material[];
  /** mesh su cui un tocco seleziona il piano */
  pickables: THREE.Object3D[];
  labels: THREE.Object3D[];
}

export interface VerticalLink {
  levels: Level[];
  group: THREE.Group;
  materials: THREE.Material[];
}

export interface StationModel {
  root: THREE.Group;
  levels: Record<Level, LevelModel>;
  vertical: THREE.Group;
  links: VerticalLink[];
  /** centro di ogni piano (per inquadrarlo) */
  centers: Record<Level, THREE.Vector3>;
  /** ingombro orizzontale di ogni piano (per tenere l'inquadratura sul piano) */
  boxes: Record<Level, THREE.Box3>;
}

function mat(color: number, opts: Partial<THREE.MeshLambertMaterialParameters> = {}) {
  return new THREE.MeshLambertMaterial({ color, ...opts });
}

function addBuckets(target: THREE.Group, b: Bucket, materials: Record<string, THREE.Material>, edgeMat: THREE.LineBasicMaterial | null, edgeKinds: Set<string>, collect: THREE.Material[], pickables?: THREE.Object3D[]) {
  for (const [k, list] of b) {
    if (!list.length) continue;
    const merged = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    for (const g of list) g.dispose();
    if (!merged) continue;
    merged.computeVertexNormals();
    const m = materials[k]!;
    const mesh = new THREE.Mesh(merged, m);
    mesh.userData.kind = k;
    target.add(mesh);
    if (!collect.includes(m)) collect.push(m);
    if (pickables && (k === "slab" || k === "platform" || k === "floorPath" || k === "approxFloor" || k === "corridor")) pickables.push(mesh);
    if (edgeMat && edgeKinds.has(k)) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(merged, 28), edgeMat);
      e.userData.kind = k;
      target.add(e);
    }
  }
}

/**
 * Costruisce il modello. `labelFor` crea l'etichetta HTML di un binario (CSS2DObject),
 * passata da fuori per non legare questo modulo al renderer delle etichette.
 */
export interface LabelMakers {
  platform: (text: string, suffix?: string) => THREE.Object3D;
  zone: (text: string, approximate?: boolean) => THREE.Object3D;
}

export function buildStation(data: AppData, stairs: Stair3D[], makers: LabelMakers): StationModel {
  const root = new THREE.Group();
  const stack = buildStack(data.levels, data.assets.assets); // qui servono solo i vani ascensore
  const stationOsm = new Set(data.landmarks.station.buildings);
  const roofs = new Set(data.landmarks.station.roofs ?? []);
  const levels = {} as Record<Level, LevelModel>;
  const centers = {} as Record<Level, THREE.Vector3>;
  const boxes = {} as Record<Level, THREE.Box3>;

  for (const l of LEVEL_ORDER) {
    const y = DEPTH_M[l];
    const b: Bucket = new Map();
    const group = new THREE.Group();
    group.name = `level-${l}`;
    const box = new THREE.Box3();
    const extraMats: THREE.Material[] = [];

    for (const f of data.levels[l].features) {
      const kind = String(f.properties?.kind ?? "");
      const g = f.geometry;
      if (!g) continue;
      // binari: massicciata + due rotaie (scartamento standard 1,435 m) lungo la linea OSM
      if (kind === "rail" && g.type === "LineString") {
        const cs = (g.coordinates as GPos[]).map(en);
        for (let i = 0; i < cs.length - 1; i++) {
          const a = cs[i]!;
          const c = cs[i + 1]!;
          const bal = beam(a, c, 2.8, y - 0.05, y + 0.05);
          if (bal) push(b, "ballast", bal);
          const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
          if (len < 0.05) continue;
          const nx = -(c[1] - a[1]) / len;
          const ny = (c[0] - a[0]) / len;
          for (const s of [0.7175, -0.7175]) {
            const r = beam([a[0] + nx * s, a[1] + ny * s], [c[0] + nx * s, c[1] + ny * s], 0.08, y + 0.05, y + 0.2);
            if (r) push(b, "rail", r);
          }
        }
        continue;
      }
      // percorsi a piedi: strisce di pavimento (al Kiss&Ride OSM ha solo queste)
      if (kind === "path" && g.type === "LineString" && l !== "L0") {
        const cs = (g.coordinates as GPos[]).map(en);
        for (let i = 0; i < cs.length - 1; i++) {
          const s = beam(cs[i]!, cs[i + 1]!, 2.2, y - 0.08, y);
          if (s) push(b, "floorPath", s);
        }
        continue;
      }
      if (g.type !== "Polygon" && g.type !== "MultiPolygon") continue;
      const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
      const lv = f.properties?.levels as Level[] | undefined;
      if (lv && lv[0] !== l) continue;
      for (const rings of polys) {
        for (const c of rings[0]!) box.expandByPoint(v3(c, y));
        if (kind === "platform") {
          const p = prism(rings, y, y + 0.55);
          if (p) push(b, "platform", p);
          // linea gialla a 0,6 m dal bordo, sul piano della banchina
          const ring = ccw((rings[0] as GPos[]).map(en));
          for (let i = 0; i < ring.length - 1; i++) {
            const a = ring[i]!;
            const c = ring[i + 1]!;
            const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
            if (len < 2) continue;
            const nx = -(c[1] - a[1]) / len;
            const ny = (c[0] - a[0]) / len;
            const yl = beam([a[0] + nx * 0.6, a[1] + ny * 0.6], [c[0] + nx * 0.6, c[1] + ny * 0.6], 0.12, y + 0.55, y + 0.57);
            if (yl) push(b, "yellow", yl);
          }
        } else if (kind === "building" && roofs.has(String(f.properties?.osm ?? ""))) {
          // pensilina (building=roof OSM): lastra sottile a 4 m, la banchina resta visibile sotto
          const p = prism(rings, y + 4, y + 4.25);
          if (p) push(b, "canopy", p);
        } else if (kind === "building") {
          const st = stationOsm.has(String(f.properties?.osm ?? ""));
          const p = prism(rings, y, y + (st ? 9 : 6));
          if (p) push(b, st ? "stationBuilding" : "building", p);
        } else if (kind === "indoor-room" || kind === "room") {
          const p = prism(rings, y - 0.12, y);
          if (p) push(b, "slab", p);
          const ring = (rings[0] as GPos[]).map(en);
          for (let i = 0; i < ring.length - 1; i++) {
            const w = beam(ring[i]!, ring[i + 1]!, 0.15, y, y + 1.2);
            if (w) push(b, "wall", w);
          }
        } else if (kind === "indoor-column") {
          const p = prism(rings, y, y + 3.2);
          if (p) push(b, "column", p);
        } else if (kind === "hall-envelope") {
          // ingombro stimato: pavimento tenue + contorno tratteggiato in arancio (non è un pavimento mappato)
          const fl = prism(rings, y - 0.1, y - 0.02);
          if (fl) push(b, "approxFloor", fl);
          const pts = (rings[0] as GPos[]).map((c) => v3(c, y + 0.05));
          const dm = new THREE.LineDashedMaterial({ color: COLORS.approx, dashSize: 3, gapSize: 2 });
          extraMats.push(dm);
          const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), dm);
          line.computeLineDistances();
          group.add(line);
        } else if (kind === "pedestrian-area" || kind === "indoor-corridor" || kind === "indoor-yes" || kind === "indoor-area") {
          // corridoi e aree pedonali: pavimento chiaro con contorno (si distinguono dai locali)
          const p = prism(rings, y - 0.1, y);
          if (p) push(b, "corridor", p);
        }
      }
    }
    for (const f of data.levels[l].features) {
      if (f.geometry?.type === "LineString") for (const c of f.geometry.coordinates) box.expandByPoint(v3(c, y));
    }

    const materials: THREE.Material[] = [];
    const M: Record<string, THREE.Material> = {
      slab: mat(COLORS.slab),
      floorPath: mat(COLORS.floorPath),
      platform: mat(COLORS.platform),
      yellow: mat(COLORS.yellow),
      rail: mat(COLORS.rail),
      ballast: mat(COLORS.ballast),
      wall: mat(COLORS.wall),
      column: mat(COLORS.column),
      building: mat(COLORS.building),
      stationBuilding: mat(COLORS.stationBuilding),
      approxFloor: mat(0xf1e6d6),
      corridor: mat(0xfbfbfc),
      canopy: mat(0xb9c6d6, { transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    };
    const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.edge, transparent: true, opacity: 0.55 });
    materials.push(edgeMat, ...extraMats);
    const pickables: THREE.Object3D[] = [];
    addBuckets(group, b, M, edgeMat, new Set(["platform", "wall", "column", "stationBuilding", "slab", "corridor", "canopy"]), materials, pickables);

    // cartelli dei binari (come sulla mappa) sopra le banchine
    const labels: THREE.Object3D[] = [];
    const groups = new Map<string, string[]>();
    for (const p of data.pois.pois) {
      if (p.level !== l || p.category !== "platform" || !p.geometry) continue;
      const k = p.geometry.coordinates.join(",");
      groups.set(k, [...(groups.get(k) ?? []), p.name]);
    }
    for (const [k, names] of groups) {
      const c = k.split(",").map(Number);
      const suffix = names[0]!.match(/(Ovest|Est)$/)?.[1];
      const text = names.map((n) => n.replace(/^Binario /, "").replace(/ (Ovest|Est)$/, "")).join(" ");
      const o = makers.platform(text, suffix);
      o.position.copy(v3(c, y + 2.2));
      group.add(o);
      labels.push(o);
    }

    // nomi delle zone: sul piano 0 gli edifici della stazione (landmarks), sotto il nome del piano
    if (l === "L0") {
      for (const lm of data.landmarks.landmarks) {
        if (lm.kind !== "hall" || !lm.levels.includes("L0")) continue;
        const o = makers.zone(lm.label);
        o.position.copy(v3(lm.coord, y + 10));
        group.add(o);
        labels.push(o);
      }
    } else if (!box.isEmpty()) {
      const hasEnvelope = data.levels[l].features.some((f) => f.properties?.kind === "hall-envelope");
      const o = makers.zone(data.levels[l].name + (hasEnvelope ? " (area stimata)" : ""), hasEnvelope);
      const c = box.getCenter(new THREE.Vector3());
      o.position.set(c.x, y + 3, box.min.z); // bordo nord (z = −nord), lontano dai cartelli al centro
      group.add(o);
      labels.push(o);
    }

    root.add(group);
    levels[l] = { level: l, group, materials, pickables, labels };
    boxes[l] = box.clone();
    centers[l] = box.isEmpty() ? new THREE.Vector3(0, y, 0) : box.getCenter(new THREE.Vector3()).setY(y);
  }

  // scale fisse e mobili, vani ascensore: raggruppati per piani collegati, così si evidenziano
  // solo quelli che toccano il piano corrente (geometria da stack3d, verificata nei test)
  const vertical = new THREE.Group();
  vertical.name = "vertical";
  const KIND_TO: Record<string, string> = { "stair-step": "stairTread", "esc-step": "escStep", handrail: "steel", "esc-glass": "glass", elevator: "elevator" };
  const byKey = new Map<string, { levels: Level[]; b: Bucket }>();
  const add = (levels: Level[], f: Feature<Polygon | MultiPolygon, Props3D>) => {
    const key = KIND_TO[f.properties.kind];
    if (!key) return;
    const k = levels.join("|");
    let e = byKey.get(k);
    if (!e) byKey.set(k, (e = { levels, b: new Map() }));
    const { y0, y1 } = ys(f.properties);
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const rings of polys) {
      const p = prism(rings, y0, y1);
      if (p) push(e.b, key, p);
    }
  };
  for (const st of stairs) for (const f of stairFeatures(st)) add(st.levels, f);
  for (const f of stack.features as Array<Feature<Polygon | MultiPolygon, Props3D>>) {
    if (f.properties.kind !== "elevator") continue;
    const a = data.assets.assets.find((x) => x.name === f.properties.name);
    add(a ? a.levels : LEVEL_ORDER, f);
  }
  const links: VerticalLink[] = [];
  for (const { levels: lv, b } of byKey.values()) {
    const g = new THREE.Group();
    const materials: THREE.Material[] = [];
    const VM: Record<string, THREE.Material> = {
      stairTread: mat(COLORS.stairTread),
      escStep: mat(COLORS.escStep),
      steel: mat(COLORS.steel),
      glass: mat(COLORS.glass, { transparent: true, opacity: 0.35, depthWrite: false }),
      elevator: mat(COLORS.elevator, { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
    };
    const vEdge = new THREE.LineBasicMaterial({ color: COLORS.edge, transparent: true, opacity: 0.7 });
    materials.push(vEdge);
    addBuckets(g, b, VM, vEdge, new Set(["stairTread", "escStep", "elevator"]), materials);
    for (const m of materials) m.userData.baseOpacity = (m as THREE.Material & { opacity: number }).opacity;
    vertical.add(g);
    links.push({ levels: lv, group: g, materials });
  }
  root.add(vertical);

  return { root, levels, vertical, links, centers, boxes };
}
