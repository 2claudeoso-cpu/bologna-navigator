import { useMemo } from "react";
import { useApp } from "../app/state";
import { usePosition } from "../app/position";
import { LEVELS } from "../data/load";
import type { Level } from "../data/schema";
import { FLOOR, fmtFloor } from "../data/floors";
import { IconClose } from "./icons";
import { INITIAL_BEARING } from "../map/MapView";

/**
 * Sezione longitudinale della stazione (da Ovest a Est), con i piani alle quote vere.
 * Orizzontale: posizione lungo l'asse dei binari (proiezione delle coordinate OSM).
 * Verticale: quota di ogni piano (graph.json → levels, con la sua fonte; S è approssimata).
 * Linee verticali: gli archi del grafo che cambiano piano (scale, scale mobili, ascensori), ognuno
 * nella sua posizione reale. Niente è disegnato "a occhio": se un dato manca, non compare.
 */

const AXIS_DEG = INITIAL_BEARING + 90; // asse dei binari: 101,4° dal nord
const ORIGIN: [number, number] = [11.3428, 44.5063];
const R = 6371008.8;
function along(c: readonly [number, number]) {
  const dx = (c[0] - ORIGIN[0]) * (Math.PI / 180) * R * Math.cos((ORIGIN[1] * Math.PI) / 180);
  const dy = (c[1] - ORIGIN[1]) * (Math.PI / 180) * R;
  const b = (AXIS_DEG * Math.PI) / 180;
  return dx * Math.sin(b) + dy * Math.cos(b);
}

function eachCoord(g: GeoJSON.Geometry, f: (c: [number, number]) => void) {
  const walk = (a: unknown): void => {
    if (Array.isArray(a) && typeof a[0] === "number") f(a as [number, number]);
    else if (Array.isArray(a)) a.forEach(walk);
  };
  if ("coordinates" in g) walk(g.coordinates);
}

const W = 360;
const LEFT = 92;
const RIGHT = 12;
const TOP = 26;
const H_PLOT = 200;
const MAX_DEPTH = 24;
const COLORS = { stairs: "#3d4450", ramp: "#3d4450", escalator: "#2a7de1", elevator: "#0b4ea2" } as const;

