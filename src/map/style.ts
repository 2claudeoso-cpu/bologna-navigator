import type { StyleSpecification, LayerSpecification, Map as MlMap } from "maplibre-gl";
import type { Level } from "../data/schema";
import { LEVELS, type LevelData } from "../data/load";
import { EMPTY_FC, routeLayers } from "./route";
import { LEVEL_ORDER } from "./stack3d";
import type { Asset, StationArea } from "../data/schema";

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
  /** area della stazione: "isola" chiara con bordo blu, per staccarla dalla città */
  stationArea: string;
  stationEdge: string;
  stationBuilding: string;
  stationBuildingLine: string;
}

const LIGHT: Palette = {
  // città: grigi freddi e smorzati, per farla stare "dietro" alla stazione
  bg: "#dfe2e6",
  building: "#cfd3d9",
  buildingLine: "#bcc1c8",
  walk: "#ffffff",
  walkLine: "#d3d8de",
  room: "#e1e9f5",
  roomLine: "#b5c4dc",
  platform: "#cddbf0",
  platformLine: "#6f91c4",
  rail: "#9aa0a9",
  path: "#c1c6cd",
  steps: "#3d4450",
  escalator: "#2a7de1",
  approx: "#d97a00",
  column: "#c4c9d0",
  context: "#aab0b9",
  stationArea: "#f8f9fb",
  stationEdge: "#0b4ea2",
  stationBuilding: "#c3d3ec",
  stationBuildingLine: "#7f9cc9",
};

export const LEVEL_IDS = LEVELS;

const kind = (k: string | string[]) => (Array.isArray(k) ? ["in", ["get", "kind"], ["literal", k]] : ["==", ["get", "kind"], k]);

