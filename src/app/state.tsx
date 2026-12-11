import { createContext, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import type { Level } from "../data/schema";
import type { AppData } from "../data/load";

export type Tab = "map" | "search" | "routes" | "favorites";

export interface UiState {
  tab: Tab;
  level: Level;
  mode3d: boolean;
  selectedPoiId: string | null;
  /** incrementato per chiedere alla mappa di tornare alla vista iniziale */
  resetViewTick: number;
}

type Action =
  | { type: "tab"; tab: Tab }
  | { type: "level"; level: Level }
  | { type: "toggle3d" }
  | { type: "select"; id: string | null; level?: Level }
  | { type: "resetView" };

function reducer(s: UiState, a: Action): UiState {
  switch (a.type) {
    case "tab":
      return { ...s, tab: a.tab };
    case "level":
      return { ...s, level: a.level };
    case "toggle3d":
      return { ...s, mode3d: !s.mode3d };
    case "select":
      return { ...s, selectedPoiId: a.id, level: a.level ?? s.level, tab: a.id ? "map" : s.tab };
    case "resetView":
      return { ...s, resetViewTick: s.resetViewTick + 1, mode3d: false };
  }
}

const initial: UiState = { tab: "map", level: "L0", mode3d: false, selectedPoiId: null, resetViewTick: 0 };

interface Ctx {
  state: UiState;
  dispatch: (a: Action) => void;
  data: AppData;
  dark: boolean;
  reducedMotion: boolean;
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

export function AppProvider({ data, children }: { data: AppData; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const dark = useMedia("(prefers-color-scheme: dark)");
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const value = useMemo(() => ({ state, dispatch, data, dark, reducedMotion }), [state, data, dark, reducedMotion]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp fuori da AppProvider");
  return c;
}
