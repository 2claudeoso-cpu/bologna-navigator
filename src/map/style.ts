import type { StyleSpecification, LayerSpecification, Map as MlMap } from "maplibre-gl";
import type { Level } from "../data/schema";
import { LEVELS, type LevelData } from "../data/load";
import { EMPTY_FC, routeLayers } from "./route";

/** Stile MapLibre interamente locale: solo sorgenti GeoJSON, nessuna tile e nessun glyph remoto.
 *  Le etichette sono marker HTML (src/map/markers.ts), quindi lo stile non usa layer "symbol". */
export const OSM_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL)';

interface Palette {
  bg: string;
  building: string;
  buildingLine: string;
  walk: string;
  walkLine: string;
  room: string;
  roomLine: string;
  platform: string;
  platformLine: string;
  rail: string;
  path: string;
  steps: string;
  escalator: string;
  approx: string;
  column: string;
  context: string;
}

const LIGHT: Palette = {
  bg: "#f4f3ef",
  building: "#e6e3dc",
  buildingLine: "#cbc7bd",
  walk: "#ffffff",
  walkLine: "#d9d5cc",
  room: "#e8edf6",
  roomLine: "#bfcbe0",
  platform: "#d6e2f3",
  platformLine: "#7d9dcc",
  rail: "#a39f95",
  path: "#c9c4b9",
  steps: "#8a8577",
  escalator: "#2a7de1",
  approx: "#d97a00",
  column: "#cfcac0",
  context: "#bdb8ad",
};

const DARK: Palette = {
  bg: "#111214",
  building: "#202226",
  buildingLine: "#33363c",
  walk: "#2a2d33",
  walkLine: "#3a3e46",
  room: "#232a36",
  roomLine: "#3b4a63",
  platform: "#1d2b40",
  platformLine: "#4f77b3",
  rail: "#5a5e66",
  path: "#4a4e57",
  steps: "#8a8f99",
  escalator: "#5aa2ff",
  approx: "#f0a040",
  column: "#3a3d44",
  context: "#3a3d44",
};

export const LEVEL_IDS = LEVELS;

const kind = (k: string | string[]) => (Array.isArray(k) ? ["in", ["get", "kind"], ["literal", k]] : ["==", ["get", "kind"], k]);

