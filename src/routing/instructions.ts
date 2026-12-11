import type { Asset, Level } from "../data/schema";
import type { Route, RouteStep } from "./router";
import { horizontalDistanceM } from "./router";

/** Trasforma un percorso in istruzioni passo passo (in italiano). */

export type ManeuverType =
  | "start"
  | "straight"
  | "slight-left"
  | "left"
  | "sharp-left"
  | "slight-right"
  | "right"
  | "sharp-right"
  | "elevator"
  | "escalator"
  | "stairs"
  | "ramp"
  | "arrive";

export interface Instruction {
  index: number;
  type: ManeuverType;
  text: string;
  /** testo breve per la modalità viaggio */
  short: string;
  distanceM: number;
  level: Level;
  toLevel?: Level;
  coords: Array<[number, number]>;
  approximate: boolean;
  assetId?: string;
}

export interface LevelInfo {
  name: string;
  z: number;
  approxZ?: boolean;
  /** numero del piano (vedi data/floors.ts): se c'è, si mostra al posto della quota */
  floor?: number;
}

const TURN_MIN_DEG = 30;
const MIN_LEG_M = 6; // i tratti più corti vengono assorbiti per evitare "svolte" spurie

function bearing(a: [number, number], b: [number, number]): number {
  const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const dx = (b[0] - a[0]) * Math.cos(lat);
  const dy = b[1] - a[1];
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

function turnType(delta: number): ManeuverType {
  const a = Math.abs(delta);
  if (a < TURN_MIN_DEG) return "straight";
  const side = delta > 0 ? "right" : "left";
  if (a < 60) return `slight-${side}` as ManeuverType;
  if (a < 135) return side as ManeuverType;
  return `sharp-${side}` as ManeuverType;
}

const TURN_TEXT: Record<string, string> = {
  straight: "Prosegui dritto",
  "slight-left": "Tieni la sinistra",
  left: "Gira a sinistra",
  "sharp-left": "Gira tutto a sinistra",
  "slight-right": "Tieni la destra",
  right: "Gira a destra",
  "sharp-right": "Gira tutto a destra",
};

export const fmtDist = (m: number) => (m < 10 ? `${Math.max(1, Math.round(m))} m` : `${Math.round(m / 5) * 5} m`);

export function fmtLevel(l: LevelInfo) {
  if (l.floor !== undefined) return `${l.name} (piano ${l.floor < 0 ? `−${-l.floor}` : l.floor})`;
  return l.z === 0 ? `${l.name} (superficie)` : `${l.name} (${l.approxZ ? "≈ " : ""}${String(l.z).replace("-", "−")} m)`;
}

/** Semplifica una polilinea a punti di svolta: unisce tratti quasi allineati o troppo corti. */
function legs(points: Array<[number, number]>): Array<{ from: [number, number]; to: [number, number]; len: number }> {
  const pts = points.filter((p, i) => i === 0 || horizontalDistanceM(p, points[i - 1]!) > 0.3);
  if (pts.length < 2) return [];
  const out: Array<{ from: [number, number]; to: [number, number]; len: number }> = [];
  let start = pts[0]!;
  let prev = pts[0]!;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    const next = pts[i + 1];
    const curLen = horizontalDistanceM(start, p);
    if (next) {
      const d = ((bearing(p, next) - bearing(start, p) + 540) % 360) - 180;
      if (Math.abs(d) < TURN_MIN_DEG || curLen < MIN_LEG_M || horizontalDistanceM(p, next) < MIN_LEG_M / 2) {
        prev = p;
        continue;
      }
    }
    out.push({ from: start, to: p, len: curLen });
    start = p;
    prev = p;
  }
  if (out.length === 0 || out.at(-1)!.to !== prev) {
    if (horizontalDistanceM(start, prev) > 0.3) out.push({ from: start, to: prev, len: horizontalDistanceM(start, prev) });
  }
  return out;
}

