import { useEffect, useRef, useState } from "react";
import { useApp } from "../app/state";
import { usePosition } from "../app/position";
import { loadStairs3D } from "../data/load";
import type { SceneApi, WalkState } from "./scene";
import { FLOOR, fmtFloor } from "../data/floors";
import { PhotoStrip, nearbyPhotos, usePhotos } from "../photos/photos";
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
  const [walk, setWalk] = useState<WalkState | null>(null);
  const [walkMsg, setWalkMsg] = useState<string | null>(null);
  const photos = usePhotos();
  const walkPhotos = walk && photos && !walk.moving ? nearbyPhotos(photos.items, walk.node.coord, walk.node.level, 35) : [];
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
          onWalk: setWalk,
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
  useEffect(() => api.current?.setRouteNodes(routeState.status === "ok" ? routeState.route.nodes.map((n) => n.id) : null), [routeState, status]);
  // si esce dalla vista omino anche lasciando il 3D (smontaggio) o con Esc
  useEffect(() => {
    if (!walk) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") api.current?.exitWalk();
      else if (e.key === "ArrowUp") api.current?.walkAhead();
      else if (e.key === "ArrowLeft") api.current?.walkTurn(-30);
      else if (e.key === "ArrowRight") api.current?.walkTurn(30);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [walk]);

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
            aria-pressed={!!walk}
            aria-label={walk ? "Esci dalla vista omino" : "Vista omino: guarda la stazione dall'interno"}
            onClick={() => {
              if (walk) return api.current?.exitWalk();
              const ok = api.current?.enterWalk();
              setWalkMsg(ok ? null : "Su questo piano non ci sono percorsi mappati da cui guardare.");
            }}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden fill="currentColor">
              <circle cx="12" cy="4.5" r="2.5" />
              <path d="M9 8.5h6l1.2 6.5h-2.2l-.6 7h-2.8l-.6-7H7.8z" />
            </svg>
          </button>
          {!walk && (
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
          )}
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
      {walkMsg && !walk && (
        <div role="status" className="absolute inset-x-3 z-[6] rounded-xl bg-white p-3 text-[14px] font-semibold shadow" style={{ bottom: "calc(env(safe-area-inset-bottom) + 92px)" }}>
          {walkMsg}
        </div>
      )}
      {walk && (
        <div className="walk-panel absolute left-3 z-[6]" role="region" aria-label="Vista omino">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-ink-2" aria-live="polite">
              {walk.moving ? "Cammino…" : `Piano ${fmtFloor(FLOOR[walk.node.level])} · trascina per guardarti intorno, tocca una freccia per andare`}
            </p>
            <button type="button" className="walk-exit" onClick={() => api.current?.exitWalk()}>
              Esci
            </button>
          </div>
          <PhotoStrip photos={walkPhotos} label="Foto reali qui vicino (Commons)" />
          {!walk.moving && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="walk-chip" aria-label="Gira a sinistra" onClick={() => api.current?.walkTurn(-45)}>
                ↺
              </button>
              <button type="button" className="walk-chip walk-main" onClick={() => api.current?.walkAhead()}>
                ▲ Avanti
              </button>
              <button type="button" className="walk-chip" aria-label="Gira a destra" onClick={() => api.current?.walkTurn(45)}>
                ↻
              </button>
              {walk.hops
                .filter((h) => h.toLevel)
                .map((h) => (
                  <button key={h.key} type="button" className={`walk-chip walk-vert${h.onRoute ? " on-route" : ""}`} onClick={() => api.current?.walkGo(h.key)}>
                    {h.label}
                  </button>
                ))}
              {walk.hops
                .filter((h) => !h.toLevel)
                .map((h) => (
                  <button key={h.key} type="button" className="sr-only" onClick={() => api.current?.walkGo(h.key)}>
                    {`Cammina ${h.label} verso ${Math.round(h.bearing)} gradi${h.onRoute ? ", sul percorso" : ""}`}
                  </button>
                ))}
            </div>
          )}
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
