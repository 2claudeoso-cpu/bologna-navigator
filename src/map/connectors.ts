import type { FeatureCollection } from "geojson";
import type { Asset, Graph, GraphNode, Level } from "../data/schema";
import type { AppData } from "../data/load";
import { FLOOR } from "../data/floors";
import { horizontalDistanceM } from "../routing/router";

/**
 * Collegamenti tra piani (scale fisse, scale mobili, ascensori) visti da un piano.
 * Tutto viene dai dati esistenti: impianti (assets.json, da OSM) e archi verticali del grafo
 * (graph.json). Nessun collegamento è inventato; il punto mostrato è l'estremità dell'arco
 * che sta sul piano corrente (dove si sale o si scende).
 */
export type ConnectorType = "escalator" | "stairs" | "elevator";

export interface ConnectorDest {
  level: Level;
  /** up/down: verso rispetto al piano corrente; "arrive": scala mobile che arriva qui da quel piano */
  dir: "up" | "down" | "arrive";
}

export interface ConnectorGroup {
  /** tipo principale (scala mobile se presente, poi scale, poi ascensore) */
  type: ConnectorType;
  /** tutti i tipi riuniti nel cartello: scale fisse e mobili vicine diventano un solo cartello */
  types: ConnectorType[];
  at: [number, number];
  level: Level;
  dests: ConnectorDest[];
  /** impianti del gruppo (per aprire la scheda); vuoto per le scale fisse */
  assetIds: string[];
  /** nome leggibile (per gli ascensori il nome dell'impianto) */
  name: string;
}

const ORDER: ConnectorType[] = ["stairs", "escalator", "elevator"];

/** Raggio entro cui collegamenti dello stesso tipo diventano un solo simbolo. */
export const CLUSTER_M = 18;

const nodeCache = new WeakMap<Graph, Map<string, GraphNode>>();
function nodesOf(g: Graph) {
  let m = nodeCache.get(g);
  if (!m) nodeCache.set(g, (m = new Map(g.nodes.map((n) => [n.id, n]))));
  return m;
}

const rel = (here: Level, there: Level): "up" | "down" => (FLOOR[there] > FLOOR[here] ? "up" : "down");

interface Raw {
  type: ConnectorType;
  at: [number, number];
  dest: ConnectorDest;
  assetId?: string;
  name: string;
}

function rawConnectors(data: AppData, graph: Graph | null, level: Level): Raw[] {
  const out: Raw[] = [];
  const nodes = graph ? nodesOf(graph) : null;
  const assetEdges = new Map<string, { from: GraphNode; to: GraphNode }>();
  if (graph && nodes) {
    for (const e of graph.edges) {
      if (e.type === "walk") continue;
      const a = nodes.get(e.from);
      const b = nodes.get(e.to);
      if (!a || !b || a.level === b.level) continue;
      if (e.assetId) assetEdges.set(e.assetId, { from: a, to: b });
      if (e.type === "stairs" || e.type === "ramp") {
        const here = a.level === level ? a : b.level === level ? b : null;
        if (!here) continue;
        const there = here === a ? b : a;
        out.push({ type: "stairs", at: here.coord, dest: { level: there.level, dir: rel(level, there.level) }, name: e.type === "ramp" ? "Rampa" : "Scale" });
      }
    }
  }
  for (const a of data.assets.assets) {
    if (!a.levels.includes(level)) continue;
    if (a.type === "elevator") {
      for (const l of a.levels) if (l !== level) out.push({ type: "elevator", at: a.coord, dest: { level: l, dir: rel(level, l) }, assetId: a.id, name: a.name });
      continue;
    }
    out.push(...escalatorRaw(a, level, assetEdges.get(a.id)));
  }
  return out;
}

function escalatorRaw(a: Asset, level: Level, edge?: { from: GraphNode; to: GraphNode }): Raw[] {
  const other = a.levels.find((l) => l !== level);
  if (!other) return [];
  const here = edge ? (edge.from.level === level ? edge.from : edge.to.level === level ? edge.to : null) : null;
  const at = here?.coord ?? a.coord;
  // verso noto solo se l'impianto ha from/to; altrimenti si mostra come collegamento nei due sensi
  const departs = a.from ? a.from === level : true;
  const dest: ConnectorDest = departs ? { level: other, dir: rel(level, other) } : { level: other, dir: "arrive" };
  return [{ type: "escalator", at, dest, assetId: a.id, name: a.name }];
}

/** Raggruppa i collegamenti del piano: stesso tipo ed entro CLUSTER_M metri → un solo simbolo. */
export function connectorsOnLevel(data: AppData, graph: Graph | null, level: Level): ConnectorGroup[] {
  const groups: ConnectorGroup[] = [];
  for (const r of rawConnectors(data, graph, level)) {
    const g =
      r.type === "elevator"
        ? groups.find((x) => x.type === "elevator" && x.assetIds[0] === r.assetId)
        : groups.find((x) => x.type !== "elevator" && horizontalDistanceM(x.at, r.at) <= CLUSTER_M);
    if (!g) {
      groups.push({ type: r.type, types: [r.type], at: r.at, level, dests: [r.dest], assetIds: r.assetId ? [r.assetId] : [], name: r.name });
      continue;
    }
    if (!g.types.includes(r.type)) {
      g.types.push(r.type);
      if (r.type === "escalator") g.type = "escalator";
    }
    if (!g.dests.some((d) => d.level === r.dest.level && d.dir === r.dest.dir)) g.dests.push(r.dest);
    if (r.assetId && !g.assetIds.includes(r.assetId)) g.assetIds.push(r.assetId);
  }
  for (const g of groups) {
    // una scala mobile che parte verso un piano rende superfluo l'avviso "arriva da" quello stesso piano
    g.dests = g.dests.filter((d) => d.dir !== "arrive" || !g.dests.some((o) => o.level === d.level && o.dir !== "arrive"));
    g.dests.sort((x, y) => FLOOR[y.level] - FLOOR[x.level]);
    g.types.sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
  }
  return groups;
}

/**
 * Linee orientate delle scale mobili (dall'imbarco all'uscita) per le frecce sulla mappa.
 * Ogni feature ha come proprietà i due livelli (es. {L0: true, K: true}) per filtrarla per piano.
 */
export function escalatorArrows(graph: Graph | null): FeatureCollection {
  const fc: FeatureCollection = { type: "FeatureCollection", features: [] };
  if (!graph) return fc;
  const nodes = nodesOf(graph);
  for (const e of graph.edges) {
    if (e.type !== "escalator" || !e.oneway) continue;
    const a = nodes.get(e.from);
    const b = nodes.get(e.to);
    if (!a || !b || horizontalDistanceM(a.coord, b.coord) < 2) continue;
    fc.features.push({ type: "Feature", properties: { [a.level]: true, [b.level]: true }, geometry: { type: "LineString", coordinates: [a.coord, b.coord] } });
  }
  return fc;
}
