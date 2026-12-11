// Fonde uno o più export JSON dell'app ("Esporta JSON" in Preferiti) in data/overrides/overrides.json.
// Uso: npm run merge-overrides -- <file.json> [altri.json]   poi   npm run build-data
// build_data.py applica le correzioni marcando i POI come position="surveyed" (fonte "survey").
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { Override, OverrideExport, mergeOverrides } from "../../src/data/overrides";
import { PoiFile } from "../../src/data/schema";

const files = process.argv.slice(2);
if (!files.length) {
  console.error("Uso: npm run merge-overrides -- <export.json> [...]");
  process.exit(1);
}
const target = join("data", "overrides", "overrides.json");
const existing = existsSync(target) ? z.array(Override).parse(JSON.parse(readFileSync(target, "utf-8"))) : [];
const pois = new Map(PoiFile.parse(JSON.parse(readFileSync(join("data", "processed", "pois.json"), "utf-8"))).pois.map((p) => [p.id, p]));

const incoming: Override[] = [];
for (const f of files) {
  const r = OverrideExport.safeParse(JSON.parse(readFileSync(f, "utf-8")));
  if (!r.success) {
    console.error(`${f}: formato non valido: ${r.error.issues[0]?.message}`);
    process.exit(1);
  }
  for (const o of r.data.overrides) {
    if (!pois.has(o.poiId)) {
      console.warn(`  scartata: POI sconosciuto ${o.poiId} (${o.poiName})`);
      continue;
    }
    incoming.push(o);
  }
  if (r.data.reports.length) console.log(`  ${r.data.reports.length} segnalazioni di guasto ignorate: sono stato live, non dati sorgente`);
}
const merged = mergeOverrides(existing, incoming);
mkdirSync(join("data", "overrides"), { recursive: true });
writeFileSync(target, JSON.stringify(merged, null, 2) + "\n");
console.log(`${incoming.length} correzioni lette, ${merged.length} totali in ${target}. Ora esegui: npm run build-data`);
