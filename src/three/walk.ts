import * as THREE from "three";
import type { EdgeType, Graph, GraphEdge, GraphNode, Level } from "../data/schema";
import { DEPTH_M } from "../map/stack3d";
import { FLOOR, fmtFloor } from "../data/floors";
import { v3 } from "./build";

/**
 * Vista "omino": si cammina sul grafo di navigazione a 1,6 m di altezza, come in Street View.
 * Da ogni punto si offrono pochi "passi" (frecce): i tratti a piedi raggruppati per direzione e
 * tutti i collegamenti verticali. Nessuna posizione nuova: si passa solo per nodi del grafo.
 */

export const EYE_M = 1.6;
/** Tratti oltre questa lunghezza si fermano prima, sul nodo intermedio più vicino a questo valore. */
const HOP_TARGET_M = 18;
const HOP_MAX_M = 45;
const SECTOR_DEG = 40;
const WALK_SPEED = 4; // m/s nell'animazione (accelerata rispetto ai ~1,3 m/s reali)

export interface Hop {
  key: string;
  to: GraphNode;
  /** nodi attraversati, dal corrente (escluso) all'arrivo (incluso) */
  via: GraphNode[];
  type: EdgeType;
  lengthM: number;
  /** direzione di partenza in gradi da nord, in senso orario */
  bearing: number;
  toLevel: Level | null;
  label: string;
  onRoute: boolean;
}

const TYPE_LABEL: Record<EdgeType, string> = { walk: "a piedi", stairs: "scale", escalator: "scala mobile", elevator: "ascensore", ramp: "rampa" };

function bearingDeg(a: [number, number], b: [number, number]) {
  const dx = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180);
  const dy = b[1] - a[1];
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

