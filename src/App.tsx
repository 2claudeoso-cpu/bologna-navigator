import { useEffect, useMemo, useState } from "react";
import { AppProvider, useApp } from "./app/state";
import { UserProvider, applyOverrides, useUser } from "./app/user";
import { PositionProvider } from "./app/position";
import { loadAppData, type AppData } from "./data/load";
import { MapView } from "./map/MapView";
import { Scene3D } from "./three/Scene3D";
import { PhotoViewer } from "./photos/photos";
import { PoiSheet } from "./ui/PoiSheet";
import { MapControls, SearchBar, TabBar } from "./ui/Shell";
import { SearchScreen } from "./ui/SearchScreen";
import { RoutesScreen, useStartTravel } from "./ui/RoutesScreen";
import { PickBanner, TravelMode } from "./ui/TravelMode";
import { FavoritesScreen } from "./ui/FavoritesScreen";
import { DataScreen } from "./ui/DataScreen";
import { Toasts } from "./ui/PositionUi";

function Screens() {
  const { state, routeState } = useApp();
  const { addHistory } = useUser();
  // cronologia: luoghi aperti sulla mappa
  useEffect(() => {
    if (state.selectedPoiId) addHistory(state.selectedPoiId);
  }, [state.selectedPoiId, addHistory]);
  return (
    <>
      <MapView />
      {state.mode3d && <Scene3D />}
      <PhotoViewer />
      {state.tab === "map" && state.travel && <TravelMode />}
      {state.tab === "map" && !state.travel && (
        <>
          {state.pick ? <PickBanner /> : <SearchBar />}
          <MapControls />
          {!state.pick && <PoiSheet />}
          {!state.pick && routeState.status === "ok" && !state.selectedPoiId && <RouteChip />}
        </>
      )}
      {state.tab === "search" && <SearchScreen />}
      {state.tab === "routes" && <RoutesScreen />}
      {state.tab === "favorites" && <FavoritesScreen />}
      {state.tab === "data" && <DataScreen />}
      {!state.travel && <TabBar />}
      <Toasts />
    </>
  );
}

/** Riepilogo compatto del percorso attivo sopra la tab bar. */
function RouteChip() {
  const { routeState, dispatch, state } = useApp();
  const start = useStartTravel();
  if (routeState.status !== "ok") return null;
  return (
    <div className="absolute inset-x-2 z-20" style={{ bottom: "calc(max(env(safe-area-inset-bottom), 8px) + 66px)" }}>
      <div className="glass flex items-center gap-2 rounded-2xl p-2 pl-4">
        <button type="button" onClick={() => dispatch({ type: "tab", tab: "routes" })} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[15px] font-semibold">→ {state.to?.label}</span>
          <span className="block text-[13px] text-ink-2">
            {Math.max(1, Math.round(routeState.route.costS / 60))} min · {Math.round(routeState.route.lengthM)} m{state.avoidStairs ? " · senza scale" : ""}
            {routeState.avoided.length ? " · piano B" : ""}
          </span>
        </button>
        <button type="button" onClick={start} className="h-11 rounded-xl bg-fs px-5 text-[16px] font-bold text-white">
          Avvia
        </button>
      </div>
    </div>
  );
}

/** Applica correzioni locali e segnalazioni ai dati prima di passarli all'app. */
function WithUserData({ data }: { data: AppData }) {
  const { overrides, reports } = useUser();
  const merged = useMemo(() => applyOverrides(data, overrides), [data, overrides]);
  const blocked = useMemo(() => new Set(reports.map((r) => r.assetId)), [reports]);
  return (
    <AppProvider data={merged} blockedAssets={blocked}>
      <PositionProvider>
        <main className="relative h-full w-full overflow-hidden">
          <Screens />
        </main>
      </PositionProvider>
    </AppProvider>
  );
}

export function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadAppData().then(setData, (e: unknown) => setError(String(e)));
  }, []);
  if (error)
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div>
          <p className="text-[18px] font-bold">Dati della mappa non disponibili</p>
          <p className="mt-2 text-[14px] text-ink-2">{error}</p>
        </div>
      </div>
    );
  if (!data) return <div className="grid h-full place-items-center text-ink-2">Caricamento mappa…</div>;
  return (
    <UserProvider>
      <WithUserData data={data} />
    </UserProvider>
  );
}
