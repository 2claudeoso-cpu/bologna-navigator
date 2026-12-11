import { useState } from "react";
import { endpointFromItem, useApp, type Endpoint } from "../app/state";
import { fmtDist, turnCount, type Instruction } from "../routing/instructions";
import { SearchList } from "./SearchList";
import { ManeuverIcon } from "./Maneuver";
import { usePosition } from "../app/position";
import { showToast, useUser } from "../app/user";

/** Avvia la navigazione e la registra tra i percorsi recenti. */
export function useStartTravel() {
  const { state, dispatch } = useApp();
  const { addRecentRoute } = useUser();
  return () => {
    if (state.from && state.to) addRecentRoute({ from: state.from, to: state.to, avoidStairs: state.avoidStairs });
    dispatch({ type: "travel", on: true });
  };
}

function EndpointField({
  which,
  ep,
  editing,
  query,
  onQuery,
  onEdit,
}: {
  which: "from" | "to";
  ep: Endpoint | null;
  editing: boolean;
  query: string;
  onQuery: (v: string) => void;
  onEdit: () => void;
}) {
  const dot = <span className={`h-3.5 w-3.5 shrink-0 rounded-full ${which === "from" ? "bg-[#1f8a4c]" : "bg-[#d23b2f]"}`} aria-hidden />;
  const title = <span className="block text-[12px] font-semibold uppercase tracking-wide text-ink-2">{which === "from" ? "Partenza" : "Arrivo"}</span>;
  if (editing) {
    // si scrive direttamente nel campo: è chiaro se si sta scegliendo la partenza o l'arrivo
    return (
      <label className="flex min-h-12 w-full items-center gap-3 bg-fs/5 px-3 pr-16">
        {dot}
        <span className="min-w-0 flex-1">
          {title}
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={which === "from" ? "Cerca la partenza" : "Cerca l'arrivo"}
            placeholder={ep?.label ?? "Binario, bagni, bar, ascensore…"}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            className="block w-full bg-transparent text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-ink-2"
          />
        </span>
      </label>
    );
  }
  return (
    <button type="button" onClick={onEdit} className="flex min-h-12 w-full items-center gap-3 px-3 pr-16 text-left">
      {dot}
      <span className="min-w-0 flex-1">
        {title}
        <span className={`block truncate text-[17px] ${ep ? "font-semibold" : "text-ink-2"}`}>{ep?.label ?? (which === "from" ? "Scegli da dove parti" : "Scegli dove vai")}</span>
      </span>
    </button>
  );
}

function Picker({ which, query, onClose, onPicked }: { which: "from" | "to"; query: string; onClose: () => void; onPicked: () => void }) {
  const { dispatch, graph } = useApp();
  const pos = usePosition();
  const q = query;
  return (
    <div className="mt-3">
      <div className="flex gap-2">
        {pos.position && (
          <button
            type="button"
            onClick={() => {
              const n = pos.nearestNode();
              if (!n || n.distanceM > 60) {
                showToast("La tua posizione è lontana dai percorsi mappati su quel piano.");
                return;
              }
              dispatch({ type: "endpoint", which, ep: { nodeId: n.nodeId, label: "La mia posizione", level: pos.position!.level } });
              onPicked();
            }}
            className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-fs text-[16px] font-semibold text-white"
          >
            La mia posizione
          </button>
        )}
        <button
          type="button"
          onClick={() => dispatch({ type: "pick", which })}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-line text-[16px] font-semibold text-fs"
        >
          Scegli sulla mappa
        </button>
        <button type="button" onClick={onClose} className="h-12 shrink-0 px-2 text-[16px] font-semibold text-fs">
          Annulla
        </button>
      </div>
      <div className="mt-2">
        <SearchList
          query={q}
          requirePosition
          onPick={(it) => {
            const ep = endpointFromItem(it, graph);
            if (ep) dispatch({ type: "endpoint", which, ep });
            onPicked();
          }}
        />
      </div>
    </div>
  );
}

