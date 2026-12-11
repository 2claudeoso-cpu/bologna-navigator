import { AssetFile, Graph, PoiFile } from "./schema";

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

/** Controlli strutturali sui dati generati (usato da `npm run validate-data` e dai test). */
export function validateData(rawGraph: unknown, rawPois: unknown, rawAssets: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const g = Graph.safeParse(rawGraph);
  const p = PoiFile.safeParse(rawPois);
  const a = AssetFile.safeParse(rawAssets);
  for (const [name, r] of [["graph.json", g], ["pois.json", p], ["assets.json", a]] as const) {
    if (!r.success) errors.push(`${name}: schema non valido: ${r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  }
  if (!g.success || !p.success || !a.success) return { errors, warnings };

  const graph = g.data;
  const { pois, sources } = p.data;
  const assets = a.data.assets;

  const dup = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) errors.push(`${kind}: id duplicato "${id}"`);
      seen.add(id);
    }
    return seen;
  };
  const nodeIds = dup("nodo", graph.nodes.map((n) => n.id));
  dup("arco", graph.edges.map((e) => e.id));
  dup("POI", pois.map((x) => x.id));
  const assetIds = dup("asset", assets.map((x) => x.id));
  const sourceIds = new Set(sources.map((s) => s.id));

  const degree = new Map<string, number>();
  for (const e of graph.edges) {
    if (!nodeIds.has(e.from)) errors.push(`arco ${e.id}: nodo di partenza inesistente ${e.from}`);
    if (!nodeIds.has(e.to)) errors.push(`arco ${e.id}: nodo di arrivo inesistente ${e.to}`);
    if (e.assetId && !assetIds.has(e.assetId)) errors.push(`arco ${e.id}: asset inesistente ${e.assetId}`);
    if ((e.type === "elevator" || e.type === "escalator") && !e.assetId) errors.push(`arco ${e.id}: ${e.type} senza assetId`);
    if ((e.type === "stairs" || e.type === "escalator") && e.accessible) errors.push(`arco ${e.id}: ${e.type} non può essere accessible`);
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  for (const n of graph.nodes) {
    if (!degree.get(n.id)) errors.push(`nodo isolato ${n.id}`);
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const x of pois) {
    for (const s of x.sources) if (!sourceIds.has(s)) errors.push(`POI ${x.id}: fonte sconosciuta "${s}"`);
    if (x.geometry === null) {
      if (x.position !== "approximate") errors.push(`POI ${x.id}: senza geometria ma position=${x.position}`);
      warnings.push(`POI ${x.id} (${x.name}): posizione non disponibile`);
      continue;
    }
    if (!x.nodeId) {
      errors.push(`POI ${x.id} (${x.name}): senza nodo del grafo`);
      continue;
    }
    const n = nodeById.get(x.nodeId);
    if (!n) errors.push(`POI ${x.id}: nodo ${x.nodeId} inesistente`);
    else if (n.level !== x.level) errors.push(`POI ${x.id}: livello ${x.level} diverso dal nodo (${n.level})`);
  }
  for (const as of assets) {
    for (const s of as.sources) if (!sourceIds.has(s)) errors.push(`asset ${as.id}: fonte sconosciuta "${s}"`);
    if (!graph.edges.some((e) => e.assetId === as.id)) warnings.push(`asset ${as.id} non usato da nessun arco`);
  }
  return { errors, warnings };
}