function levelLayers(l: Level, p: Palette, visible: boolean, stationBuildings: string[]): LayerSpecification[] {
  // edifici della stazione (building=train_station) in blu, quelli della città in grigio
  const isStation = ["in", ["get", "osm"], ["literal", stationBuildings]];
  const src = `lvl-${l}`;
  const vis = visible ? "visible" : "none";
  const L = (id: string) => `${l}:${id}`;
  return [
    { id: L("building"), type: "fill", source: src, filter: kind("building") as never, layout: { visibility: vis }, paint: { "fill-color": ["case", isStation, p.stationBuilding, p.building] as never, "fill-outline-color": ["case", isStation, p.stationBuildingLine, p.buildingLine] as never } },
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
    { id: L("steps"), type: "line", source: src, filter: kind("steps") as never, layout: { visibility: vis }, paint: { "line-color": p.steps, "line-width": ["interpolate", ["linear"], ["zoom"], 16, 3, 20, 12], "line-dasharray": [0.25, 0.25] } },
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

function layers3d(p: Palette): LayerSpecification[] {
  const color = [
    "match",
    ["get", "kind"],
    "building", p.building,
    "platform", "#b9cdea",
    ["room", "indoor-room"], p.room,
    "indoor-column", p.column,
    "hall-envelope", p.approx,
    "elevator", "#7fa6d6",
    "escalator", p.escalator,
    "stair-step", "#a8a296",
    "esc-step", "#5f6873",
    "handrail", "#2b2f36",
    "esc-glass", "#9fc3e8",
    "path", "#a8a397",
    "steps", p.steps,
    p.walk,
  ] as never;
  const extr = (id: string, source: string, filter: unknown, paint: Record<string, unknown>): LayerSpecification =>
    ({
      id,
      type: "fill-extrusion",
      source,
      filter,
      layout: { visibility: "none" },
      paint: { "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "top"], "fill-extrusion-vertical-gradient": false, ...paint },
    }) as LayerSpecification;
  return [
    ...LEVEL_ORDER.map((l) =>
      extr(`3d:${l}`, "stack3d", ["all", ["==", ["get", "level"], l], ["!=", ["get", "kind"], "hall-envelope"]], { "fill-extrusion-color": color, "fill-extrusion-opacity": 0.3 }),
    ),
    // ingombro stimato della hall AV: sempre tenue, per non sembrare un pavimento mappato
    extr("3d:approx", "stack3d", ["==", ["get", "kind"], "hall-envelope"], { "fill-extrusion-color": p.approx, "fill-extrusion-opacity": 0.18 }),
    // scale e scale mobili a gradini (piene) · vetri delle balaustre e vani ascensore (trasparenti)
    extr("3d:stairs", "stack3d", ["in", ["get", "kind"], ["literal", ["stair-step", "esc-step", "handrail"]]], { "fill-extrusion-color": color, "fill-extrusion-opacity": 1 }),
    extr("3d:glass", "stack3d", ["in", ["get", "kind"], ["literal", ["esc-glass", "elevator"]]], { "fill-extrusion-color": color, "fill-extrusion-opacity": 0.38 }),
    extr("3d:route", "route3d", ["boolean", true], {
      "fill-extrusion-color": ["case", ["get", "active"], p.approx, ["==", ["get", "kind"], "route-approx"], p.approx, "#0b4ea2"] as never,
      "fill-extrusion-opacity": 0.95,
    }),
    extr("3d:me", "me3d", ["boolean", true], { "fill-extrusion-color": "#2a7de1", "fill-extrusion-opacity": 0.95 }),
  ];
}

export function buildStyle(levels: Record<Level, LevelData>, current: Level, assets: Asset[] = [], station?: StationArea): StyleSpecification {
  const p = LIGHT;
  const sources: StyleSpecification["sources"] = {};
  for (const l of LEVELS) {
    sources[`lvl-${l}`] = { type: "geojson", data: levels[l] as never, attribution: OSM_ATTRIBUTION };
  }
  sources.station = {
    type: "geojson",
    data: (station && station.envelope.length > 3
      ? { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [station.envelope] } }
      : EMPTY_FC) as never,
  };
  sources.route = { type: "geojson", data: EMPTY_FC as never };
  // scale mobili orientate (dall'imbarco all'uscita), riempite quando arriva il grafo
  sources.arrows = { type: "geojson", data: EMPTY_FC as never };
  sources.me = { type: "geojson", data: EMPTY_FC as never };
  // la pila 3D si calcola solo quando serve (vedi MapView), per non rallentare l'avvio
  sources.stack3d = { type: "geojson", data: EMPTY_FC as never };
  void assets;
  sources.route3d = { type: "geojson", data: EMPTY_FC as never };
  sources.me3d = { type: "geojson", data: EMPTY_FC as never };
  return {
    version: 8,
    name: "bcn-light",
    sources,
    layers: [
      { id: "bg", type: "background", paint: { "background-color": p.bg } },
      // area della stazione: isola chiara sopra la città, bordo blu segnaletica (confine visivo approssimato)
      { id: "station:area", type: "fill", source: "station", paint: { "fill-color": p.stationArea } },
      { id: "station:edge", type: "line", source: "station", paint: { "line-color": p.stationEdge, "line-width": ["interpolate", ["linear"], ["zoom"], 15, 1.5, 19, 3], "line-opacity": 0.55 } },
      ...contextLayers(p, current),
      ...LEVELS.flatMap((l) => levelLayers(l, p, l === current, station?.buildings ?? [])),
      // verso delle scale mobili: frecce bianche lungo la rampa (solo icone, nessun glyph)
      {
        id: "conn:arrows-base",
        type: "line",
        source: "arrows",
        filter: ["has", current] as never,
        layout: { "line-cap": "round" },
        paint: { "line-color": p.escalator, "line-width": ["interpolate", ["linear"], ["zoom"], 16, 3, 20, 12] as never },
      },
      {
        id: "conn:arrows",
        type: "symbol",
        source: "arrows",
        minzoom: 17,
        filter: ["has", current] as never,
        layout: { "symbol-placement": "line", "symbol-spacing": 28, "icon-image": "esc-arrow", "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-rotation-alignment": "map", "icon-size": ["interpolate", ["linear"], ["zoom"], 17, 0.7, 20, 1.3] as never },
      },
      ...routeLayers("#0b4ea2", p.approx, "#ffffff"),
      // cerchio di incertezza della posizione (GPS)
      { id: "me:acc", type: "fill", source: "me", paint: { "fill-color": "#2a7de1", "fill-opacity": 0.12, "fill-outline-color": "#2a7de1" } },
      ...layers3d(p),
    ],
  };
}

/**
 * 2D: solo i layer del livello corrente. 3D: piani impilati, quello corrente opaco e gli altri
 * trasparenti; i layer 2D (a quota zero) sono nascosti per non confondersi con i prismi.
 */
export function applyLevelVisibility(map: MlMap, current: Level, mode3d = false) {
  for (const layer of map.getStyle().layers ?? []) {
    const [grp, sub] = layer.id.split(":");
    let vis: boolean | null = null;
    if (grp === "context") vis = !mode3d && current !== "L0";
    else if (LEVELS.includes(grp as Level)) vis = !mode3d && grp === current;
    else if (grp === "route" || grp === "me" || grp === "station") vis = !mode3d;
    else if (grp === "conn") {
      vis = !mode3d;
      map.setFilter(layer.id, ["has", current]);
    }
    else if (grp === "3d") {
      vis = mode3d;
      if (mode3d && LEVELS.includes(sub as Level)) map.setPaintProperty(layer.id, "fill-extrusion-opacity", sub === current ? 0.92 : 0.22);
    }
    if (vis !== null) map.setLayoutProperty(layer.id, "visibility", vis ? "visible" : "none");
  }
}

export const LAYERS_3D_LEVELS = LEVEL_ORDER.map((l) => `3d:${l}`);
