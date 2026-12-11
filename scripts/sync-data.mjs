// Copia data/processed in public/data (servito dall'app e messo in precache dal service worker).
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("public/data", { recursive: true, force: true });
mkdirSync("public/data", { recursive: true });
cpSync("data/processed", "public/data", {
  recursive: true,
  filter: (src) => !src.endsWith("build-report.json"),
});
console.log("dati copiati in public/data");