export function SectionView({ onClose }: { onClose: () => void }) {
  const { data, graph, state, dispatch, routeState, levelInfo } = useApp();
  const pos = usePosition();

  const model = useMemo(() => {
    // estensione di ogni piano lungo l'asse (senza edifici e binari di città)
    const ext = {} as Record<Level, [number, number] | null>;
    for (const l of LEVELS) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const f of data.levels[l].features) {
        const k = f.properties?.kind;
        if (k === "building" || k === "rail" || k === "path") continue;
        eachCoord(f.geometry, (c) => {
          const x = along(c);
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        });
      }
      ext[l] = lo < hi ? [lo, hi] : null;
    }
    const all = LEVELS.flatMap((l) => ext[l] ?? []);
    const minX = Math.min(...all);
    const maxX = Math.max(...all);
    const links: Array<{ x1: number; x2: number; a: Level; b: Level; type: keyof typeof COLORS }> = [];
    if (graph) {
      const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
      for (const e of graph.edges) {
        if (e.type === "walk") continue;
        const a = nodes.get(e.from);
        const b = nodes.get(e.to);
        if (!a || !b || a.level === b.level) continue;
        links.push({ x1: along(a.coord), x2: along(b.coord), a: a.level, b: b.level, type: e.type });
      }
    }
    return { ext, minX, maxX, links };
  }, [data, graph]);

  const sx = (x: number) => LEFT + ((x - model.minX) / (model.maxX - model.minX)) * (W - LEFT - RIGHT);
  const sy = (l: Level) => TOP + (-levelInfo[l].z / MAX_DEPTH) * H_PLOT;
  // etichette: alla quota del piano, ma distanziate di almeno 24 px (S e K sono a soli 2 m)
  const labelY = {} as Record<Level, number>;
  let lastY = -Infinity;
  for (const l of LEVELS) {
    labelY[l] = Math.max(sy(l), lastY + 24);
    lastY = labelY[l];
  }
  // barra di scala: 100 m
  const m100 = ((W - LEFT - RIGHT) * 100) / (model.maxX - model.minX);

  const routePts =
    routeState.status === "ok" ? routeState.route.nodes.map((n) => `${sx(along(n.coord)).toFixed(1)},${sy(n.level).toFixed(1)}`).join(" ") : null;
  const me = pos.position;
  const go = (l: Level) => {
    dispatch({ type: "level", level: l });
    onClose();
  };

  return (
    <section aria-label="Sezione della stazione" className="glass anim-sheet absolute inset-x-2 z-20 rounded-3xl p-3" style={{ bottom: "calc(max(env(safe-area-inset-bottom), 8px) + 66px)" }}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-bold leading-tight">Sezione della stazione</h2>
          <p className="text-[12px] text-ink-2">Profondità vere, da Ovest a Est. Tocca un piano per aprirlo.</p>
        </div>
        <button type="button" aria-label="Chiudi la sezione" onClick={onClose} className="-m-1 grid h-11 w-11 place-items-center rounded-full text-ink-2">
          <IconClose />
        </button>
      </div>
      <svg viewBox={`0 0 ${W} ${TOP + H_PLOT + 34}`} className="mx-auto mt-1 w-full max-w-[460px]" role="img" aria-label="Spaccato dei 5 piani con scale, scale mobili e ascensori">
        {/* terreno */}
        <line x1={LEFT - 4} x2={W - RIGHT} y1={TOP} y2={TOP} stroke="#8a919b" strokeDasharray="2 3" />
        <text x={W - RIGHT} y={TOP - 6} textAnchor="end" fontSize="10" fill="#5b6370">
          superficie · città
        </text>
        {/* collegamenti verticali, nella loro posizione reale */}
        {model.links.map((k, i) => (
          <line key={i} x1={sx(k.x1)} x2={sx(k.x2)} y1={sy(k.a)} y2={sy(k.b)} stroke={COLORS[k.type]} strokeWidth={k.type === "elevator" ? 2.2 : 1.3} strokeOpacity={0.75} />
        ))}
        {/* piani */}
        {LEVELS.map((l) => {
          const e = model.ext[l];
          const y = sy(l);
          const active = l === state.level;
          const approx = levelInfo[l].approxZ;
          return (
            <g key={l} role="button" tabIndex={0} aria-label={`Apri ${data.levels[l].name}, piano ${fmtFloor(FLOOR[l])}`} onClick={() => go(l)} onKeyDown={(ev) => ev.key === "Enter" && go(l)} style={{ cursor: "pointer" }}>
              <rect x={0} y={Math.min(y, labelY[l]) - 12} width={W} height={Math.abs(labelY[l] - y) + 24} fill="transparent" />
              {e && (
                <rect
                  x={sx(e[0])}
                  y={y - 3}
                  width={Math.max(4, sx(e[1]) - sx(e[0]))}
                  height={6}
                  rx={1.5}
                  fill={active ? "#0b4ea2" : "#b8c2d0"}
                  stroke={approx ? "#d97a00" : "none"}
                  strokeDasharray={approx ? "3 2" : undefined}
                />
              )}
              {Math.abs(labelY[l] - y) > 1 && <line x1={LEFT - 6} x2={e ? sx(e[0]) : LEFT} y1={labelY[l]} y2={y} stroke="#9aa3af" strokeWidth={0.8} />}
              <rect x={2} y={labelY[l] - 9} width={20} height={18} rx={3} fill={active ? "#0b4ea2" : "#ffffff"} stroke="#0b4ea2" />
              <text x={12} y={labelY[l] + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={active ? "#fff" : "#0b4ea2"}>
                {fmtFloor(FLOOR[l])}
              </text>
              <text x={26} y={labelY[l] - 1} fontSize="10" fontWeight="700" fill="#1b2230">
                {data.levels[l].name}
              </text>
              <text x={26} y={labelY[l] + 10} fontSize="9" fill={approx ? "#b06200" : "#5b6370"}>
                {approx ? `≈ ${String(levelInfo[l].z).replace("-", "−")} m (da verificare)` : `${String(levelInfo[l].z).replace("-", "−")} m`}
              </text>
            </g>
          );
        })}
        {/* percorso pianificato */}
        {routePts && <polyline points={routePts} fill="none" stroke="#d97a00" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />}
        {/* io */}
        {me && <circle cx={sx(along(me.coord))} cy={sy(me.level)} r={5} fill="#2a7de1" stroke="#fff" strokeWidth={2} />}
        {/* asse e scala */}
        <text x={LEFT} y={TOP + H_PLOT + 14} fontSize="10" fill="#5b6370">
          ← Ovest
        </text>
        <text x={W - RIGHT} y={TOP + H_PLOT + 14} textAnchor="end" fontSize="10" fill="#5b6370">
          Est →
        </text>
        <line x1={LEFT} x2={LEFT + m100} y1={TOP + H_PLOT + 26} y2={TOP + H_PLOT + 26} stroke="#1b2230" strokeWidth={2} />
        <text x={LEFT + m100 + 4} y={TOP + H_PLOT + 29} fontSize="10" fill="#1b2230">
          100 m
        </text>
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-ink-2">
        <Legend color={COLORS.stairs} label="scale" />
        <Legend color={COLORS.escalator} label="scale mobili" />
        <Legend color={COLORS.elevator} label="ascensori" thick />
        {routePts && <Legend color="#d97a00" label="il tuo percorso" thick />}
        {me && (
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#2a7de1]" /> tu
          </span>
        )}
      </div>
      {levelInfo.S.approxZ && <p className="mt-1 text-[11px] text-approx">Quota dei sottopassaggi (−1) non dichiarata da nessuna fonte: posizione verticale indicativa.</p>}
    </section>
  );
}

function Legend({ color, label, thick }: { color: string; label: string; thick?: boolean }) {
  return (
    <span className="flex items-center gap-1">
      <span className="inline-block w-4 rounded" style={{ background: color, height: thick ? 3 : 2 }} /> {label}
    </span>
  );
}
