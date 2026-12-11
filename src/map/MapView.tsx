import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./worker";
import { useApp } from "../app/state";
import { applyLevelVisibility, buildStyle } from "./style";
import { renderMarkers } from "./markers";

/** Rotazione iniziale: asse dei binari orizzontale (banchina 10 OSM: 101,4° dal nord → 11,4°). */
export const INITIAL_BEARING = 11.4;
/** Vista iniziale: fabbricato viaggiatori e binari 1–11 (la stazione è lunga ~1 km: Ovest/Est si raggiungono spostando la mappa). */
export const INITIAL_VIEW = { center: [11.3428, 44.5063] as [number, number], zoom: 16.6, bearing: INITIAL_BEARING, pitch: 0 };

/** Fasce di zoom per diradare i marker: sotto 16,5 solo binari; poi ingressi e ascensori; da 17,5 tutti i servizi. */
function zoomBucket(z: number) {
  return z < 16.5 ? "lo" : z < 17.5 ? "mid" : "hi";
}

export function MapView() {
  const { state, dispatch, data, dark, reducedMotion } = useApp();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const readyRef = useRef(false);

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
      dragRotate: true,
      touchPitch: true,
      pitchWithRotate: true,
    });
    map.touchZoomRotate.enableRotation();
    const setBucket = () => (el.current!.dataset.z = zoomBucket(map.getZoom()));
    setBucket();
    map.on("zoom", setBucket);
    map.on("load", () => {
      readyRef.current = true;
      map.resize();
    });
    map.on("click", (e: MapMouseEvent) => {
      // tocco sulla mappa fuori dai marker: chiude la scheda
      if (!(e.originalEvent.target as HTMLElement).closest(".bcn-marker")) dispatch({ type: "select", id: null });
    });
    mapRef.current = map;
    (window as unknown as { __map?: maplibregl.Map }).__map = map; // ispezione nei test e2e
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // tema: ricostruisce lo stile (le sorgenti GeoJSON sono locali, è immediato)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(buildStyle(data.levels, state.level, dark));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, data.levels]);

  // livello
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => applyLevelVisibility(map, state.level);
    if (map.isStyleLoaded()) apply();
    else map.once("idle", apply);
  }, [state.level]);

  // marker (POI del livello corrente)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of markersRef.current) m.remove();
    markersRef.current = renderMarkers(map, data, state.level, state.selectedPoiId, (id, level) => dispatch({ type: "select", id, level }));
  }, [data, state.level, state.selectedPoiId, dispatch]);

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
