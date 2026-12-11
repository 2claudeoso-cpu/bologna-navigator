import { useEffect, useState } from "react";
import { AppProvider, useApp } from "./app/state";
import { loadAppData, type AppData } from "./data/load";
import { MapView } from "./map/MapView";
import { PoiSheet } from "./ui/PoiSheet";
import { MapControls, PendingScreen, SearchBar, TabBar } from "./ui/Shell";
import { SearchScreen } from "./ui/SearchScreen";
import { RoutesScreen } from "./ui/RoutesScreen";
import { PickBanner, TravelMode } from "./ui/TravelMode";
import { EXISTENCE_LABEL, POSITION_LABEL, ExistenceBadge, PositionBadge } from "./ui/Badges";
import type { Existence, Position } from "./data/schema";

function Screens() {
  const { state, data, routeState } = useApp();
  return (
    <>
      <MapView />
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
      {state.tab === "favorites" && (
        <PendingScreen title="Preferiti" phase="Fase 5 (preferiti, binario preferito, cronologia)">
          <h2 className="mt-6 text-[17px] font-bold">Legenda degli stati dei dati</h2>
          <ul className="mt-2 space-y-2 text-[14px]">
            {(Object.keys(EXISTENCE_LABEL) as Existence[]).map((k) => (
              <li key={k} className="flex items-center gap-2">
                <ExistenceBadge v={k} /> <span className="text-ink-2">{EXISTENCE_LABEL[k].hint}</span>
              </li>
            ))}
            {(Object.keys(POSITION_LABEL) as Position[]).map((k) => (
              <li key={k} className="flex items-center gap-2">
                <PositionBadge v={k} /> <span className="text-ink-2">{POSITION_LABEL[k].hint}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12px] text-ink-2">{data.pois.attribution}</p>
        </PendingScreen>
      )}
      {!state.travel && <TabBar />}
    </>
  );
}

/** Riepilogo compatto del percorso attivo sopra la tab bar. */
function RouteChip() {
  const { routeState, dispatch, state } = useApp();
  if (routeState.status !== "ok") return null;
  return (
    <div className="absolute inset-x-2 z-20" style={{ bottom: "calc(max(env(safe-area-inset-bottom), 8px) + 66px)" }}>
      <div className="glass flex items-center gap-2 rounded-2xl p-2 pl-4">
        <button type="button" onClick={() => dispatch({ type: "tab", tab: "routes" })} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[15px] font-semibold">→ {state.to?.label}</span>
          <span className="block text-[13px] text-ink-2">
            {Math.max(1, Math.round(routeState.route.costS / 60))} min · {Math.round(routeState.route.lengthM)} m{state.avoidStairs ? " · senza scale" : ""}
          </span>
        </button>
        <button type="button" onClick={() => dispatch({ type: "travel", on: true })} className="h-11 rounded-xl bg-fs px-5 text-[16px] font-bold text-white">
          Avvia
        </button>
      </div>
    </div>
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
    <AppProvider data={data}>
      <main className="relative h-full w-full overflow-hidden">
        <Screens />
      </main>
    </AppProvider>
  );
}