function levelLayers(l: Level, p: Palette, visible: boolean): LayerSpecification[] {
  const src = `lvl-${l}`;
  const vis = visible ? "visible" : "none";
  const L = (id: string) => `${l}:${id}`;
  return [
    { id: L("building"), type: "fill", source: src, filter: kind("building") as never, layout: { visibility: vis }, paint: { "fill-color": p.building, "fill-outline-color": p.buildingLine } },
    { id: L("ped"), type: "fill", source: src, filter: kind("pedestrian-area") as never, layout: { visibility: vis }, paint: { "fill-color": p.walk, "fill-opacity": 0.7 } },
    { id: L("hall-approx"), type: "fill", source: src, filter: kind("hall-envelope") as never, layout: { visibility: vis }, paint: { "fill-color": p.approx, "fill-opacity": 0.06 } },
    { id: L("hall-approx-line"), type: "line", source: src, filter: kind("hall-envelope") as never, layout: { visibility: vis }, paint: { "line-color": p.approx, "line-width": 1.5, "line-dasharray": [3, 2] } },
    { id: L("walkable"), type: "fill", source: src, filter: kind(["indoor-corridor", "indoor-area", "indoor-yes"]) as never, layout: { visibility: vis }, paint: { "fill-color": p.walk, "fill-outline-color": p.walkLine } },
    { id: L("room"), type: "fill", source: src, filter: kind(["room", "indoor-room"]) as never, layout: { visibility: vis }, paint: { "fill-color": p.room, "fill-outline-color": p.roomLine } },
    { id: L("column"), type: "fill", source: src, filter: kind(["indoor-column", "indoor-wall"]) as never, layout: { visibility: vis }, paint: { "fill-color": p.column } },
    { id: L("platform"), type: "fill", source: src, filter: kind("platform") as never, layout: { visibility: vis }, paint: { "fill-color": p.platform } },
    { id: L("platform-line"), type: "line", source: src, filter: kind("platform") as never, layout: { visibility: vis }, paint: { "line-color": p.platformLine, "line-width": 1 } },
    { id: L("rail"), type: "line", source: src, filter: kind("rail") as never, layout: { visibility: vis, "line-cap": "butt" }, paint: { "line-color": p.rail, "line-width": ["interpolate", ["linear"], ["zoom"], 15, 0.6, 19, 2.2], "line-dasharray": [4, 2] } },
    { id: L("path"), type: "line", source: src, filter: kind("path") as never, layout: { visibility: vis, "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.path, "line-width": ["interpolate", ["linear"], ["zoom"], 16, 0.5, 20, 2] } },
    { id: L("steps"), type: "line", source: src, filter: kind("steps") as never, layout: { visibility: vis }, paint: { "line-color": p.steps, "line-width": ["interpolate", ["linear"], ["zoom"], 16, 2, 20, 6], "line-dasharray": [0.4, 0.4] } },
    { id: L("escalator"), type: "line", source: src, filter: kind("escalator") as never, layout: { visibility: vis }, paint: { "line-color": p.escalator, "line-width": ["interpolate", ["linear"], ["zoom"], 16, 2, 20, 6], "line-dasharray": [0.6, 0.3] } },
  ];
}

/** Contesto: sagoma degli edifici di superficie mostrata in trasparenza sui piani interrati. */
function contextLayers(p: Palette, current: Level): LayerSpecification[] {
  return [
    {
      id: "context:L0-outline",
      type: "line",
      source: "lvl-L0",
      filter: kind(["building", "platform"]) as never,
      layout: { visibility: current === "L0" ? "none" : "visible" },
      paint: { "line-color": p.context, "line-width": 0.8, "line-opacity": 0.6 },
    },
  ];
}

export function buildStyle(levels: Record<Level, LevelData>, current: Level, dark: boolean): StyleSpecification {
  const p = dark ? DARK : LIGHT;
  const sources: StyleSpecification["sources"] = {};
  for (const l of LEVELS) {
    sources[`lvl-${l}`] = { type: "geojson", data: levels[l] as never, attribution: OSM_ATTRIBUTION };
  }
  sources.route = { type: "geojson", data: EMPTY_FC as never };
  sources.me = { type: "geojson", data: EMPTY_FC as never };
  return {
    version: 8,
    name: dark ? "bcn-dark" : "bcn-light",
    sources,
    layers: [
      { id: "bg", type: "background", paint: { "background-color": p.bg } },
      ...contextLayers(p, current),
      ...LEVELS.flatMap((l) => levelLayers(l, p, l === current)),
      ...routeLayers(dark ? "#3d84e6" : "#0b4ea2", p.approx, dark ? "#0b1d36" : "#ffffff"),
      // cerchio di incertezza della posizione (GPS)
      { id: "me:acc", type: "fill", source: "me", paint: { "fill-color": "#2a7de1", "fill-opacity": 0.12, "fill-outline-color": "#2a7de1" } },
    ],
  };
}

/** Mostra solo i layer del livello corrente (senza ricostruire lo stile). */
export function applyLevelVisibility(map: MlMap, current: Level) {
  for (const layer of map.getStyle().layers ?? []) {
    const [lvl] = layer.id.split(":");
    if (lvl === "context") {
      map.setLayoutProperty(layer.id, "visibility", current === "L0" ? "none" : "visible");
    } else if (LEVELS.includes(lvl as Level)) {
      map.setLayoutProperty(layer.id, "visibility", lvl === current ? "visible" : "none");
    }
  }
}
