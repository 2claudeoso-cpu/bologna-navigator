import { useApp } from "../app/state";
import { fmtDist } from "../routing/instructions";
import { ManeuverIcon } from "./Maneuver";

/** Modalità viaggio: un'istruzione alla volta, testo grande, comandi in basso per l'uso a una mano. */
export function TravelMode() {
  const { state, dispatch, routeState, data } = useApp();
  if (routeState.status !== "ok") return null;
  const ins = routeState.instructions;
  const i = ins[state.stepIndex] ?? ins[0]!;
  const next = ins[i.index + 1];
  const remaining = ins.slice(i.index).reduce((t, x) => t + x.distanceM, 0);
  const last = i.index === ins.length - 1;
  return (
    <>
      <section aria-live="assertive" aria-label="Istruzione corrente" className="pt-safe absolute inset-x-0 top-0 z-20 px-3">
        <div className="rounded-3xl bg-fs p-4 text-white shadow-xl">
          <div className="flex items-start gap-3">
            <ManeuverIcon type={i.type} className="h-14 w-14 shrink-0 text-white" />
            <div className="min-w-0 flex-1">
              <p className="text-[26px] font-bold leading-tight">{i.text}</p>
              <p className="mt-1 text-[15px] opacity-90">
                {data.levels[i.level].name}
                {i.toLevel ? ` → ${data.levels[i.toLevel].name}` : ""}
              </p>
            </div>
          </div>
          {i.approximate && <p className="mt-2 rounded-xl bg-white/20 px-3 py-1.5 text-[15px] font-semibold">≈ Tratto non mappato: segui anche la segnaletica di stazione</p>}
        </div>
        {next && (
          <div className="glass mx-3 mt-2 flex items-center gap-2 rounded-2xl px-3 py-2 text-[15px]">
            <span className="font-semibold text-ink-2">Poi</span>
            <ManeuverIcon type={next.type} className="h-6 w-6 text-fs" />
            <span className="truncate">{next.short}</span>
          </div>
        )}
      </section>

      <section aria-label="Comandi di viaggio" className="absolute inset-x-0 z-30 px-3" style={{ bottom: "calc(max(env(safe-area-inset-bottom), 8px) + 8px)" }}>
        <div className="glass rounded-3xl p-3">
          <p className="mb-2 text-center text-[15px] text-ink-2">
            Passo {i.index + 1} di {ins.length} · mancano {fmtDist(remaining)}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={i.index === 0}
              onClick={() => dispatch({ type: "step", index: i.index - 1 })}
              className="h-14 flex-1 rounded-2xl bg-black/5 text-[18px] font-bold disabled:opacity-40 dark:bg-white/10"
            >
              Indietro
            </button>
            {last ? (
              <button type="button" onClick={() => dispatch({ type: "travel", on: false })} className="h-14 flex-[2] rounded-2xl bg-ok text-[18px] font-bold text-white">
                Fine
              </button>
            ) : (
              <button type="button" onClick={() => dispatch({ type: "step", index: i.index + 1 })} className="h-14 flex-[2] rounded-2xl bg-fs text-[18px] font-bold text-white">
                Fatto, avanti
              </button>
            )}
          </div>
          <button type="button" onClick={() => dispatch({ type: "travel", on: false })} className="mt-2 h-11 w-full text-[16px] font-semibold text-ink-2">
            Esci dalla navigazione
          </button>
        </div>
      </section>
    </>
  );
}

/** Banner mentre si sceglie un punto toccando la mappa. */
export function PickBanner() {
  const { state, dispatch, data } = useApp();
  if (!state.pick) return null;
  return (
    <div className="pt-safe absolute inset-x-0 top-0 z-20 px-3">
      <div className="glass flex items-center gap-3 rounded-2xl p-3">
        <p className="flex-1 text-[16px] font-semibold">
          Tocca il punto di {state.pick === "from" ? "partenza" : "arrivo"} sul piano «{data.levels[state.level].name}»
          <span className="block text-[13px] font-normal text-ink-2">Cambia piano con il selettore a destra</span>
        </p>
        <button type="button" onClick={() => dispatch({ type: "pick", which: null })} className="h-11 px-3 text-[16px] font-semibold text-fs">
          Annulla
        </button>
      </div>
    </div>
  );
}
