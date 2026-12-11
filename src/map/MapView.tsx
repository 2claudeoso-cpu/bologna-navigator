import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./worker";
import { useApp } from "../app/state";
import { LAYERS_3D_LEVELS, applyLevelVisibility, buildStyle } from "./style";
import { LEVEL_BASE, buildStack, meStack, routeStack } from "./stack3d";
import type { Level, Stair3D } from "../data/schema";
import { loadStairs3D } from "../data/load";
import { renderMarkers } from "./markers";
import { escalatorArrows } from "./connectors";
import { applyRouteFilters, routeGeoJSON, setRouteData } from "./route";
import { horizontalDistanceM } from "../routing/router";
import { usePosition } from "../app/position";
import { showToast, useUser } from "../app/user";
import { movePoint } from "../position/pdr";
import { floorLabel } from "../data/floors";
import { openPhotos, usePhotos } from "../photos/photos";
import type { Photo } from "../data/schema";
import type { FeatureCollection } from "geojson";
import type { GeoJSONSource } from "maplibre-gl";

function accuracyCircle(center: [number, number], r: number): FeatureCollection {
  const ring = Array.from({ length: 41 }, (_, i) => movePoint(center, r, (i * 360) / 40));
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }] };
}

/** Rotazione iniziale: asse dei binari orizzontale (banchina 10 OSM: 101,4° dal nord → 11,4°). */
export const INITIAL_BEARING = 11.4;
/** Vista iniziale: fabbricato viaggiatori e binari 1–11 (la stazione è lunga ~1 km: Ovest/Est si raggiungono spostando la mappa). */
export const INITIAL_VIEW = { center: [11.3428, 44.5063] as [number, number], zoom: 16.6, bearing: INITIAL_BEARING, pitch: 0 };
const PICK_MAX_M = 60;
/** La vista 3D ora è in Three.js (src/three/Scene3D.tsx): i layer 3D di MapLibre restano spenti. */
const MAPLIBRE_3D = false as boolean;

/** Fasce di zoom per diradare i marker: sotto 16,5 solo binari; poi ingressi e ascensori; da 17,5 tutti i servizi. */
function zoomBucket(z: number) {
  return z < 16.5 ? "lo" : z < 17.5 ? "mid" : "hi";
}

