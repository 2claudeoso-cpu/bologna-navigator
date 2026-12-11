import { useEffect, useRef, useState } from "react";
import { useApp } from "../app/state";
import { usePosition } from "../app/position";
import { loadStairs3D } from "../data/load";
import type { SceneApi } from "./scene";
import { INITIAL_VIEW } from "../map/MapView";

/**
 * Vista 3D (Three.js), sopra la mappa quando è attivo il 3D. Three.js e il modello si caricano
 * solo alla prima apertura (import dinamico): l'avvio dell'app resta leggero.
 */
export function Scene3D() {
  const { data, state, dispatch, routeState, reducedMotion, graph } = useApp();
  const pos = usePosition();
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<SceneApi | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [heading, setHeading] = useState(0);
  const [top, setTop] = useState(false);
  const [above, setAbove] = useState(false);
  const latest = useRef({ state, routeState, pos });
  latest.current = { state, routeState, pos };

  useEffect(() => {
    let cancelled = false;
    const m = (window as unknown as { __map?: { getCenter(): { lng: number; lat: number }; getBearing(): number } }).__map;
    const c = m?.getCenter();
    Promise.all([import("./scene"), loadStairs3D()])
      .then(([mod, stairs]) => {
        if (cancelled || !el.current) return;
        const s = latest.current;
        api.current = mod.createScene(el.current, data, stairs.items, {
          level: s.state.level,
          center: c ? [c.lng, c.lat] : INITIAL_VIEW.center,
          bearing: m?.getBearing() ?? INITIAL_VIEW.bearing,
          reducedMotion,
          onPickLevel: (l) => dispatch({ type: "level", level: l }),
          onHeading: setHeading,
        });
        api.current.setRoute(s.routeState.status === "ok" ? s.routeState.instructions : null, s.state.travel ? s.state.stepIndex : null);
        api.current.setMe(s.pos.position);
        (window as unknown as { __scene3d?: SceneApi }).__scene3d = api.current; // ispezione nei test
        setStatus("ready");
      })
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
      api.current?.dispose();
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => api.current?.setLevel(state.level), [state.level, status]);
  useEffect(() => {
    api.current?.setRoute(routeState.status === "ok" ? routeState.instructions : null, state.travel ? state.stepIndex : null);
  }, [routeState, state.travel, state.stepIndex, status]);
  useEffect(() => api.current?.setMe(pos.position), [pos.position, status]);
  useEffect(() => api.current?.setGraph(graph), [graph, status]);
  useEffect(() => api.current?.setShowAbove(above), [above, status]);

  return (
    <div className="absolute inset-0 z-[5]" data-testid="scene3d">
      <div ref={el} className="three-host absolute inset-0" />
      {status === "ready" && (
        <div className="three-tools absolute left-3 z-[6] flex flex-col gap-2">
          <button
            type="button"
            className="three-btn"
            aria-label={`Bussola: nord ruotato di ${heading} gradi. Tocca per mettere il nord in alto`}
            onClick={() => api.current?.northUp()}
          >
            <span className="three-compass" style={{ transform: `rotate(${heading}deg)` }} aria-hidden>
              <svg viewBox="0 0 24 24" width="26" height="26">
                <path d="M12 2 L16 12 L12 10.5 L8 12 Z" fill="#c8102e" />
                <path d="M12 22 L8 12 L12 13.5 L16 12 Z" fill="#8a919c" />
              </svg>
              <span className="three-n">N</span>
            </span>
          </button>
          <button
            type="button"
            className="three-btn"
            aria-pressed={top}
            aria-label={top ? "Torna alla vista inclinata" : "Vista dall'alto"}
            onClick={() => {
              api.current?.setTopView(!top);
              setTop(!top);
            }}
          >
            <span className="text-[13px] font-bold">{top ? "3D" : "Alto"}</span>
          </button>
          <button
            type="button"
            className="three-btn"
            aria-pressed={above}
            aria-label={above ? "Nascondi i piani sopra" : "Mostra anche i piani sopra"}
            onClick={() => setAbove(!above)}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 3 L21 8 L12 13 L3 8 Z" opacity={above ? 1 : 0.35} />
              <path d="M3 13 L12 18 L21 13" />
            </svg>
          </button>
        </div>
      )}
      {status !== "ready" && (
        <div className="absolute inset-0 grid place-items-center bg-bg text-[15px] font-semibold text-ink-2">
          {status === "loading" ? "Preparo la vista 3D…" : "Vista 3D non disponibile su questo dispositivo."}
        </div>
      )}
    </div>
  );
}
