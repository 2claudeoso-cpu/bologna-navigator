import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./worker";
import { useApp } from "../app/state";
import { applyLevelVisibility, buildStyle } from "./style";
import { renderMarkers } from "./markers";
import { applyRouteFilters, routeGeoJSON, setRouteData } from "./route";
import { horizontalDistanceM } from "../routing/router";

/** Rotazione iniziale: asse dei binari orizzontale (banchina 10 OSM: 101,4° dal nord → 11,4°). */
export const INITIAL_BEARING = 11.4;
/** Vista iniziale: fabbricato viaggiatori e binari 1–11 (la stazione è lunga ~1 km: Ovest/Est si raggiungono spostando la mappa). */
export const INITIAL_VIEW = { center: [11.3428, 44.5063] as [number, number], zoom: 16.6, bearing: INITIAL_BEARING, pitch: 0 };
const PICK_MAX_M = 60;

/** Fasce di zoom per diradare i marker: sotto 16,5 solo binari; poi ingressi e ascensori; da 17,5 tutti i servizi. */
function zoomBucket(z: number) {
  return z < 16.5 ? "lo" : z < 17.5 ? "mid" : "hi";
}

export function MapView() {
  const app = useApp();
  const { state, dispatch, data, dark, reducedMotion, routeState } = app;
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const endMarkersRef = useRef<maplibregl.Marker[]>([]);
  const appRef = useRef(app);
  appRef.current = app;

  const instructions = routeState.status === "ok" ? routeState.instructions : null;
  const routeFc = useRef(routeGeoJSON(null));
  routeFc.current = routeGeoJSON(instructions);

  // creazione mappa
  useEffect(() => {
    if (!el.current) return;
    const map = new maplibregl.Map({
      container: el.current,
      style: buildStyle(data.levels, state.level, dark),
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
    const setBucket = () => (el.current!.dataset.z = zoomBucket(map.getZoom()));
    setBucket();
    map.on("zoom", setBucket);
    // dopo ogni (ri)caricamento dello stile ripristina livello, percorso e filtri
    map.on("style.load", () => {
      const a = appRef.current;
      applyLevelVisibility(map, a.state.level);
      setRouteData(map, routeFc.current);
      applyRouteFilters(map, a.state.level, a.state.travel ? a.state.stepIndex : null);
    });
    map.on("click", (e: MapMouseEvent) => {
      if ((e.originalEvent.target as HTMLElement).closest(".bcn-marker")) return;
      const a = appRef.current;
      if (a.state.pick) {
        pickNode(e.lngLat.toArray() as [number, number]);
        return;
      }
      a.dispatch({ type: "select", id: null });
    });
    function pickNode(at: [number, number]) {
      const a = appRef.current;
      if (!a.graph || !a.state.pick) return;
      let best: { id: string; d: number } | null = null;
      for (const n of a.graph.nodes) {
        if (n.level !== a.state.level) continue;
        const d = horizontalDistanceM(at, n.coord);
        if (!best || d < best.d) best = { id: n.id, d };
      }
      if (!best || best.d > PICK_MAX_M) {
        alert(`Nessun percorso mappato entro ${PICK_MAX_M} m da quel punto su questo piano.`);
        return;
      }
      const which = a.state.pick;
      a.dispatch({ type: "endpoint", which, ep: { nodeId: best.id, label: `Punto sulla mappa (${a.data.levels[a.state.level].name})`, level: a.state.level } });
      a.dispatch({ type: "tab", tab: "routes" });
    }
    mapRef.current = map;
    (window as unknown as { __map?: maplibregl.Map }).__map = map; // ispezione nei test e2e
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // tema: ricostruisce lo stile (sorgenti locali: immediato); "style.load" ripristina lo stato
  useEffect(() => {
    mapRef.current?.setStyle(buildStyle(data.levels, appRef.current.state.level, dark), { diff: false });
  }, [dark, data.levels]);

  // livello
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    applyLevelVisibility(map, state.level);
    applyRouteFilters(map, state.level, state.travel ? state.stepIndex : null);
  }, [state.level, state.travel, state.stepIndex]);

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

  // marker POI del livello corrente
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of markersRef.current) m.remove();
    markersRef.current = renderMarkers(map, data, state.level, state.selectedPoiId, (id, level) => {
      if (appRef.current.state.pick) return; // in modalità scelta punto i marker non aprono schede
      dispatch({ type: "select", id, level });
    });
  }, [data, state.level, state.selectedPoiId, dispatch]);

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

  // 2D/3D (inclinazione; i livelli impilati arrivano in Fase 6)
  useEffect(() => {
    mapRef.current?.easeTo({ pitch: state.mode3d ? 55 : 0, duration: reducedMotion ? 0 : 500 });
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
    <div className="absolute inset-0">
      <div ref={el} className="h-full w-full" data-testid="map" aria-label="Mappa della stazione" role="application" />
    </div>
  );
}