function distM(a: [number, number], b: [number, number]) {
  const dx = (b[0] - a[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180);
  const dy = (b[1] - a[1]) * 110_574;
  return Math.hypot(dx, dy);
}

export class WalkGraph {
  readonly nodes = new Map<string, GraphNode>();
  private adj = new Map<string, { e: GraphEdge; other: GraphNode }[]>();

  constructor(g: Graph) {
    for (const n of g.nodes) this.nodes.set(n.id, n);
    for (const e of g.edges) {
      const a = this.nodes.get(e.from);
      const b = this.nodes.get(e.to);
      if (!a || !b || a.poi || b.poi) continue; // i nodi POI sono attacchi, non luoghi in cui camminare
      this.link(a, e, b);
      if (!e.oneway) this.link(b, e, a);
    }
  }

  private link(a: GraphNode, e: GraphEdge, b: GraphNode) {
    const l = this.adj.get(a.id) ?? [];
    l.push({ e, other: b });
    this.adj.set(a.id, l);
  }

  degree(id: string) {
    return this.adj.get(id)?.length ?? 0;
  }

  nearest(at: [number, number], level: Level): GraphNode | null {
    let best: GraphNode | null = null;
    let bd = Infinity;
    for (const n of this.nodes.values()) {
      if (n.level !== level || n.poi || !this.degree(n.id)) continue;
      // si preferiscono i punti di solo cammino: partire in cima a una scala confonde
      const onlyWalk = (this.adj.get(n.id) ?? []).every((x) => x.e.type === "walk");
      const d = distM(at, n.coord) + (onlyWalk ? 0 : 25);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /** Passi possibili da un nodo. `routeNodes`: nodi del percorso calcolato, per evidenziare la freccia giusta. */
  hops(from: GraphNode, routeNodes: Set<string>): Hop[] {
    const out: Hop[] = [];
    const walks: Hop[] = [];
    for (const { e, other } of this.adj.get(from.id) ?? []) {
      if (e.type !== "walk" || other.level !== from.level) {
        const toLevel = other.level !== from.level ? other.level : null;
        const dir = toLevel ? (DEPTH_M[toLevel] > DEPTH_M[from.level] ? "▲" : "▼") : "";
        out.push({
          key: e.id + ">" + other.id,
          to: other,
          via: [other],
          type: e.type,
          lengthM: e.lengthM,
          bearing: bearingDeg(from.coord, other.coord),
          toLevel,
          label: toLevel ? `${TYPE_LABEL[e.type]} ${dir} ${fmtFloor(FLOOR[toLevel])}` : TYPE_LABEL[e.type],
          onRoute: routeNodes.has(from.id) && routeNodes.has(other.id),
        });
        continue;
      }
      // si prosegue lungo i nodi di passaggio (grado 2) fino a un incrocio o a ~HOP_TARGET_M
      const via: GraphNode[] = [other];
      let len = e.lengthM;
      let prev = from;
      let cur = other;
      let onRoute = routeNodes.has(from.id) && routeNodes.has(other.id);
      while (len < HOP_TARGET_M && this.degree(cur.id) === 2 && !cur.landmark) {
        const next = (this.adj.get(cur.id) ?? []).find((x) => x.other.id !== prev.id);
        if (!next || next.e.type !== "walk" || next.other.level !== cur.level || len + next.e.lengthM > HOP_MAX_M) break;
        onRoute = onRoute && routeNodes.has(next.other.id);
        prev = cur;
        cur = next.other;
        via.push(cur);
        len += next.e.lengthM;
      }
      if (len < 0.8) continue;
      walks.push({
        key: e.id + ">" + cur.id,
        to: cur,
        via,
        type: "walk",
        lengthM: len,
        bearing: bearingDeg(from.coord, via[0]!.coord),
        toLevel: null,
        label: `avanti ${Math.round(len)} m`,
        onRoute,
      });
    }
    // un passo a piedi per settore di direzione: quello sul percorso, altrimenti il più vicino a HOP_TARGET_M
    const sectors = new Map<number, Hop>();
    for (const h of walks) {
      const s = Math.round(h.bearing / SECTOR_DEG) % Math.round(360 / SECTOR_DEG);
      const cur = sectors.get(s);
      const score = (x: Hop) => (x.onRoute ? -1000 : 0) + Math.abs(x.lengthM - HOP_TARGET_M);
      if (!cur || score(h) < score(cur)) sectors.set(s, h);
    }
    // collegamenti verticali: uno per tipo e piano di arrivo
    const vert = new Map<string, Hop>();
    for (const h of out) {
      const k = `${h.type}|${h.toLevel}`;
      const cur = vert.get(k);
      if (!cur || (h.onRoute && !cur.onRoute) || (!cur.onRoute && h.lengthM < cur.lengthM)) vert.set(k, h);
    }
    return [...sectors.values(), ...vert.values()];
  }
}

export interface WalkCallbacks {
  onLevel(l: Level): void;
  onState(s: { node: GraphNode; hops: Hop[]; moving: boolean }): void;
  invalidate(): void;
}

/** Freccia a terra (chevron) che indica un passo. */
function arrowMesh(color: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 1.1);
  s.lineTo(0.75, 0.1);
  s.lineTo(0.38, 0.1);
  s.lineTo(0, 0.6);
  s.lineTo(-0.38, 0.1);
  s.lineTo(-0.75, 0.1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); // a terra, punta verso −z (nord) prima della rotazione
  g.scale(0.6, 1, 0.6);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }));
  m.renderOrder = 10;
  // contorno nero: la freccia si legge su pavimenti chiari e su gradini scuri
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x111111, depthTest: false }));
  edge.renderOrder = 11;
  m.add(edge);
  return m;
}

export class Walker {
  node: GraphNode;
  yaw: number; // gradi da nord
  pitch = -18;
  private arrows = new THREE.Group();
  private hops: Hop[] = [];
  private anim = 0;
  private moving = false;
  routeNodes = new Set<string>();

  constructor(
    private g: WalkGraph,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    start: GraphNode,
    yaw: number,
    private cb: WalkCallbacks,
    private reducedMotion: boolean,
  ) {
    this.node = start;
    this.yaw = yaw;
    scene.add(this.arrows);
    this.refresh();
    this.faceBest();
  }

  private eye(n: GraphNode) {
    return v3(n.coord, DEPTH_M[n.level] + EYE_M);
  }

  placeCamera(p: THREE.Vector3) {
    this.camera.position.copy(p);
    const yaw = (this.yaw * Math.PI) / 180;
    const pitch = (this.pitch * Math.PI) / 180;
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    this.camera.lookAt(p.clone().add(dir));
    this.cb.invalidate();
  }

  look(dYawDeg: number, dPitchDeg: number) {
    this.yaw = (this.yaw + dYawDeg + 360) % 360;
    this.pitch = Math.max(-70, Math.min(45, this.pitch + dPitchDeg));
    if (!this.moving) this.placeCamera(this.eye(this.node));
  }

  setRoute(nodes: Set<string>) {
    this.routeNodes = nodes;
    if (!this.moving) this.refresh();
  }

