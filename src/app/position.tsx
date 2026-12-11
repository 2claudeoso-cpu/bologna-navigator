import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Level } from "../data/schema";
import type { UserPosition } from "../position/types";
import { GeolocationProvider } from "../position/providers";
import { requestCompassPermission, requestMotionPermission, watchHeading } from "../position/compass";
import { DEFAULT_STEP_M, SNAP_MAX_M, StepDetector, movePoint, projectOnPolyline } from "../position/pdr";
import { horizontalDistanceM } from "../routing/router";
import { useApp } from "./state";
import { showToast } from "./user";

interface PosCtx {
  position: UserPosition | null;
  setManual: (coord: [number, number], level: Level, label?: string) => void;
  clear: () => void;
  heading: number | null;
  compassOn: boolean;
  toggleCompass: () => Promise<void>;
  gpsOn: boolean;
  toggleGps: () => void;
  pdrOn: boolean;
  togglePdr: () => Promise<void>;
  steps: number;
  /** nodo del grafo più vicino alla posizione (per usarla come partenza) */
  nearestNode: () => { nodeId: string; distanceM: number } | null;
}

const Ctx = createContext<PosCtx | null>(null);

export function PositionProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const appRef = useRef(app);
  appRef.current = app;
  const [position, setPosition] = useState<UserPosition | null>(null);
  const posRef = useRef<UserPosition | null>(null);
  posRef.current = position;
  const [heading, setHeading] = useState<number | null>(null);
  const headingRef = useRef<number | null>(null);
  headingRef.current = heading;
  const [compassOn, setCompassOn] = useState(false);
  const [gpsOn, setGpsOn] = useState(false);
  const [pdrOn, setPdrOn] = useState(false);
  const [steps, setSteps] = useState(0);
  const gps = useRef(new GeolocationProvider());

  const setManual = useCallback((coord: [number, number], level: Level, label?: string) => {
    setPosition({ coord, level, source: "manual", updatedAt: Date.now(), label });
  }, []);
  const clear = useCallback(() => setPosition(null), []);

  // bussola
  useEffect(() => {
    if (!compassOn) return;
    return watchHeading((h) => setHeading(h));
  }, [compassOn]);
  const toggleCompass = useCallback(async () => {
    if (compassOn) {
      setCompassOn(false);
      setHeading(null);
      return;
    }
    const r = await requestCompassPermission();
    if (r === "granted") setCompassOn(true);
    else showToast(r === "unsupported" ? "Bussola non disponibile su questo dispositivo." : "Permesso per la bussola negato.");
  }, [compassOn]);

  // GPS: solo indizio, il piano resta quello attuale scelto dall'utente
  const toggleGps = useCallback(() => {
    if (gpsOn) {
      gps.current.stop();
      setGpsOn(false);
      return;
    }
    const av = gps.current.available();
    if (!av.ok) {
      showToast(av.reason);
      return;
    }
    setGpsOn(true);
    gps.current.start(
      (p) => setPosition({ ...p, level: appRef.current.state.level, updatedAt: Date.now() } as UserPosition),
      (msg) => {
        showToast(msg);
        setGpsOn(false);
      },
    );
  }, [gpsOn]);
  useEffect(() => () => gps.current.stop(), []);

  // nodo/arco più vicino sul livello
  const nearestNode = useCallback(() => {
    const p = posRef.current;
    const g = appRef.current.graph;
    if (!p || !g) return null;
    let best: { nodeId: string; distanceM: number } | null = null;
    for (const n of g.nodes) {
      if (n.level !== p.level || n.poi) continue;
      const d = horizontalDistanceM(p.coord, n.coord);
      if (!best || d < best.distanceM) best = { nodeId: n.id, distanceM: d };
    }
    return best;
  }, []);

  // PDR: un passo → avanzamento nella direzione della bussola, poi aggancio al percorso
  const onStep = useCallback(() => {
    const p = posRef.current;
    const h = headingRef.current;
    if (!p || h === null) return;
    let next = movePoint(p.coord, DEFAULT_STEP_M, h);
    const a = appRef.current;
    let level = p.level;
    if (a.state.travel && a.routeState.status === "ok") {
      const ins = a.routeState.instructions;
      const cur = ins[a.state.stepIndex];
      if (cur && !cur.toLevel && cur.coords.length >= 2) {
        level = cur.level;
        const pr = projectOnPolyline(next, cur.coords);
        if (pr && pr.distanceM <= SNAP_MAX_M) {
          next = pr.point;
          // fine del tratto: passa all'istruzione successiva
          if (pr.totalM - pr.alongM < 3 && a.state.stepIndex < ins.length - 1) a.dispatch({ type: "step", index: a.state.stepIndex + 1 });
        }
      }
    } else if (a.graph) {
      // aggancio ai corridoi: proiezione sugli archi a piedi del livello entro SNAP_MAX_M
      let best: { point: [number, number]; d: number } | null = null;
      const nodes = new Map(a.graph.nodes.map((n) => [n.id, n]));
      for (const e of a.graph.edges) {
        if (e.type !== "walk") continue;
        const n1 = nodes.get(e.from);
        const n2 = nodes.get(e.to);
        if (!n1 || !n2 || n1.level !== level || n2.level !== level) continue;
        if (horizontalDistanceM(n1.coord, next) > 150) continue;
        const pr = projectOnPolyline(next, [n1.coord, n2.coord]);
        if (pr && (!best || pr.distanceM < best.d)) best = { point: pr.point, d: pr.distanceM };
      }
      if (best && best.d <= SNAP_MAX_M) next = best.point;
    }
    setSteps((s) => s + 1);
    setPosition({ coord: next, level, source: "pdr", updatedAt: Date.now(), accuracyM: undefined });
  }, []);

  useEffect(() => {
    if (!pdrOn) return;
    const det = new StepDetector();
    const onMotion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      if (g && g.x !== null && g.y !== null && g.z !== null && det.push(g.x, g.y, g.z, e.timeStamp)) onStep();
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [pdrOn, onStep]);

  const togglePdr = useCallback(async () => {
    if (pdrOn) {
      setPdrOn(false);
      return;
    }
    if (!posRef.current) {
      showToast("Prima imposta la tua posizione (tocca la mappa o un punto di interesse).");
      return;
    }
    const m = await requestMotionPermission();
    if (m !== "granted") {
      showToast(m === "unsupported" ? "Sensori di movimento non disponibili su questo dispositivo." : "Permesso per i sensori di movimento negato.");
      return;
    }
    if (!compassOn) {
      const c = await requestCompassPermission();
      if (c !== "granted") {
        showToast("Serve la bussola per la navigazione a passi.");
        return;
      }
      setCompassOn(true);
    }
    setSteps(0);
    setPdrOn(true);
    showToast("Navigazione a passi attiva: tieni il telefono davanti a te. Riallinea la posizione quando passi da un punto noto.");
  }, [pdrOn, compassOn]);

  const value = useMemo(
    () => ({ position, setManual, clear, heading, compassOn, toggleCompass, gpsOn, toggleGps, pdrOn, togglePdr, steps, nearestNode }),
    [position, setManual, clear, heading, compassOn, toggleCompass, gpsOn, toggleGps, pdrOn, togglePdr, steps, nearestNode],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePosition(): PosCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePosition fuori da PositionProvider");
  return c;
}
