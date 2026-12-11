import { endpointFromItem, useApp } from "../app/state";
import { catInfo } from "./categories";
import { ExistenceBadge, PositionBadge } from "./Badges";
import { IconClose } from "./icons";
import type { Existence, Position, Level } from "../data/schema";

interface SheetItem {
  id: string;
  name: string;
  category: string;
  level: Level;
  existence: Existence;
  position: Position;
  missing: boolean;
  sources: string[];
  notes: string[];
  facts: Array<[string, string]>;
}

const INFO_LABELS: Record<string, string> = {
  hours: "Orari",
  booking: "Prenotazione",
  opening_hours: "Orari (OSM)",
  wheelchair: "Accessibile in sedia a rotelle (OSM)",
  operator: "Gestore",
  ref: "Riferimento OSM",
  entrance: "Tipo di ingresso",
};
const NOTE_KEYS = ["note", "accessDerivation", "hallNote", "linkNote", "levelNote", "derivation"];

function useSelected(): SheetItem | null {
  const { state, data } = useApp();
  const id = state.selectedPoiId;
  if (!id) return null;
  if (id.startsWith("asset:")) {
    const a = data.assets.assets.find((x) => `asset:${x.id}` === id);
    if (!a) return null;
    const statusLabel = { unknown: "sconosciuto (nessuna fonte live)", in_service: "in servizio", out_of_service: "fuori servizio" }[a.status];
    return {
      id,
      name: a.name,
      category: a.type,
      level: state.level,
      existence: a.existence,
      position: a.position,
      missing: false,
      sources: a.sources,
      notes: [a.derivation, ...(a.note ? [a.note] : [])],
      facts: [
        ["Piani collegati", a.levels.map((l) => data.levels[l].name).join(" ↔ ")],
        ["Stato", statusLabel],
      ],
    };
  }
  const p = data.pois.pois.find((x) => x.id === id);
  if (!p) return null;
  const facts: Array<[string, string]> = [];
  const notes: string[] = [];
  for (const [k, v] of Object.entries(p.info)) {
    if (NOTE_KEYS.includes(k)) notes.push(String(v));
    else if (k === "rfiAccess" && Array.isArray(v)) facts.push(["Accesso secondo RFI", v.length ? v.join(", ") : "non indicato"]);
    else if (k === "sharedWith" && Array.isArray(v)) facts.push(["Stessa banchina di", v.map((x) => `Binario ${x}`).join(", ")]);
    else if (INFO_LABELS[k]) facts.push([INFO_LABELS[k], String(v)]);
  }
  return {
    id,
    name: p.name,
    category: p.category,
    level: p.level,
    existence: p.existence,
    position: p.position,
    missing: p.geometry === null,
    sources: p.sources,
    notes,
    facts,
  };
}

export function PoiSheet() {
  const { dispatch, data, searchIndex, state } = useApp();
  const item = useSelected();
  if (!item) return null;
  const go = (which: "from" | "to") => {
    const it = searchIndex.find((x) => x.id === item.id);
    let ep = it ? endpointFromItem(it) : null;
    // impianto aperto su un piano specifico: parto/arrivo a quel piano
    if (ep && it?.kind === "asset" && it.asset!.levels.includes(state.level)) {
      ep = { ...ep, nodeId: ep.nodeId.replace(/@\w+$/, `@${state.level}`), level: state.level, label: `${ep.label} (${data.levels[state.level].name})` };
    }
    if (!ep) return;
    dispatch({ type: "endpoint", which, ep });
    dispatch({ type: "select", id: null });
    dispatch({ type: "tab", tab: "routes" });
  };
  const c = catInfo(item.category);
  const srcById = new Map(data.pois.sources.map((s) => [s.id, s]));
  return (
    <section
      aria-label={`Dettagli: ${item.name}`}
      className="glass anim-sheet absolute inset-x-2 z-20 max-h-[55%] overflow-y-auto rounded-3xl p-4"
      style={{ bottom: "calc(max(env(safe-area-inset-bottom), 8px) + 66px)" }}
      data-testid="poi-sheet"
    >
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[15px] font-bold text-white" style={{ background: c.color }} aria-hidden>
          {item.category === "platform" ? item.name.replace(/^Binario /, "").split(" ")[0] : c.glyph}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] font-bold leading-tight">{item.name}</h2>
          <p className="text-[14px] text-ink-2">
            {c.label} · {data.levels[item.level].name}
          </p>
        </div>
        <button type="button" aria-label="Chiudi" onClick={() => dispatch({ type: "select", id: null })} className="-m-1 grid h-11 w-11 place-items-center rounded-full text-ink-2">
          <IconClose />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <ExistenceBadge v={item.existence} />
        <PositionBadge v={item.position} missing={item.missing} />
      </div>

      {item.facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[14px]">
          {item.facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-2">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {item.notes.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-black/5 p-3 text-[13px] text-ink-2 dark:bg-white/5">
          {item.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-[12px] text-ink-2">
        Fonti:{" "}
        {item.sources.map((s, i) => {
          const src = srcById.get(s);
          return (
            <span key={s}>
              {i > 0 && " · "}
              {src ? (
                <a className="underline" href={src.url} target="_blank" rel="noopener">
                  {src.label}
                </a>
              ) : (
                s
              )}
            </span>
          );
        })}
      </p>

      {item.missing ? (
        <p className="mt-3 text-[14px] text-ink-2">Senza una posizione mappata non è possibile calcolare un percorso fin qui.</p>
      ) : (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => go("to")} className="h-12 flex-[2] rounded-xl bg-fs text-[16px] font-bold text-white">
            Portami qui
          </button>
          <button type="button" onClick={() => go("from")} className="h-12 flex-1 rounded-xl bg-black/5 text-[15px] font-semibold dark:bg-white/10">
            Parti da qui
          </button>
        </div>
      )}
    </section>
  );
}