  refresh() {
    this.arrows.traverse((c) => {
      const m = c as THREE.Mesh;
      if (c === this.arrows) return;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
    this.arrows.clear();
    this.hops = this.g.hops(this.node, this.routeNodes);
    const base = this.eye(this.node).setY(DEPTH_M[this.node.level] + 0.06);
    for (const h of this.hops) {
      const color = h.onRoute ? 0xe5600a : h.toLevel ? 0x2f7de1 : 0xffffff;
      const m = arrowMesh(color);
      const b = (h.bearing * Math.PI) / 180;
      const dist = h.toLevel ? 2.2 : 3.4;
      // le frecce verticali stanno un po' di lato, per non coprire quella del cammino nella stessa direzione
      const side = h.toLevel ? 0.9 : 0;
      m.position.copy(base).add(new THREE.Vector3(Math.sin(b) * dist + Math.cos(b) * side, 0, -Math.cos(b) * dist + Math.sin(b) * side));
      m.rotation.y = -b;
      m.userData.hop = h.key;
      this.arrows.add(m);
    }
    this.cb.onState({ node: this.node, hops: this.hops, moving: this.moving });
    this.cb.invalidate();
  }

  pick(ray: THREE.Raycaster): boolean {
    // le frecce sono piccole: si accetta anche un tocco vicino (raggio ingrandito sul piano della freccia)
    let best: { key: string; d: number } | null = null;
    for (const c of this.arrows.children) {
      const p = c.position.clone();
      const d = ray.ray.distanceToPoint(p);
      if (d < 1.2 && (!best || d < best.d)) best = { key: c.userData.hop as string, d };
    }
    if (!best) return false;
    this.go(best.key);
    return true;
  }

  /** Se davanti non c'è nessuna freccia, si gira verso il percorso o la strada più lunga. */
  faceBest() {
    if (!this.ahead()) {
      const best = [...this.hops].sort((a, b) => Number(b.onRoute) - Number(a.onRoute) || Number(!a.toLevel) - Number(!b.toLevel) || b.lengthM - a.lengthM)[0];
      if (best) this.yaw = best.bearing;
    }
    this.placeCamera(this.eye(this.node));
  }

  /** Il passo più allineato alla direzione dello sguardo (tasto "avanti"). */
  ahead(): Hop | null {
    let best: Hop | null = null;
    let bd = 60;
    // "avanti" cammina: scale e ascensori si prendono con la loro freccia o il loro tasto
    const walks = this.hops.filter((h) => !h.toLevel);
    for (const h of walks.length ? walks : this.hops) {
      const d = Math.abs(((h.bearing - this.yaw + 540) % 360) - 180);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  }

  go(key: string) {
    const h = this.hops.find((x) => x.key === key);
    if (!h || this.moving) return;
    const pts = [this.eye(this.node), ...h.via.map((n) => this.eye(n))];
    if (h.type === "elevator") pts.splice(1, 0, this.eye(this.node).setY(DEPTH_M[h.to.level] + EYE_M)); // sale/scende in verticale
    const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]!));
    const total = lens.reduce((a, b) => a + b, 0);
    const finish = () => {
      this.moving = false;
      this.node = h.to;
      if (h.toLevel) this.cb.onLevel(h.toLevel);
      this.placeCamera(this.eye(h.to));
      this.refresh();
    };
    this.arrows.visible = false;
    if (this.reducedMotion || total < 0.01) {
      this.yaw = h.type === "elevator" ? this.yaw : bearingDeg(this.node.coord, h.to.coord);
      this.arrows.visible = true;
      return finish();
    }
    this.moving = true;
    this.cb.onState({ node: this.node, hops: [], moving: true });
    const dur = Math.max(500, Math.min(3500, (total / WALK_SPEED) * 1000));
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / dur);
      let d = t * total;
      let i = 0;
      while (i < lens.length - 1 && d > lens[i]!) d -= lens[i++]!;
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const p = a.clone().lerp(b, lens[i]! ? d / lens[i]! : 1);
      // lo sguardo segue il cammino in orizzontale
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (Math.hypot(dx, dz) > 0.3) {
        const target = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
        const diff = ((target - this.yaw + 540) % 360) - 180;
        this.yaw = (this.yaw + diff * 0.15 + 360) % 360;
      }
      this.placeCamera(p);
      if (t < 1) this.anim = requestAnimationFrame(step);
      else {
        this.arrows.visible = true;
        finish();
      }
    };
    step();
  }

  dispose() {
    cancelAnimationFrame(this.anim);
    this.arrows.traverse((c) => {
      const m = c as THREE.Mesh;
      if (c === this.arrows) return;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
    this.scene.remove(this.arrows);
  }
}
