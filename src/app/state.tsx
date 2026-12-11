import { createContext, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import type { Graph, Level } from "../data/schema";
import { loadGraph, type AppData } from "../data/load";
import { Router, horizontalDistanceM, type Route } from "../routing/router";
import { buildInstructions, type Instruction, type LevelInfo } from "../routing/instructions";
import { buildIndex, type SearchItem } from "../search/search";

export type Tab = "map" | "search" | "routes" | "favorites" | "data";
export type PickMode = "from" | "to" | "me" | "fix";

/** Estremo di un percorso: sempre un nodo del grafo. */
export interface Endpoint {
  nodeId: string;
  label: string;
  level: Level;
  /** POI o impianto di origine, se scelto da lista */
  ref?: string;
}

export interface UiState {
  tab: Tab;
  level: Level;
  mode3d: boolean;
  selectedPoiId: string | null;
  resetViewTick: number;
  from: Endpoint | null;
  to: Endpoint | null;
  avoidStairs: boolean;
  /** scelta di un punto toccando la mappa: estremo del percorso, la mia posizione, correzione di un POI */
  pick: PickMode | null;
  /** POI di cui si sta correggendo la posizione (pick = "fix") */
  fixPoiId: string | null;
  travel: boolean;
  stepIndex: number;
}

type Action =
  | { type: "tab"; tab: Tab }
  | { type: "level"; level: Level }
  | { type: "toggle3d" }
  | { type: "select"; id: string | null; level?: Level }
  | { type: "resetView" }
  | { type: "endpoint"; which: "from" | "to"; ep: Endpoint | null }
  | { type: "swap" }
  | { type: "avoidStairs"; value: boolean }
  | { type: "pick"; which: PickMode | null; poiId?: string }
  | { type: "travel"; on: boolean }
  | { type: "step"; index: number };

function reducer(s: UiState, a: Action): UiState {
  switch (a.type) {
    case "tab":
      return { ...s, tab: a.tab, pick: a.tab === "map" ? s.pick : null };
    case "level":
      return { ...s, level: a.level };
    case "toggle3d":
      return { ...s, mode3d: !s.mode3d };
    case "select":
      return { ...s, selectedPoiId: a.id, level: a.level ?? s.level, tab: a.id ? "map" : s.tab };
    case "resetView":
      return { ...s, resetViewTick: s.resetViewTick + 1, mode3d: false };
    case "endpoint":
      return { ...s, [a.which]: a.ep, pick: null, travel: false, stepIndex: 0 };
    case "swap":
      return { ...s, from: s.to, to: s.from, travel: false, stepIndex: 0 };
    case "avoidStairs":
      return { ...s, avoidStairs: a.value, travel: false, stepIndex: 0 };
    case "pick":
      return { ...s, pick: a.which, fixPoiId: a.which === "fix" ? (a.poiId ?? null) : null, tab: a.which ? "map" : s.tab, selectedPoiId: null };
    case "travel":
      return { ...s, travel: a.on, stepIndex: 0, tab: a.on ? "map" : s.tab, selectedPoiId: null };
    case "step":
      return { ...s, stepIndex: a.index };
  }
}

const initial: UiState = {
  tab: "map",
  level: "L0",
  mode3d: false,
  selectedPoiId: null,
  resetViewTick: 0,
  from: null,
  to: null,
  avoidStairs: false,
  pick: null,
  fixPoiId: null,
  travel: false,
  stepIndex: 0,
};

export type RouteState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "none"; reason: string }
  | { status: "ok"; route: Route; instructions: Instruction[]; /** impianti segnalati evitati (piano B) */ avoided: string[] };

interface Ctx {
  state: UiState;
  dispatch: (a: Action) => void;
  data: AppData;
  dark: boolean;
  reducedMotion: boolean;
  graph: Graph | null;
  router: Router | null;
  routeState: RouteState;
  searchIndex: SearchItem[];
  levelInfo: Record<Level, LevelInfo>;
}

const AppCtx = createContext<Ctx | null>(null);

function useMedia(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}

