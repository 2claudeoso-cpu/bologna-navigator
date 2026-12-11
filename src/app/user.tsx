import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AssetReport, Override } from "../data/overrides";
import type { AppData } from "../data/load";
import type { Endpoint } from "./state";
import { deleteOverride, deleteReport, kvGet, kvSet, listOverrides, listReports, putOverride, putReport } from "../store/db";

/** Dati personali salvati sul telefono (IndexedDB): preferiti, cronologia, percorsi recenti, correzioni, segnalazioni. */
export interface RecentRoute {
  from: Endpoint;
  to: Endpoint;
  avoidStairs: boolean;
  at: number;
}

interface UserCtx {
  ready: boolean;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  favoritePlatform: string | null;
  setFavoritePlatform: (id: string | null) => void;
  history: string[];
  addHistory: (id: string) => void;
  clearHistory: () => void;
  recentRoutes: RecentRoute[];
  addRecentRoute: (r: Omit<RecentRoute, "at">) => void;
  overrides: Override[];
  saveOverride: (o: Override) => Promise<void>;
  removeOverride: (id: string) => Promise<void>;
  replaceAll: (o: Override[], r: AssetReport[]) => Promise<void>;
  reports: AssetReport[];
  reportAsset: (assetId: string, note?: string) => Promise<void>;
  clearReport: (assetId: string) => Promise<void>;
}

const Ctx = createContext<UserCtx | null>(null);
const MAX_HISTORY = 20;
const MAX_ROUTES = 10;

export function UserProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritePlatform, setFavPlat] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [recentRoutes, setRecent] = useState<RecentRoute[]>([]);
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [reports, setReports] = useState<AssetReport[]>([]);

  useEffect(() => {
    Promise.all([
      kvGet<string[]>("favorites", []),
      kvGet<string | null>("favoritePlatform", null),
      kvGet<string[]>("history", []),
      kvGet<RecentRoute[]>("recentRoutes", []),
      listOverrides(),
      listReports(),
    ]).then(([f, fp, h, r, o, rep]) => {
      setFavorites(f);
      setFavPlat(fp);
      setHistory(h);
      setRecent(r);
      setOverrides(o);
      setReports(rep);
      setReady(true);
    });
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((cur) => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
      void kvSet("favorites", next);
      return next;
    });
  }, []);
  const setFavoritePlatform = useCallback((id: string | null) => {
    setFavPlat(id);
    void kvSet("favoritePlatform", id);
  }, []);
  const addHistory = useCallback((id: string) => {
    setHistory((cur) => {
      const next = [id, ...cur.filter((x) => x !== id)].slice(0, MAX_HISTORY);
      void kvSet("history", next);
      return next;
    });
  }, []);
  const clearHistory = useCallback(() => {
    setHistory([]);
    void kvSet("history", []);
  }, []);
  const addRecentRoute = useCallback((r: Omit<RecentRoute, "at">) => {
    setRecent((cur) => {
      const key = (x: Omit<RecentRoute, "at">) => `${x.from.nodeId}>${x.to.nodeId}>${x.avoidStairs}`;
      const next = [{ ...r, at: Date.now() }, ...cur.filter((x) => key(x) !== key(r))].slice(0, MAX_ROUTES);
      void kvSet("recentRoutes", next);
      return next;
    });
  }, []);
  const saveOverride = useCallback(async (o: Override) => {
    await putOverride(o);
    setOverrides(await listOverrides());
  }, []);
  const removeOverride = useCallback(async (id: string) => {
    await deleteOverride(id);
    setOverrides(await listOverrides());
  }, []);
  const replaceAll = useCallback(async (o: Override[], r: AssetReport[]) => {
    for (const x of o) await putOverride(x);
    for (const x of r) await putReport(x);
    setOverrides(await listOverrides());
    setReports(await listReports());
  }, []);
  const reportAsset = useCallback(async (assetId: string, note = "") => {
    await putReport({ assetId, status: "out_of_service", note, createdAt: new Date().toISOString() });
    setReports(await listReports());
  }, []);
  const clearReport = useCallback(async (assetId: string) => {
    await deleteReport(assetId);
    setReports(await listReports());
  }, []);

  const value = useMemo(
    () => ({ ready, favorites, toggleFavorite, favoritePlatform, setFavoritePlatform, history, addHistory, clearHistory, recentRoutes, addRecentRoute, overrides, saveOverride, removeOverride, replaceAll, reports, reportAsset, clearReport }),
    [ready, favorites, toggleFavorite, favoritePlatform, setFavoritePlatform, history, addHistory, clearHistory, recentRoutes, addRecentRoute, overrides, saveOverride, removeOverride, replaceAll, reports, reportAsset, clearReport],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUser(): UserCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useUser fuori da UserProvider");
  return c;
}

/** Applica le correzioni locali ai POI: nuova geometria, position "surveyed" e nota esplicita. */
export function applyOverrides(data: AppData, overrides: Override[]): AppData {
  if (!overrides.length) return data;
  const byPoi = new Map(overrides.map((o) => [o.poiId, o]));
  return {
    ...data,
    pois: {
      ...data.pois,
      pois: data.pois.pois.map((p) => {
        const o = byPoi.get(p.id);
        if (!o) return p;
        return {
          ...p,
          level: o.level,
          geometry: { type: "Point", coordinates: o.coord },
          position: "surveyed",
          info: { ...p.info, localOverride: `Posizione corretta da te il ${o.createdAt.slice(0, 10)} (salvata solo su questo telefono${o.note ? `: ${o.note}` : ""}).` },
        };
      }),
    },
  };
}

/** Piccolo sistema di notifiche (toast) senza dipendenze. */
type ToastFn = (msg: string) => void;
const listeners = new Set<ToastFn>();
export function showToast(msg: string) {
  for (const l of listeners) l(msg);
}
export function useToastListener(fn: ToastFn) {
  useEffect(() => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  }, [fn]);
}
