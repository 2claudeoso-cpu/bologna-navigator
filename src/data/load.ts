import type { FeatureCollection } from "geojson";
import { AssetFile, Graph, Level, PoiFile } from "./schema";

export const LEVELS: Level[] = ["L0", "S", "K", "H", "AV"];

export interface LevelData extends FeatureCollection {
  level: Level;
  name: string;
  z: number;
  zSource: string;
}

export interface AppData {
  pois: PoiFile;
  assets: AssetFile;
  levels: Record<Level, LevelData>;
}

const url = (f: string) => new URL(`data/${f}`, document.baseURI).toString();

async function getJson(f: string): Promise<unknown> {
  const r = await fetch(url(f));
  if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
  return r.json();
}

/** Carica e valida i dati della mappa. Il grafo si carica a parte (serve solo ai percorsi). */
export async function loadAppData(): Promise<AppData> {
  const [pois, assets, ...lv] = await Promise.all([
    getJson("pois.json"),
    getJson("assets.json"),
    ...LEVELS.map((l) => getJson(`levels/${l}.geojson`)),
  ]);
  const levels = Object.fromEntries(LEVELS.map((l, i) => [l, lv[i] as LevelData])) as Record<Level, LevelData>;
  return { pois: PoiFile.parse(pois), assets: AssetFile.parse(assets), levels };
}

let graphPromise: Promise<Graph> | null = null;
export function loadGraph(): Promise<Graph> {
  graphPromise ??= getJson("graph.json").then((g) => Graph.parse(g));
  return graphPromise;
}
