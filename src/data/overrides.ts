import { z } from "zod";
import { Level, LonLat } from "./schema";

/**
 * Correzioni dell'utente (layer di override, salvato in IndexedDB).
 * - poi-position: posizione rilevata sul posto per un POI (anche per quelli senza geometria).
 * Le segnalazioni di guasto degli impianti sono separate (stato live, non entrano nei dati sorgente).
 * `npm run merge-overrides <file>` le fonde in data/overrides/overrides.json; `npm run build-data`
 * le applica marcando i POI come position="surveyed".
 */
export const PoiPositionOverride = z.object({
  kind: z.literal("poi-position"),
  id: z.string(), // = poiId (una correzione per POI: vince la più recente)
  poiId: z.string(),
  poiName: z.string(),
  level: Level,
  coord: LonLat,
  note: z.string().max(500).default(""),
  createdAt: z.string(),
});
export type PoiPositionOverride = z.infer<typeof PoiPositionOverride>;

export const Override = PoiPositionOverride; // unione estendibile in futuro
export type Override = PoiPositionOverride;

export const AssetReport = z.object({
  assetId: z.string(),
  status: z.literal("out_of_service"),
  note: z.string().max(500).default(""),
  createdAt: z.string(),
});
export type AssetReport = z.infer<typeof AssetReport>;

export const OverrideExport = z.object({
  format: z.literal("bcn-overrides"),
  version: z.literal(1),
  exportedAt: z.string(),
  app: z.string(),
  overrides: z.array(Override),
  reports: z.array(AssetReport).default([]),
});
export type OverrideExport = z.infer<typeof OverrideExport>;

/** Unisce elenchi di correzioni: per ogni id vince quella con createdAt più recente. */
export function mergeOverrides(...lists: Override[][]): Override[] {
  const byId = new Map<string, Override>();
  for (const o of lists.flat()) {
    const prev = byId.get(o.id);
    if (!prev || prev.createdAt < o.createdAt) byId.set(o.id, o);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}
