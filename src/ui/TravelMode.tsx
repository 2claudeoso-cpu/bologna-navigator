import { useMemo } from "react";
import { nearestGraphNode, useApp } from "../app/state";
import { showToast, useUser } from "../app/user";
import { fmtDist } from "../routing/instructions";
import { ManeuverIcon } from "./Maneuver";
import { PositionBadge } from "./PositionUi";

/** Modalità viaggio: un'istruzione alla volta, testo grande, comandi in basso per l'uso a una mano. */
export function TravelMode() {
  const { state, dispatch, routeState, data, graph } = useApp();
  const user = useUser();
  const assets = useMemo(() => new Map(data.assets.assets.map((a) => [a.id, a])), [data]);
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
          {i.assetId && (
            <button
              type="button"
              onClick={() => {
                // piano B dal punto in cui si trova l'utente: segnala l'impianto e riparte dall'inizio di questo passo
                const start = graph ? nearestGraphNode(graph, i.coords[0]!, i.level, 30) : null;
                void user.reportAsset(i.assetId!).then(() => {
                  if (start && state.to) {
                    dispatch({ type: "endpoint", which: "from", ep: { nodeId: start.id, label: `Vicino a ${assets.get(i.assetId!)?.name ?? "impianto guasto"}`, level: i.level } });
                    dispatch({ type: "travel", on: true });
                  }
                  showToast("Impianto segnalato fuori servizio: percorso ricalcolato.");
                });
              }}
              className="mt-2 h-11 w-full rounded-xl bg-white/20 text-[16px] font-semibold"
            >
              Impianto guasto? Calcola alternativa
            </button>
          )}
        </div>
        {routeState.avoided.length > 0 && (
          <p className="glass mx-3 mt-2 rounded-2xl px-3 py-2 text-[14px] font-semibold text-warn">Piano B: evitato {routeState.avoided.join(", ")}</p>
        )}
        <div className="mx-3 mt-2">
          <PositionBadge />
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
          {state.pick === "me"
            ? "Tocca dove ti trovi"
            : state.pick === "fix"
              ? `Tocca la posizione corretta di «${data.pois.pois.find((p) => p.id === state.fixPoiId)?.name ?? ""}»`
              : `Tocca il punto di ${state.pick === "from" ? "partenza" : "arrivo"}`}{" "}
          sul piano «{data.levels[state.level].name}»
          <span className="block text-[13px] font-normal text-ink-2">Cambia piano con il selettore a destra</span>
        </p>
        <button type="button" onClick={() => dispatch({ type: "pick", which: null })} className="h-11 px-3 text-[16px] font-semibold text-fs">
          Annulla
        </button>
      </div>
    </div>
  );
}