export function MapView() {
  const app = useApp();
  const { state, dispatch, data, reducedMotion, routeState } = app;
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const photoMarkersRef = useRef<maplibregl.Marker[]>([]);
  const photos = usePhotos();
  const endMarkersRef = useRef<maplibregl.Marker[]>([]);
  const appRef = useRef(app);
  appRef.current = app;
  const pos = usePosition();
  const user = useUser();
  const extRef = useRef({ pos, user });
  extRef.current = { pos, user };
  const meMarkerRef = useRef<maplibregl.Marker | null>(null);
  const sync3dRef = useRef<() => void>(() => {});
  const stackRef = useRef<ReturnType<typeof buildStack> | null>(null);
  const stackLoadedRef = useRef(new WeakSet<object>());
  const stairsRef = useRef<Stair3D[] | null>(null);
  const stairsLoadingRef = useRef(false);
  const meFc = useRef<FeatureCollection>({ type: "FeatureCollection", features: [] });

  const instructions = routeState.status === "ok" ? routeState.instructions : null;
  const routeFc = useRef(routeGeoJSON(null));
  routeFc.current = routeGeoJSON(instructions);

  // creazione mappa
  useEffect(() => {
    if (!el.current) return;
    const map = new maplibregl.Map({
      container: el.current,
      style: buildStyle(data.levels, state.level, data.assets.assets, data.landmarks.station),
      ...INITIAL_VIEW,
      maxBounds: [
        [11.325, 44.497],
        [11.362, 44.516],
      ],
      minZoom: 14.5,
      maxZoom: 21,
      maxPitch: 70,
      attributionControl: { compact: true },
    });
    map.touchZoomRotate.enableRotation();
    // in 3D la camera punta a metà profondità della stazione (i piani sono alzati di Z_OFFSET)
    map.setCenterClampedToGround(false);
    // barra della scala in metri (in basso a sinistra, sopra la barra delle sezioni)
    map.addControl(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 110 }), "bottom-left");
    // freccia per il verso delle scale mobili, disegnata al volo (lo stile non ha sprite)
    map.on("styleimagemissing", (e: { id: string }) => {
      if (e.id !== "esc-arrow" || map.hasImage("esc-arrow")) return;
      const s = 2;
      const c = document.createElement("canvas");
      c.width = c.height = 16 * s;
      const g = c.getContext("2d")!;
      g.scale(s, s);
      g.strokeStyle = "#ffffff";
      g.lineWidth = 2.6;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(5, 3);
      g.lineTo(11, 8);
      g.lineTo(5, 13);
      g.stroke();
      const img = g.getImageData(0, 0, c.width, c.height);
      map.addImage("esc-arrow", { width: c.width, height: c.height, data: new Uint8Array(img.data.buffer) }, { pixelRatio: s });
    });
    const setBucket = () => (el.current!.dataset.z = zoomBucket(map.getZoom()));
    setBucket();
    map.on("zoom", setBucket);
    // dopo ogni (ri)caricamento dello stile ripristina livello, percorso e filtri
    map.on("style.load", () => {
      const a = appRef.current;
      applyLevelVisibility(map, a.state.level, MAPLIBRE_3D && a.state.mode3d);
      setRouteData(map, routeFc.current);
      applyRouteFilters(map, a.state.level, a.state.travel ? a.state.stepIndex : null);
      (map.getSource("me") as GeoJSONSource | undefined)?.setData(meFc.current);
      (map.getSource("arrows") as GeoJSONSource | undefined)?.setData(escalatorArrows(a.graph));
      sync3d();
    });
    map.on("click", (e: MapMouseEvent) => {
      if ((e.originalEvent.target as HTMLElement).closest(".bcn-marker")) return;
      const a = appRef.current;
      if (MAPLIBRE_3D && a.state.mode3d) {
        // in 3D un tocco su un piano lo rende quello corrente
        const hit = map.queryRenderedFeatures(e.point, { layers: LAYERS_3D_LEVELS });
        const lvl = hit[0]?.properties?.level as Level | undefined;
        if (lvl && lvl !== a.state.level) a.dispatch({ type: "level", level: lvl });
        return;
      }
      if (a.state.pick) {
        pickNode(e.lngLat.toArray() as [number, number]);
        return;
      }
      a.dispatch({ type: "select", id: null });
    });
    function pickNode(at: [number, number]) {
      const a = appRef.current;
      if (!a.state.pick) return;
      const lvlName = a.data.levels[a.state.level].name;
      if (a.state.pick === "me") {
        extRef.current.pos.setManual(at, a.state.level, `Punto sulla mappa (${lvlName})`);
        a.dispatch({ type: "pick", which: null });
        showToast(`Posizione impostata su ${lvlName}.`);
        return;
      }
      if (a.state.pick === "fix") {
        const poiId = a.state.fixPoiId;
        const p = a.data.pois.pois.find((x) => x.id === poiId);
        a.dispatch({ type: "pick", which: null });
        if (!p) return;
        void extRef.current.user
          .saveOverride({ kind: "poi-position", id: p.id, poiId: p.id, poiName: p.name, level: a.state.level, coord: at, note: "", createdAt: new Date().toISOString() })
          .then(() => {
            showToast(`Posizione di «${p.name}» corretta. Puoi esportarla da Preferiti.`);
            a.dispatch({ type: "select", id: p.id, level: a.state.level });
          });
        return;
      }
      if (!a.graph) return;
      let best: { id: string; d: number } | null = null;
      for (const n of a.graph.nodes) {
        if (n.level !== a.state.level) continue;
        const d = horizontalDistanceM(at, n.coord);
        if (!best || d < best.d) best = { id: n.id, d };
      }
      if (!best || best.d > PICK_MAX_M) {
        showToast(`Nessun percorso mappato entro ${PICK_MAX_M} m da quel punto su questo piano.`);
        return;
      }
      const which = a.state.pick;
      a.dispatch({ type: "endpoint", which, ep: { nodeId: best.id, label: `Punto sulla mappa (${lvlName})`, level: a.state.level } });
      a.dispatch({ type: "tab", tab: "routes" });
    }
    function sync3d() {
      const a = appRef.current;
      if (!(MAPLIBRE_3D && a.state.mode3d)) return;
      const src = map.getSource("stack3d") as GeoJSONSource | undefined;
      // scale 3D: caricate alla prima apertura del 3D, poi la pila si ricostruisce con i gradini
      if (!stairsRef.current && !stairsLoadingRef.current) {
        stairsLoadingRef.current = true;
        loadStairs3D()
          .then((f) => {
            stairsRef.current = f.items;
            stackRef.current = null;
            stackLoadedRef.current = new WeakSet();
            sync3d();
          })
          .catch(() => showToast("Scale 3D non disponibili: mostro solo i piani."));
      }
      if (src && !stackLoadedRef.current.has(src)) {
        stackRef.current ??= buildStack(a.data.levels, a.data.assets.assets, stairsRef.current ?? []);
        src.setData(stackRef.current as never);
        stackLoadedRef.current.add(src);
      }
      const ins = a.routeState.status === "ok" ? a.routeState.instructions : null;
      (map.getSource("route3d") as GeoJSONSource | undefined)?.setData(routeStack(ins, a.state.travel ? a.state.stepIndex : null) as never);
      const p = extRef.current.pos.position;
      (map.getSource("me3d") as GeoJSONSource | undefined)?.setData(meStack(p) as never);
    }
    sync3dRef.current = sync3d;
    mapRef.current = map;
    (window as unknown as { __map?: maplibregl.Map }).__map = map; // ispezione nei test e2e
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // livello e modalità 2D/3D
  useEffect(() => {
    const map = mapRef.current;
    if (el.current) el.current.dataset.mode = state.mode3d ? "3d" : "2d";
    if (!map || !map.isStyleLoaded()) return;
    applyLevelVisibility(map, state.level, MAPLIBRE_3D && state.mode3d);
    applyRouteFilters(map, state.level, state.travel ? state.stepIndex : null);
    sync3dRef.current();
    if (MAPLIBRE_3D && state.mode3d) map.easeTo({ elevation: LEVEL_BASE[state.level] - 4, duration: reducedMotion ? 0 : 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.level, state.mode3d, state.travel, state.stepIndex]);

  // dati 3D dinamici: percorso e posizione
  useEffect(() => {
    if (mapRef.current?.isStyleLoaded()) sync3dRef.current();
  }, [routeState, pos.position]);

  // percorso
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    setRouteData(map, routeFc.current);
    applyRouteFilters(map, state.level, state.travel ? state.stepIndex : null);
    // inquadra il percorso quando cambia (non in modalità viaggio, che inquadra il passo)
    if (instructions && !state.travel) {
      const pts = instructions.filter((i) => i.level === state.level).flatMap((i) => i.coords);
      if (pts.length >= 2) {
        const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
        map.fitBounds(b, { padding: { top: 140, bottom: 220, left: 40, right: 70 }, bearing: map.getBearing(), maxZoom: 19, duration: reducedMotion ? 0 : 600 });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instructions]);

  // marker estremi del percorso
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of endMarkersRef.current) m.remove();
    endMarkersRef.current = [];
    const g = app.graph;
    if (!g) return;
    for (const [ep, cls, label] of [
      [state.from, "end-from", "Partenza"],
      [state.to, "end-to", "Arrivo"],
    ] as const) {
      if (!ep) continue;
      const n = g.nodes.find((x) => x.id === ep.nodeId);
      if (!n) continue;
      const e = document.createElement("div");
      e.className = `end-marker ${cls}${n.level === state.level ? "" : " other-level"}`;
      e.setAttribute("aria-label", `${label}: ${ep.label}`);
      endMarkersRef.current.push(new maplibregl.Marker({ element: e, anchor: "center" }).setLngLat(n.coord).addTo(map));
    }
  }, [state.from, state.to, state.level, app.graph]);

  // la mia posizione: punto blu, cono della direzione, cerchio di incertezza (GPS)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const p = pos.position;
    if (!p) {
      meMarkerRef.current?.remove();
      meMarkerRef.current = null;
    } else {
      if (!meMarkerRef.current) {
        const e = document.createElement("div");
        e.className = "me-marker";
        e.innerHTML = '<div class="me-cone"></div><div class="me-dot"></div>';
        e.setAttribute("aria-label", "La mia posizione");
        meMarkerRef.current = new maplibregl.Marker({ element: e, anchor: "center", rotationAlignment: "map", pitchAlignment: "map" }).setLngLat(p.coord).addTo(map);
      }
      const m = meMarkerRef.current;
      m.setLngLat(p.coord);
      m.setRotation(pos.heading ?? 0);
      const el2 = m.getElement();
      el2.classList.toggle("has-heading", pos.heading !== null);
      el2.classList.toggle("other-level", p.level !== state.level);
      el2.classList.toggle("estimated", p.source === "pdr");
    }
    meFc.current = p?.accuracyM && p.level === state.level ? accuracyCircle(p.coord, p.accuracyM) : { type: "FeatureCollection", features: [] };
    if (map.isStyleLoaded()) (map.getSource("me") as GeoJSONSource | undefined)?.setData(meFc.current);
  }, [pos.position, pos.heading, state.level]);

  // marker POI del livello corrente
  // foto Commons con posizione: una fotocamera per gruppo (scatti entro 20 m, visibile solo da vicino), tocco = apre le foto
  useEffect(() => {
    const map = mapRef.current;
    for (const m of photoMarkersRef.current) m.remove();
    photoMarkersRef.current = [];
    if (!map || !photos) return;
    const groups: { at: [number, number]; list: Photo[] }[] = [];
    for (const p of photos.items) {
      if (!p.coord || p.level !== state.level) continue;
      const g = groups.find((x) => horizontalDistanceM(x.at, p.coord!) < 20);
      if (g) g.list.push(p);
      else groups.push({ at: p.coord, list: [p] });
    }
    for (const g of groups) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "bcn-marker marker-hit zmin-hi photo-marker";
      el.setAttribute("aria-label", g.list.length > 1 ? `${g.list.length} foto scattate qui` : `Foto: ${g.list[0]!.title}`);
      el.innerHTML =
        '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>' +
        (g.list.length > 1 ? `<span class="photo-count">${g.list.length}</span>` : "");
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        openPhotos(g.list);
      });
      photoMarkersRef.current.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(g.at).addTo(map));
    }
  }, [photos, state.level]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of markersRef.current) m.remove();
    markersRef.current = renderMarkers(
      map,
      data,
      app.graph,
      state.level,
      state.selectedPoiId,
      (id, level) => {
        if (appRef.current.state.pick) return; // in modalità scelta punto i marker non aprono schede
        dispatch({ type: "select", id, level });
      },
      (level) => {
        if (appRef.current.state.pick) return;
        dispatch({ type: "level", level });
        showToast(`Sei passato a ${data.levels[level].name} (${floorLabel(level)}).`);
      },
    );
  }, [data, app.graph, state.level, state.selectedPoiId, dispatch]);

  // frecce delle scale mobili: arrivano col grafo (caricato dopo la mappa)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !app.graph) return;
    const apply = () => (map.getSource("arrows") as GeoJSONSource | undefined)?.setData(escalatorArrows(app.graph));
    // il grafo può arrivare mentre lo stile sta ancora caricando: in quel caso si aspetta
    if (map.isStyleLoaded()) apply();
    else map.once("idle", apply);
  }, [app.graph]);

  // modalità viaggio: livello e inquadratura del passo corrente
  useEffect(() => {
    if (!state.travel || !instructions) return;
    const ins = instructions[state.stepIndex];
    const map = mapRef.current;
    if (!ins || !map) return;
    if (ins.level !== state.level) dispatch({ type: "level", level: ins.level });
    const pts = ins.coords;
    if (pts.length === 1) map.easeTo({ center: pts[0], zoom: 19, duration: reducedMotion ? 0 : 500 });
    else {
      const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      map.fitBounds(b, { padding: { top: 200, bottom: 200, left: 50, right: 50 }, maxZoom: 19.5, bearing: map.getBearing(), duration: reducedMotion ? 0 : 500 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.travel, state.stepIndex, instructions]);

  // 2D/3D: in 3D inclina e allontana per vedere la pila dei piani
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const z = map.getZoom();
    map.easeTo(
      MAPLIBRE_3D && state.mode3d
        ? // quote vere: la stazione è profonda 23 m, serve avvicinarsi per vedere scale e gradini
          { pitch: 62, zoom: Math.max(z, 17.8), elevation: LEVEL_BASE[appRef.current.state.level] - 4, padding: { top: 120, bottom: 0, left: 0, right: 0 }, duration: reducedMotion ? 0 : 700 }
        : { pitch: 0, elevation: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: reducedMotion ? 0 : 500 },
    );
  }, [state.mode3d, reducedMotion]);

  // vista iniziale
  useEffect(() => {
    if (!state.resetViewTick) return;
    mapRef.current?.easeTo({ ...INITIAL_VIEW, duration: reducedMotion ? 0 : 700 });
  }, [state.resetViewTick, reducedMotion]);

  // centra il POI selezionato
  useEffect(() => {
    const p = data.pois.pois.find((x) => x.id === state.selectedPoiId);
    if (p?.geometry && mapRef.current) {
      mapRef.current.easeTo({ center: p.geometry.coordinates, offset: [0, -120], duration: reducedMotion ? 0 : 400 });
    }
  }, [state.selectedPoiId, data, reducedMotion]);

  // wrapper assoluto: MapLibre imposta position:relative sul proprio contenitore
  return (
    <div className="absolute inset-0" data-picking={state.pick ? "true" : undefined}>
      <div ref={el} className="h-full w-full" data-testid="map" aria-label="Mappa della stazione" role="application" />
    </div>
  );
}
