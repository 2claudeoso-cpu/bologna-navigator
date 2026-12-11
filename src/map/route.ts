import type { FeatureCollection } from "geojson";
import type { LayerSpecification, Map as MlMap, GeoJSONSource } from "maplibre-gl";
import type { Level } from "../data/schema";
import type { Instruction } from "../routing/instructions";

export const EMPTY_FC: FeatureCollection = { type: "FeatureCollection", features: [] };

/** Linea del percorso: una LineString per istruzione orizzontale, con livello, indice e flag approssimato. */
export function routeGeoJSON(ins: Instruction[] | null): FeatureCollection {
  if (!ins) return EMPTY_FC;
  return {
    type: "FeatureCollection",
    features: ins
      .filter((i) => !i.toLevel && i.coords.length >= 2)
      .map((i) => ({
        type: "Feature",
        properties: { level: i.level, idx: i.index, approximate: i.approximate },
        geometry: { type: "LineString", coordinates: i.coords },
      })),
  };
}

export function routeLayers(blue: string, approx: string, casing: string): LayerSpecification[] {
  const none = ["==", ["get", "level"], "__none__"] as never;
  return [
    { id: "route:other", type: "line", source: "route", filter: none, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": blue, "line-width": 4, "line-opacity": 0.3, "line-dasharray": [1, 1.5] } },
    { id: "route:casing", type: "line", source: "route", filter: none, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": casing, "line-width": 10 } },
    { id: "route:line", type: "line", source: "route", filter: none, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": blue, "line-width": 6 } },
    { id: "route:approx", type: "line", source: "route", filter: none, layout: { "line-cap": "butt" }, paint: { "line-color": approx, "line-width": 6, "line-dasharray": [1, 1] } },
    { id: "route:active", type: "line", source: "route", filter: none, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": approx, "line-width": 3, "line-opacity": 0.9 } },
  ];
}

/** Filtri: livello corrente in pieno, altri livelli tratteggiati e tenui; tratto attivo evidenziato in viaggio. */
export function applyRouteFilters(map: MlMap, level: Level, activeIdx: number | null) {
  if (!map.getLayer("route:line")) return;
  const cur = ["==", ["get", "level"], level];
  map.setFilter("route:other", ["!=", ["get", "level"], level] as never);
  map.setFilter("route:casing", cur as never);
  map.setFilter("route:line", cur as never);
  map.setFilter("route:approx", ["all", cur, ["==", ["get", "approximate"], true]] as never);
  map.setFilter("route:active", (activeIdx === null ? ["==", ["get", "idx"], -1] : ["all", cur, ["==", ["get", "idx"], activeIdx]]) as never);
}

export function setRouteData(map: MlMap, fc: FeatureCollection) {
  (map.getSource("route") as GeoJSONSource | undefined)?.setData(fc);
}
