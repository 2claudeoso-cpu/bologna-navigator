// Esegue uno script di scripts/py con il Python del venv in modalità isolata (-I).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const [script, ...args] = process.argv.slice(2);
const venv = process.platform === "win32" ? join(".venv", "Scripts", "python.exe") : join(".venv", "bin", "python");
const py = existsSync(venv) ? venv : "python";
const r = spawnSync(py, ["-I", join("scripts", "py", script), ...args], { stdio: "inherit" });
process.exit(r.status ?? 1);
