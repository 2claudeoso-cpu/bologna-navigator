import type { FeatureCollection } from "geojson";
import { AssetFile, Graph, LandmarkFile, Level, PhotosFile, PoiFile, Stairs3DFile } from "./schema";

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
  landmarks: LandmarkFile;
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
  const [pois, assets, landmarks, ...lv] = await Promise.all([
    getJson("pois.json"),
    getJson("assets.json"),
    getJson("landmarks.json"),
    ...LEVELS.map((l) => getJson(`levels/${l}.geojson`)),
  ]);
  const levels = Object.fromEntries(LEVELS.map((l, i) => [l, lv[i] as LevelData])) as Record<Level, LevelData>;
  return { pois: PoiFile.parse(pois), assets: AssetFile.parse(assets), landmarks: LandmarkFile.parse(landmarks), levels };
}

let graphPromise: Promise<Graph> | null = null;
export function loadGraph(): Promise<Graph> {
  // Il grafo (8.700 archi) è già validato da `npm run validate-data` a ogni build dei dati:
  // nell'app controllo solo la struttura, per non bloccare il telefono con la validazione completa.
  graphPromise ??= getJson("graph.json").then((g) => {
    const x = g as Graph;
    if (!Array.isArray(x?.nodes) || !Array.isArray(x?.edges) || !x.levels) throw new Error("graph.json non valido");
    return x;
  });
  return graphPromise;
}

let photosPromise: Promise<PhotosFile> | null = null;
/** Foto Commons: elenco leggero, le immagini si caricano solo quando servono. */
export function loadPhotos(): Promise<PhotosFile> {
  photosPromise ??= getJson("photos.json").then((s) => PhotosFile.parse(s));
  return photosPromise;
}
/** Indirizzo di un file foto (relativo a data/). */
export const photoUrl = (f: string) => url(f);

let stairsPromise: Promise<Stairs3DFile> | null = null;
/** Scale 3D: servono solo nella vista 3D, quindi si caricano la prima volta che la si apre. */
export function loadStairs3D(): Promise<Stairs3DFile> {
  stairsPromise ??= getJson("stairs3d.json").then((s) => Stairs3DFile.parse(s));
  return stairsPromise;
}