export function AppProvider({ data, blockedAssets, children }: { data: AppData; blockedAssets: ReadonlySet<string>; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const dark = useMedia("(prefers-color-scheme: dark)");
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const [graph, setGraph] = useState<Graph | null>(null);

  // il grafo serve solo per i percorsi e per scegliere punti sulla mappa: caricato in background
  // (2,2 MB + validazione): rimandato a quando il browser è libero, per non rallentare la prima mappa
  useEffect(() => {
    const go = () => loadGraph().then(setGraph, (e) => console.error("grafo non caricato", e));
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(go, { timeout: 3000 });
    else setTimeout(go, 1500);
  }, []);

  const router = useMemo(() => (graph ? new Router(graph) : null), [graph]);
  const assets = useMemo(() => new Map(data.assets.assets.map((a) => [a.id, a])), [data]);
  const levelInfo = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(data.levels).map(([k, v]) => [k, { name: v.name, z: v.z, approxZ: v.zSource.startsWith("approssimata") }]),
      ) as Record<Level, LevelInfo>,
    [data],
  );
  const searchIndex = useMemo(() => buildIndex(data.pois.pois, data.assets.assets), [data]);

  const routeState = useMemo<RouteState>(() => {
    const { from, to, avoidStairs } = state;
    if (!from || !to) return { status: "idle" };
    if (!router) return { status: "loading" };
    if (from.nodeId === to.nodeId) return { status: "none", reason: "Partenza e arrivo coincidono." };
    const route = router.route(from.nodeId, to.nodeId, { avoidStairs, blockedAssets });
    // piano B: quali impianti segnalati sarebbero stati usati senza la segnalazione
    const unblocked = blockedAssets.size ? router.route(from.nodeId, to.nodeId, { avoidStairs }) : null;
    const avoided = (unblocked?.assetsUsed ?? []).filter((x) => blockedAssets.has(x)).map((x) => assets.get(x)?.name ?? x);
    if (!route) {
      if (avoided.length)
        return { status: "none", reason: `Con ${avoided.join(", ")} fuori servizio non esiste un'alternativa${avoidStairs ? " senza scale" : ""} nei dati attuali. Chiedi assistenza alla Sala Blu o rimuovi la segnalazione se l'impianto funziona.` };
      const withStairs = avoidStairs ? router.route(from.nodeId, to.nodeId, { blockedAssets }) : null;
      return {
        status: "none",
        reason: avoidStairs
          ? withStairs
            ? "Nessun percorso senza scale con i dati attuali. Esiste un percorso con scale o scale mobili: disattiva \"Senza scale\" per vederlo, oppure chiedi assistenza alla Sala Blu."
            : "Nessun percorso trovato: in questo tratto i collegamenti pedonali non sono ancora mappati."
          : "Nessun percorso trovato: in questo tratto i collegamenti pedonali non sono ancora mappati.",
      };
    }
    return { status: "ok", route, avoided, instructions: buildInstructions(route, { levels: levelInfo, assets, fromLabel: from.label, toLabel: to.label }) };
  }, [state.from, state.to, state.avoidStairs, router, levelInfo, assets, blockedAssets]);

  const value = useMemo(
    () => ({ state, dispatch, data, dark, reducedMotion, graph, router, routeState, searchIndex, levelInfo }),
    [state, data, dark, reducedMotion, graph, router, routeState, searchIndex, levelInfo],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp fuori da AppProvider");
  return c;
}

/** Converte un risultato di ricerca in estremo di percorso (null se senza posizione). */
export function endpointFromItem(it: SearchItem, graph?: Graph | null): Endpoint | null {
  if (it.kind === "poi") {
    const p = it.poi!;
    // POI corretto localmente: uso il nodo del grafo più vicino alla nuova posizione
    if (p.info.localOverride && p.geometry && graph) {
      const n = nearestGraphNode(graph, p.geometry.coordinates, p.level);
      if (n) return { nodeId: n.id, label: it.name, level: p.level, ref: it.id };
    }
    if (!p.nodeId) return null;
    return { nodeId: p.nodeId, label: it.name, level: it.level, ref: it.id };
  }
  const a = it.asset!;
  const osm = a.osm.split("/")[1];
  return { nodeId: `n${osm}@${a.levels[0]}`, label: a.name, level: a.levels[0]!, ref: it.id };
}

export function nearestGraphNode(graph: Graph, at: [number, number], level: Level, maxM = 80) {
  let best: { id: string; d: number } | null = null;
  for (const n of graph.nodes) {
    if (n.level !== level || n.poi) continue;
    const d = horizontalDistanceM(at, n.coord);
    if (d <= maxM && (!best || d < best.d)) best = { id: n.id, d };
  }
  return best;
}
