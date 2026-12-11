import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AssetFile, Graph, PoiFile } from "../../src/data/schema";

const dir = join(__dirname, "..", "..", "data", "processed");
export const raw = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf-8"));
export const graph = Graph.parse(raw("graph.json"));
export const poiFile = PoiFile.parse(raw("pois.json"));
export const assetFile = AssetFile.parse(raw("assets.json"));
export const poi = (id: string) => {
  const p = poiFile.pois.find((x) => x.id === id);
  if (!p) throw new Error(`POI ${id} assente`);
  return p;
};
