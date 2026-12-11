import { useApp } from "../app/state";
import { LEVELS } from "../data/load";
import type { Level } from "../data/schema";
import { LEVEL_SPACING_M } from "../map/stack3d";

/** Etichette brevi per il selettore (verticale, dall'alto al basso come i piani reali). */
export const LEVEL_SHORT: Record<Level, string> = { L0: "0", S: "S", K: "−7", H: "−15", AV: "AV" };

export function LevelPicker() {
  const { state, dispatch, data } = useApp();
  return (
    <div role="radiogroup" aria-label="Piano" className="glass flex flex-col overflow-hidden rounded-2xl">
      {LEVELS.map((l) => {
        const active = l === state.level;
        return (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${data.levels[l].name}, ${data.levels[l].z} m`}
            onClick={() => dispatch({ type: "level", level: l })}
            className={`h-11 w-11 text-[15px] font-bold ${active ? "bg-fs text-white" : "text-ink"} border-b border-line last:border-b-0`}
          >
            {LEVEL_SHORT[l]}
          </button>
        );
      })}
    </div>
  );
}

export function LevelTitle() {
  const { state, data } = useApp();
  const l = data.levels[state.level];
  const approxZ = l.zSource.startsWith("approssimata");
  const hasEnvelope = l.features.some((f) => f.properties?.kind === "hall-envelope");
  return (
    <div className="flex flex-col items-center gap-1" aria-live="polite">
      <div className="glass pointer-events-none rounded-full px-3 py-1 text-[13px] font-semibold">
        {l.name} · {l.z === 0 ? "superficie" : `${approxZ ? "≈ " : ""}${l.z} m`}
      </div>
      {state.mode3d && (
        <div className="glass pointer-events-none rounded-full px-3 py-0.5 text-[12px] font-semibold text-ink-2">
          3D: piani distanziati di {LEVEL_SPACING_M} m, non in scala · tocca un piano
        </div>
      )}
      {!state.mode3d && hasEnvelope && (
        <div className="glass pointer-events-none rounded-full px-3 py-0.5 text-[12px] font-semibold text-approx">
          Area tratteggiata: ingombro stimato, non mappato
        </div>
      )}
    </div>
  );
}
