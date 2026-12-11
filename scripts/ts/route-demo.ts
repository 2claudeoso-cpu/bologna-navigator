// Stampa percorso e istruzioni: npm run route-demo -- <poiDa> <poiA>
import { readFileSync } from "node:fs";
import { Graph, PoiFile, AssetFile } from "../../src/data/schema";
import { Router } from "../../src/routing/router";
import { buildInstructions } from "../../src/routing/instructions";

const g = Graph.parse(JSON.parse(readFileSync("data/processed/graph.json", "utf-8")));
const pois = PoiFile.parse(JSON.parse(readFileSync("data/processed/pois.json", "utf-8"))).pois;
const assets = new Map(AssetFile.parse(JSON.parse(readFileSync("data/processed/assets.json", "utf-8"))).assets.map((a) => [a.id, a]));
const levels = Object.fromEntries(Object.entries(g.levels).map(([k, v]) => [k, { name: v.name, z: v.z }])) as never;
const [fromId = "ent-n1628372693", toId = "plat-18"] = process.argv.slice(2);
const a = pois.find((p) => p.id === fromId)!;
const b = pois.find((p) => p.id === toId)!;
const r = new Router(g);
for (const [label, opts] of [["più breve", {}], ["senza scale", { avoidStairs: true }]] as const) {
  const x = r.route(a.nodeId!, b.nodeId!, opts);
  if (!x) {
    console.log(`${label}: nessun percorso`);
    continue;
  }
  console.log(`\n${a.name} → ${b.name} [${label}]: ${Math.round(x.lengthM)} m, ${Math.round((x.costS / 60) * 10) / 10} min, cambi piano ${x.levelChanges}, tratti approssimati ${x.approximateSteps}`);
  for (const i of buildInstructions(x, { levels, assets, fromLabel: a.name, toLabel: b.name })) {
    console.log(`  ${String(i.index + 1).padStart(2)}. [${i.level}] ${i.text}${i.approximate ? "  (≈ approssimato)" : ""}`);
  }
}
