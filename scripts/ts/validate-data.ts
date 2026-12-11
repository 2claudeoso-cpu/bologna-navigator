import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateData } from "../../src/data/validate";

const dir = join(process.cwd(), "data", "processed");
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf-8"));

const { errors, warnings } = validateData(read("graph.json"), read("pois.json"), read("assets.json"));
for (const w of warnings) console.log(`  avviso: ${w}`);
for (const e of errors) console.error(`  ERRORE: ${e}`);
console.log(`\n${errors.length} errori, ${warnings.length} avvisi`);
process.exit(errors.length ? 1 : 0);