export function buildInstructions(
  route: Route,
  opts: { levels: Record<Level, LevelInfo>; assets: Map<string, Asset>; fromLabel: string; toLabel: string },
): Instruction[] {
  const out: Instruction[] = [];
  const push = (i: Omit<Instruction, "index">) => out.push({ ...i, index: out.length });
  const steps = route.steps;
  // raggruppa: sequenze di archi orizzontali sullo stesso livello / singoli archi verticali
  const groups: RouteStep[][] = [];
  for (const s of steps) {
    const vertical = s.from.level !== s.to.level;
    const last = groups.at(-1);
    if (!vertical && last && last[0]!.from.level === last[0]!.to.level && last[0]!.from.level === s.from.level) last.push(s);
    else groups.push([s]);
  }

  let firstWalk = true;
  let afterVertical = false;
  let lastBearing: number | null = null;
  for (const g of groups) {
    const s0 = g[0]!;
    const level = s0.from.level;
    const approximate = g.some((s) => s.edge.approximate);
    if (s0.from.level !== s0.to.level) {
      const to = opts.levels[s0.to.level];
      const up = to.z > opts.levels[level].z;
      const verb = up ? "sali" : "scendi";
      const asset = s0.edge.assetId ? opts.assets.get(s0.edge.assetId) : undefined;
      const coords: Array<[number, number]> = [s0.from.coord, s0.to.coord];
      const t = s0.edge.type;
      const text =
        t === "elevator"
          ? `Prendi ${asset?.name.startsWith("Ascensore") ? "l'" + asset.name.charAt(0).toLowerCase() + asset.name.slice(1) : "l'ascensore"} e ${verb} a ${fmtLevel(to)}`
          : t === "escalator"
            ? `Prendi la scala mobile e ${verb} a ${fmtLevel(to)}`
            : t === "ramp"
              ? `Percorri la rampa e ${verb} a ${fmtLevel(to)}`
              : `${up ? "Sali" : "Scendi"} le scale fino a ${fmtLevel(to)}`;
      push({
        type: t === "walk" ? "stairs" : (t as ManeuverType),
        text,
        short: `${t === "elevator" ? "Ascensore" : t === "escalator" ? "Scala mobile" : t === "ramp" ? "Rampa" : "Scale"} → ${to.name}`,
        distanceM: s0.edge.lengthM,
        level,
        toLevel: s0.to.level,
        coords,
        approximate,
        assetId: s0.edge.assetId,
      });
      lastBearing = null;
      afterVertical = true;
      continue;
    }
    const pts: Array<[number, number]> = [g[0]!.from.coord, ...g.map((s) => s.to.coord)];
    const ls = legs(pts);
    const total = g.reduce((t, s) => t + s.edge.lengthM, 0);
    if (ls.length === 0) {
      if (firstWalk && total < 1) continue;
    }
    ls.forEach((leg, i) => {
      const b = bearing(leg.from, leg.to);
      let type: ManeuverType = "straight";
      let text: string;
      if (firstWalk && i === 0) {
        type = "start";
        text = `Parti da ${opts.fromLabel} e procedi per ${fmtDist(leg.len)}`;
      } else if (afterVertical && i === 0) {
        text = `Esci e procedi per ${fmtDist(leg.len)}`;
      } else {
        if (lastBearing !== null) type = turnType(((b - lastBearing + 540) % 360) - 180);
        text = `${TURN_TEXT[type] ?? "Prosegui"} e procedi per ${fmtDist(leg.len)}`;
      }
      const label = afterVertical && i === 0 ? "Esci" : (TURN_TEXT[type] ?? "Parti");
      push({ type, text, short: `${label} · ${fmtDist(leg.len)}`, distanceM: leg.len, level, coords: [leg.from, leg.to], approximate });
      lastBearing = b;
    });
    afterVertical = false;
    firstWalk = false;
  }
  const last = steps.at(-1);
  push({
    type: "arrive",
    text: `Sei arrivato: ${opts.toLabel}`,
    short: `Arrivo: ${opts.toLabel}`,
    distanceM: 0,
    level: last ? last.to.level : route.nodes[0]!.level,
    coords: [route.nodes.at(-1)!.coord],
    approximate: false,
  });
  // istruzioni di svolta con lo stesso tipo consecutive "straight" vengono unite
  const merged: Instruction[] = [];
  for (const i of out) {
    const prev = merged.at(-1);
    if (prev && i.type === "straight" && (prev.type === "straight" || prev.type === "start" || prev.type.includes("left") || prev.type.includes("right")) && prev.level === i.level && !prev.toLevel) {
      prev.distanceM += i.distanceM;
      prev.coords = [...prev.coords, ...i.coords.slice(1)];
      prev.approximate ||= i.approximate;
      prev.text = prev.text.replace(/per [\d]+ m$/, `per ${fmtDist(prev.distanceM)}`);
      prev.short = prev.short.replace(/· [\d]+ m$/, `· ${fmtDist(prev.distanceM)}`);
      continue;
    }
    merged.push({ ...i });
  }
  return merged.map((x, index) => ({ ...x, index }));
}

export function turnCount(ins: Instruction[]) {
  return ins.filter((i) => i.type.includes("left") || i.type.includes("right")).length;
}
