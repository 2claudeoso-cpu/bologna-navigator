import type { EdgeType, Graph, GraphEdge, GraphNode } from "../data/schema";

/**
 * Router su grafo indoor multilivello.
 * - A* con euristica = distanza orizzontale / velocità massima del grafo (ammissibile: nessun
 *   arco ha costo inferiore a lunghezza / vMax). Dijkstra come fallback e come verifica nei test.
 * - Modalità "senza scale": esclude stairs ed escalator (restano walk, ramp, elevator).
 * - Piano B: `blockedAssets` esclude ascensori o scale mobili fuori servizio o segnalati.
 */
export interface RouteOptions {
  avoidStairs?: boolean;
  blockedAssets?: ReadonlySet<string>;
  blockedEdges?: ReadonlySet<string>;
}

export interface RouteStep {
  edge: GraphEdge;
  from: GraphNode;
  to: GraphNode;
}

export interface Route {
  nodes: GraphNode[];
  steps: RouteStep[];
  costS: number;
  lengthM: number;
  levelChanges: number;
  /** Tipi di collegamento verticale usati (per riepilogo UI). */
  verticalTypes: EdgeType[];
  assetsUsed: string[];
  /** Quanti archi attraversano tratti non mappati (hall AV, banchine di testa…). */
  approximateSteps: number;
  algorithm: "astar" | "dijkstra";
}

interface Arc {
  to: string;
  edge: GraphEdge;
}

const R = 6371008.8;

export function horizontalDistanceM(a: readonly [number, number], b: readonly [number, number]): number {
  const lat0 = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const dx = (b[0] - a[0]) * (Math.PI / 180) * R * Math.cos(lat0);
  const dy = (b[1] - a[1]) * (Math.PI / 180) * R;
  return Math.hypot(dx, dy);
}

/** Coda di priorità minima (heap binario). */
class MinHeap {
  private items: Array<[number, string]> = [];
  get size() {
    return this.items.length;
  }
  push(p: number, v: string) {
    const a = this.items;
    a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (a[j]![0] <= a[i]![0]) break;
      [a[i], a[j]] = [a[j]!, a[i]!];
      i = j;
    }
  }
  pop(): [number, string] | undefined {
    const a = this.items;
    if (!a.length) return undefined;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]![0] < a[m]![0]) m = l;
        if (r < a.length && a[r]![0] < a[m]![0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m]!, a[i]!];
        i = m;
      }
    }
    return top;
  }
}

export class Router {
  readonly nodes: Map<string, GraphNode>;
  private readonly adj: Map<string, Arc[]>;
  /** m/s: massimo rapporto lunghezza/costo tra gli archi con lunghezza > 0. */
  readonly vMax: number;

  constructor(graph: Graph) {
    this.nodes = new Map(graph.nodes.map((n) => [n.id, n]));
    this.adj = new Map();
    let vMax = 0;
    const add = (from: string, to: string, edge: GraphEdge) => {
      let list = this.adj.get(from);
      if (!list) this.adj.set(from, (list = []));
      list.push({ to, edge });
    };
    for (const e of graph.edges) {
      add(e.from, e.to, e);
      if (!e.oneway) add(e.to, e.from, e);
      if (e.lengthM > 0) vMax = Math.max(vMax, e.lengthM / e.costS);
    }
    this.vMax = vMax || 1;
  }

  private usable(e: GraphEdge, o: RouteOptions): boolean {
    if (o.avoidStairs && (e.type === "stairs" || e.type === "escalator")) return false;
    if (e.assetId && o.blockedAssets?.has(e.assetId)) return false;
    if (o.blockedEdges?.has(e.id)) return false;
    return true;
  }

  route(fromId: string, toId: string, opts: RouteOptions = {}): Route | null {
    return this.search(fromId, toId, opts, true) ?? null;
  }

  dijkstra(fromId: string, toId: string, opts: RouteOptions = {}): Route | null {
    return this.search(fromId, toId, opts, false) ?? null;
  }

  private search(fromId: string, toId: string, opts: RouteOptions, useHeuristic: boolean): Route | null {
    const start = this.nodes.get(fromId);
    const goal = this.nodes.get(toId);
    if (!start || !goal) return null;
    const h = useHeuristic ? (id: string) => horizontalDistanceM(this.nodes.get(id)!.coord, goal.coord) / this.vMax : () => 0;
    const g = new Map<string, number>([[fromId, 0]]);
    const prev = new Map<string, Arc & { fromId: string }>();
    const closed = new Set<string>();
    const open = new MinHeap();
    open.push(h(fromId), fromId);
    while (open.size) {
      const [, cur] = open.pop()!;
      if (closed.has(cur)) continue;
      if (cur === toId) break;
      closed.add(cur);
      const gc = g.get(cur)!;
      for (const arc of this.adj.get(cur) ?? []) {
        if (closed.has(arc.to) || !this.usable(arc.edge, opts)) continue;
        const ng = gc + arc.edge.costS;
        if (ng < (g.get(arc.to) ?? Infinity)) {
          g.set(arc.to, ng);
          prev.set(arc.to, { ...arc, fromId: cur });
          open.push(ng + h(arc.to), arc.to);
        }
      }
    }
    if (!g.has(toId)) return null;
    const steps: RouteStep[] = [];
    let x = toId;
    while (x !== fromId) {
      const p = prev.get(x)!;
      steps.push({ edge: p.edge, from: this.nodes.get(p.fromId)!, to: this.nodes.get(x)! });
      x = p.fromId;
    }
    steps.reverse();
    const vertical = steps.filter((s) => s.from.level !== s.to.level);
    return {
      nodes: [start, ...steps.map((s) => s.to)],
      steps,
      costS: g.get(toId)!,
      lengthM: steps.reduce((t, s) => t + s.edge.lengthM, 0),
      levelChanges: vertical.length,
      verticalTypes: vertical.map((s) => s.edge.type),
      assetsUsed: [...new Set(steps.flatMap((s) => (s.edge.assetId ? [s.edge.assetId] : [])))],
      approximateSteps: steps.filter((s) => s.edge.approximate).length,
      algorithm: useHeuristic ? "astar" : "dijkstra",
    };
  }

  /**
   * Piano B: ricalcola escludendo gli asset indicati (fuori servizio / segnalati).
   * Restituisce null se senza quegli impianti la destinazione non è raggiungibile.
   */
  planB(fromId: string, toId: string, blocked: Iterable<string>, opts: RouteOptions = {}): Route | null {
    const set = new Set([...(opts.blockedAssets ?? []), ...blocked]);
    return this.route(fromId, toId, { ...opts, blockedAssets: set });
  }
}
