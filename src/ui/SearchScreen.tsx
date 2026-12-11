import { useState } from "react";
import { useApp } from "../app/state";
import { SearchInput, SearchList } from "./SearchList";

const QUICK = ["Bagni", "Bar", "Biglietteria", "Ascensore", "Taxi", "Sala Blu", "Farmacia", "Deposito bagagli"];

export function SearchScreen() {
  const { dispatch } = useApp();
  const [q, setQ] = useState("");
  return (
    <section className="absolute inset-0 z-20 overflow-y-auto bg-bg pt-safe" style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 8px) + 72px)" }} aria-label="Cerca">
      <div className="px-4 pt-2">
        <h1 className="mb-3 text-[28px] font-bold">Cerca</h1>
        <SearchInput value={q} onChange={setQ} autoFocus label="Cerca nella stazione" />
        {!q && (
          <div className="mt-4 flex flex-wrap gap-2">
            {QUICK.map((x) => (
              <button key={x} type="button" onClick={() => setQ(x)} className="h-11 rounded-full bg-black/5 px-4 text-[15px] font-semibold dark:bg-white/10">
                {x}
              </button>
            ))}
          </div>
        )}
        <div className="mt-3">
          <SearchList
            query={q}
            onPick={(it) => dispatch({ type: "select", id: it.id, level: it.level })}
          />
        </div>
      </div>
    </section>
  );
}