export function StepList({ ins, active }: { ins: Instruction[]; active?: number }) {
  return (
    <ol className="divide-y divide-line">
      {ins.map((i) => (
        <li key={i.index} className={`flex items-start gap-3 py-3 ${active === i.index ? "bg-fs/10" : ""}`}>
          <ManeuverIcon type={i.type} className="mt-0.5 h-8 w-8 shrink-0 text-fs" />
          <div className="min-w-0 flex-1">
            <p className="text-[16px] leading-snug">{i.text}</p>
            {i.approximate && <p className="text-[13px] font-semibold text-approx">≈ tratto approssimato: segui la segnaletica</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function RoutesScreen() {
  const { state, dispatch, routeState } = useApp();
  const startTravel = useStartTravel();
  const [editing, setEditingRaw] = useState<"from" | "to" | null>(state.from && state.to ? null : !state.from ? "from" : "to");
  const [query, setQuery] = useState("");
  const setEditing = (w: "from" | "to" | null) => {
    setEditingRaw(w);
    setQuery("");
  };

  return (
    <section className="absolute inset-0 z-20 overflow-y-auto bg-bg pt-safe" style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 8px) + 72px)" }} aria-label="Percorsi">
      <div className="px-4 pt-2">
        <h1 className="mb-3 text-[28px] font-bold">Percorsi</h1>
        <div className="relative divide-y divide-line rounded-2xl bg-surface-solid shadow-sm">
          <EndpointField key={`from-${editing === "from"}`} which="from" ep={state.from} editing={editing === "from"} query={query} onQuery={setQuery} onEdit={() => setEditing("from")} />
          <EndpointField key={`to-${editing === "to"}`} which="to" ep={state.to} editing={editing === "to"} query={query} onQuery={setQuery} onEdit={() => setEditing("to")} />
          <button
            type="button"
            aria-label="Inverti partenza e arrivo"
            onClick={() => dispatch({ type: "swap" })}
            className="absolute right-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-bg text-[20px] font-bold text-fs shadow-sm"
          >
            ⇅
          </button>
        </div>

        {editing ? (
          <Picker
            key={editing}
            which={editing}
            query={query}
            onClose={() => setEditing(null)}
            // dopo la partenza, se manca l'arrivo, apre subito la sua scelta
            onPicked={() => setEditing(editing === "from" && !state.to ? "to" : editing === "to" && !state.from ? "from" : null)}
          />
        ) : (
          <>
            <label className="mt-3 flex min-h-12 items-center justify-between rounded-2xl bg-surface-solid px-4 shadow-sm">
              <span className="text-[16px] font-semibold">
                Senza scale
                <span className="block text-[13px] font-normal text-ink-2">Solo ascensori, rampe e percorsi in piano</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={state.avoidStairs}
                onChange={(e) => dispatch({ type: "avoidStairs", value: e.target.checked })}
                className="h-7 w-12 accent-[var(--fs-blue)]"
              />
            </label>

            {routeState.status === "loading" && <p className="mt-4 text-ink-2">Calcolo del percorso…</p>}
            {routeState.status === "none" && (
              <p role="alert" className="mt-4 rounded-2xl bg-warn/15 px-4 py-3 text-[15px]">
                {routeState.reason}
              </p>
            )}
            {routeState.status === "ok" && (
              <div className="mt-4">
                <div className="rounded-2xl bg-surface-solid p-4 shadow-sm">
                  <p className="text-[32px] font-bold leading-none">
                    {Math.max(1, Math.round(routeState.route.costS / 60))} <span className="text-[18px]">min</span>
                  </p>
                  <p className="mt-1 text-[15px] text-ink-2">
                    {fmtDist(routeState.route.lengthM)} · {routeState.route.levelChanges} cambi di piano · {turnCount(routeState.instructions)} svolte
                  </p>
                  {routeState.route.approximateSteps > 0 && (
                    <p className="mt-2 text-[14px] font-semibold text-approx">≈ Il percorso attraversa tratti non mappati: indicazioni approssimate.</p>
                  )}
                  <p className="mt-1 text-[12px] text-ink-2">Tempi stimati (passo 1,25 m/s, attesa ascensore 30 s): non misurati sul posto.</p>
                  {routeState.avoided.length > 0 && (
                    <p className="mt-2 text-[14px] font-semibold text-warn">Piano B: evitato {routeState.avoided.join(", ")} (segnalato fuori servizio).</p>
                  )}
                  <button type="button" onClick={startTravel} className="mt-3 h-12 w-full rounded-xl bg-fs text-[17px] font-bold text-white">
                    Avvia
                  </button>
                  <button type="button" onClick={() => dispatch({ type: "tab", tab: "map" })} className="mt-2 h-11 w-full rounded-xl text-[16px] font-semibold text-fs">
                    Mostra sulla mappa
                  </button>
                </div>
                <h2 className="mt-5 text-[17px] font-bold">Passo passo</h2>
                <StepList ins={routeState.instructions} />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
