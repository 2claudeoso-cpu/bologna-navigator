import { useEffect, useState } from "react";
import { AppProvider, useApp } from "./app/state";
import { loadAppData, type AppData } from "./data/load";
import { MapView } from "./map/MapView";
import { PoiSheet } from "./ui/PoiSheet";
import { MapControls, PendingScreen, SearchBar, TabBar } from "./ui/Shell";
import { EXISTENCE_LABEL, POSITION_LABEL, ExistenceBadge, PositionBadge } from "./ui/Badges";
import type { Existence, Position } from "./data/schema";

function Screens() {
  const { state, data } = useApp();
  return (
    <>
      <MapView />
      {state.tab === "map" && (
        <>
          <SearchBar />
          <MapControls />
          <PoiSheet />
        </>
      )}
      {state.tab === "search" && <PendingScreen title="Cerca" phase="Fase 4 (ricerca con sinonimi e regole sui binari)" />}
      {state.tab === "routes" && <PendingScreen title="Percorsi" phase="Fase 4 (navigazione passo passo)" />}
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
      <TabBar />
    </>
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
