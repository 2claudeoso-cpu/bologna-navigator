import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AssetReport, Override } from "../data/overrides";

/** IndexedDB: preferenze utente (kv), correzioni (overrides) e segnalazioni guasti (reports). */
interface BcnDB extends DBSchema {
  kv: { key: string; value: unknown };
  overrides: { key: string; value: Override };
  reports: { key: string; value: AssetReport };
}

let dbp: Promise<IDBPDatabase<BcnDB>> | null = null;
function db() {
  dbp ??= openDB<BcnDB>("bcn", 1, {
    upgrade(d) {
      d.createObjectStore("kv");
      d.createObjectStore("overrides", { keyPath: "id" });
      d.createObjectStore("reports", { keyPath: "assetId" });
    },
  });
  return dbp;
}

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  try {
    const v = await (await db()).get("kv", key);
    return (v as T) ?? fallback;
  } catch {
    return fallback; // navigazione privata o storage bloccato: l'app funziona comunque
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  try {
    await (await db()).put("kv", value, key);
  } catch (e) {
    console.warn("salvataggio non riuscito", key, e);
  }
}

export async function listOverrides(): Promise<Override[]> {
  try {
    return await (await db()).getAll("overrides");
  } catch {
    return [];
  }
}
export async function putOverride(o: Override) {
  await (await db()).put("overrides", o);
}
export async function deleteOverride(id: string) {
  await (await db()).delete("overrides", id);
}

export async function listReports(): Promise<AssetReport[]> {
  try {
    return await (await db()).getAll("reports");
  } catch {
    return [];
  }
}
export async function putReport(r: AssetReport) {
  await (await db()).put("reports", r);
}
export async function deleteReport(assetId: string) {
  await (await db()).delete("reports", assetId);
}
