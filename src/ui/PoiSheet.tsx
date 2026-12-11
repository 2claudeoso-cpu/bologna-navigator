import { endpointFromItem, useApp } from "../app/state";
import { showToast, useUser } from "../app/user";
import { usePosition } from "../app/position";
import { IconStar } from "./icons";
import { catInfo } from "./categories";
import { ExistenceBadge, PositionBadge } from "./Badges";
import { IconClose } from "./icons";
import type { Existence, Position, Level } from "../data/schema";
import { useMemo } from "react";
import { PhotoStrip, nearbyPhotos, usePhotos } from "../photos/photos";
import { fmtDist } from "../routing/instructions";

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
const NOTE_KEYS = ["note", "accessDerivation", "hallNote", "linkNote", "levelNote", "derivation", "localOverride"];

function useSelected(): SheetItem | null {
  const { state, data } = useApp();
  const { reports } = useUser();
  const id = state.selectedPoiId;
  if (!id) return null;
  if (id.startsWith("asset:")) {
    const a = data.assets.assets.find((x) => `asset:${x.id}` === id);
    if (!a) return null;
    const rep = reports.find((r) => r.assetId === a.id);
    const statusLabel = rep
      ? `fuori servizio (segnalato da te il ${rep.createdAt.slice(0, 10)})`
      : { unknown: "sconosciuto (nessuna fonte live)", in_service: "in servizio", out_of_service: "fuori servizio" }[a.status];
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
  const { dispatch, data, searchIndex, state, graph } = useApp();
  const user = useUser();
  const pos = usePosition();
  const item = useSelected();
  if (!item) return null;
  const isAsset = item.id.startsWith("asset:");
  const assetId = isAsset ? item.id.slice(6) : null;
  const reported = assetId ? user.reports.some((r) => r.assetId === assetId) : false;
  const fav = user.favorites.includes(item.id);
  const poi = data.pois.pois.find((x) => x.id === item.id);
  const coordOf = (): [number, number] | null => (poi?.geometry ? poi.geometry.coordinates : isAsset ? data.assets.assets.find((a) => a.id === assetId)!.coord : null);
  const go = (which: "from" | "to") => {
    const it = searchIndex.find((x) => x.id === item.id);
    let ep = it ? endpointFromItem(it, graph) : null;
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
        <button
          type="button"
          aria-label={fav ? "Togli dai preferiti" : "Aggiungi ai preferiti"}
          aria-pressed={fav}
          onClick={() => user.toggleFavorite(item.id)}
          className={`-m-1 grid h-11 w-11 place-items-center rounded-full ${fav ? "text-warn" : "text-ink-2"}`}
        >
          <IconStar fill={fav ? "currentColor" : "none"} />
        </button>
        <button type="button" aria-label="Chiudi" onClick={() => dispatch({ type: "select", id: null })} className="-m-1 grid h-11 w-11 place-items-center rounded-full text-ink-2">
          <IconClose />
        </button>
      </div>

      {!item.missing && <DistanceFromMe itemId={item.id} />}
      <PoiPhotos id={item.id} level={item.level} at={coordOf()} />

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
        <ul className="mt-3 space-y-1 rounded-xl bg-black/5 p-3 text-[13px] text-ink-2">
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
              {src?.url ? (
                <a className="underline" href={src.url} target="_blank" rel="noopener">
                  {src.label}
                </a>
              ) : (
                (src?.label ?? s)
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
          <button type="button" onClick={() => go("from")} className="h-12 flex-1 rounded-xl bg-black/5 text-[15px] font-semibold">
            Parti da qui
          </button>
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-2 text-[14px] font-semibold">
        {!item.missing && (
          <button
            type="button"
            className="h-11 rounded-xl bg-black/5 px-3"
            onClick={() => {
              const c = coordOf();
              if (!c) return;
              pos.setManual(c, isAsset ? state.level : item.level, item.name);
              showToast(`Posizione impostata: ${item.name}`);
            }}
          >
            Sono qui
          </button>
        )}
        {item.category === "platform" && (
          <button
            type="button"
            className={`h-11 rounded-xl px-3 ${user.favoritePlatform === item.id ? "bg-fs text-white" : "bg-black/5"}`}
            onClick={() => user.setFavoritePlatform(user.favoritePlatform === item.id ? null : item.id)}
          >
            {user.favoritePlatform === item.id ? "Il mio binario ✓" : "Il mio binario"}
          </button>
        )}
        {!isAsset && (
          <button type="button" className="h-11 rounded-xl bg-black/5 px-3" onClick={() => dispatch({ type: "pick", which: "fix", poiId: item.id })}>
            {item.missing ? "Segna dove si trova" : "Correggi posizione"}
          </button>
        )}
        {isAsset && (
          <button
            type="button"
            className={`h-11 rounded-xl px-3 ${reported ? "bg-ok text-white" : "bg-warn text-white"}`}
            onClick={() => {
              if (reported) void user.clearReport(assetId!).then(() => showToast("Segnalazione rimossa."));
              else void user.reportAsset(assetId!).then(() => showToast("Segnalato fuori servizio: i percorsi lo eviteranno (piano B)."));
            }}
          >
            {reported ? "Funziona di nuovo" : "Segnala fuori servizio"}
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Quanto dista il punto scelto dalla mia posizione: percorso vero sul grafo (non in linea d'aria),
 * con metri, minuti e cambi di piano. Senza posizione invita a impostarla.
 */
/** Foto Commons del luogo: citate nel testo (es. "binari 16–19") o scattate entro 30 m sullo stesso piano. */
function PoiPhotos({ id, level, at }: { id: string; level: Level; at: [number, number] | null }) {
  const photos = usePhotos();
  if (!photos) return null;
  const named = photos.items.filter((p) => p.pois.includes(id));
  const near = at ? nearbyPhotos(photos.items, at, level, 30).filter((p) => !named.includes(p)) : [];
  return <PhotoStrip photos={[...named, ...near]} label="Foto (Wikimedia Commons)" />;
}

function DistanceFromMe({ itemId }: { itemId: string }) {
  const { router, graph, searchIndex, state, data, dispatch } = useApp();
  const pos = usePosition();
  const p = pos.position;
  const res = useMemo(() => {
    if (!p || !router || !graph) return null;
    const near = pos.nearestNode();
    const it = searchIndex.find((x) => x.id === itemId);
    let ep = it ? endpointFromItem(it, graph) : null;
    if (ep && it?.kind === "asset" && it.asset!.levels.includes(state.level)) ep = { ...ep, nodeId: ep.nodeId.replace(/@\w+$/, `@${state.level}`) };
    if (!near || !ep) return null;
    const r = router.route(near.nodeId, ep.nodeId, { avoidStairs: state.avoidStairs });
    return r ? { m: r.lengthM + near.distanceM, min: Math.max(1, Math.round((r.costS + near.distanceM / 1.25) / 60)), changes: r.levelChanges } : "none";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, router, graph, itemId, state.level, state.avoidStairs, searchIndex]);
  if (!p)
    return (
      <button type="button" onClick={() => dispatch({ type: "pick", which: "me" })} className="mt-2 text-left text-[14px] font-semibold text-fs underline">
        Imposta la tua posizione per sapere quanto dista
      </button>
    );
  if (!res) return null;
  if (res === "none") return <p className="mt-2 text-[14px] text-ink-2">Da te: nessun percorso mappato fin qui.</p>;
  return (
    <p className="mt-2 rounded-xl bg-fs/10 px-3 py-2 text-[15px]" data-testid="distance-from-me">
      <span className="font-bold">Da te: {fmtDist(res.m)}</span> · circa {res.min} min a piedi
      {res.changes > 0 ? ` · ${res.changes} ${res.changes === 1 ? "cambio" : "cambi"} di piano` : ` · stesso piano (${data.levels[p.level].name})`}
    </p>
  );
}
