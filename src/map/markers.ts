import * as maplibregl from "maplibre-gl";
import type { Graph, Level, Poi } from "../data/schema";
import type { AppData } from "../data/load";
import { catInfo } from "../ui/categories";
import { FLOOR, fmtFloor } from "../data/floors";
import { connectorsOnLevel, type ConnectorGroup } from "./connectors";

/** Marker HTML: cartelli dei binari (quadrato blu stile RFI), servizi e ascensori del livello corrente. */
export function renderMarkers(
  map: maplibregl.Map,
  data: AppData,
  graph: Graph | null,
  level: Level,
  selectedId: string | null,
  onSelect: (id: string, level: Level) => void,
  onGoLevel: (level: Level) => void,
): maplibregl.Marker[] {
  const out: maplibregl.Marker[] = [];
  // prima le etichette di orientamento, così i marker toccabili restano sopra
  out.push(...renderLandmarks(map, data, level));
  const onLevel = data.pois.pois.filter((p) => p.level === level && p.geometry);

  // binari: quelli che condividono la banchina (es. 16 e 17) diventano un solo cartello
  const plats = onLevel.filter((p) => p.category === "platform");
  const groups = new Map<string, Poi[]>();
  for (const p of plats) {
    const k = p.geometry!.coordinates.join(",");
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  for (const group of groups.values()) {
    const el = document.createElement("div");
    el.className = "bcn-marker marker-hit";
    const sign = document.createElement("div");
    sign.className = "plat-sign";
    const suffix = group[0]!.name.match(/(Ovest|Est)$/)?.[1];
    for (const p of group) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sq";
      b.textContent = p.name.replace(/^Binario /, "").replace(/ (Ovest|Est)$/, "");
      b.setAttribute("aria-label", p.name);
      if (p.id === selectedId) el.classList.add("marker-selected");
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelect(p.id, p.level);
      });
      sign.appendChild(b);
    }
    if (suffix) {
      const s = document.createElement("span");
      s.className = "suffix";
      s.textContent = suffix.toUpperCase();
      sign.appendChild(s);
    }
    el.appendChild(sign);
    out.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(group[0]!.geometry!.coordinates).addTo(map));
  }

  // servizi e ingressi
  for (const p of onLevel.filter((x) => x.category !== "platform")) {
    const zc = p.category === "entrance" ? "zmin-mid" : "zmin-hi";
    out.push(dot(map, p.geometry!.coordinates, p.category, p.name, p.id === selectedId, p.position === "approximate", zc, () => onSelect(p.id, p.level)));
  }

  // collegamenti tra piani: scale mobili, scale fisse, ascensori (con verso e piano di arrivo)
  for (const g of connectorsOnLevel(data, graph, level)) out.push(connectorMarker(map, g, selectedId, onSelect, onGoLevel));
  return out;
}

function dot(map: maplibregl.Map, at: [number, number], cat: string, name: string, selected: boolean, approx: boolean, zoomClass: string, onClick: () => void) {
  const c = catInfo(cat);
  const el = document.createElement("button");
  el.type = "button";
  el.className = `bcn-marker marker-hit ${selected ? "marker-selected" : zoomClass}`;
  el.setAttribute("aria-label", name);
  const d = document.createElement("div");
  d.className = "poi-dot" + (approx ? " approx" : "");
  d.style.background = c.color;
  d.style.fontSize = c.glyph.length > 1 ? "11px" : "14px";
  d.style.fontWeight = "700";
  d.textContent = c.glyph;
  el.appendChild(d);
  el.addEventListener("click", (ev) => {
    ev.stopPropagation();
    onClick();
  });
  return new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(at).addTo(map);
}

const LANDMARK_ZOOM: Record<string, string> = { hall: "", square: "", parking: "", transport: "zmin-mid", street: "zmin-mid", landmark: "zmin-mid" };

/**
 * Etichette di orientamento: hall, piazze, parcheggi, trasporti e punti di riferimento (da OSM).
 * Non sono toccabili: servono solo a capire dove si è. Sui piani interrati quelle all'aperto
 * restano visibili in trasparenza ("sopra di te"), per orientarsi anche sottoterra.
 */
function renderLandmarks(map: maplibregl.Map, data: AppData, level: Level): maplibregl.Marker[] {
  const out: maplibregl.Marker[] = [];
  const add = (at: [number, number], text: string, kind: string, extra = "") => {
    const el = document.createElement("div");
    el.className = `map-label lm-${kind} ${LANDMARK_ZOOM[kind] ?? ""} ${extra}`;
    el.setAttribute("aria-hidden", "true");
    if (kind === "parking") {
      const p = document.createElement("span");
      p.className = "lm-badge";
      p.textContent = "P";
      el.appendChild(p);
    }
    const t = document.createElement("span");
    t.className = "lm-text";
    t.textContent = text;
    el.appendChild(t);
    out.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(at).addTo(map));
  };
  for (const lm of data.landmarks.landmarks) {
    if (lm.levels.includes(level)) add(lm.coord, lm.label, lm.kind);
    else if (lm.outdoor && level !== "L0" && (lm.kind === "hall" || lm.kind === "square")) add(lm.coord, lm.label, lm.kind, "lm-above");
  }
  // hall AV: ingombro stimato (feature "hall-envelope" del livello), etichettato al centro
  for (const f of data.levels[level].features) {
    if (f.properties?.kind !== "hall-envelope" || f.geometry.type !== "Polygon") continue;
    const ring = f.geometry.coordinates[0] as Array<[number, number]>;
    const c = ring.slice(0, -1).reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]);
    const n = Math.max(1, ring.length - 1);
    add([c[0] / n, c[1] / n], "Hall AV (area stimata)", "hall");
  }
  return out;
}

/** Pittogrammi dei collegamenti (SVG 24×24, tratto bianco su fondo colorato). */
const PICTO: Record<ConnectorGroup["type"], string> = {
  escalator:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 19.5h5l9-12h5"/><path d="M2.5 15.5h3.5l9-12"/><circle cx="12.5" cy="5" r="1.6" fill="#fff" stroke="none"/></svg>',
  stairs:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h4.5v-4.5H12V11h4.5V6.5H21"/></svg>',
  elevator:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 10l3-3.5 3 3.5zM9 14l3 3.5 3-3.5z" fill="#fff"/></svg>',
};
const CONNECTOR_LABEL: Record<ConnectorGroup["type"], string> = { escalator: "Scala mobile", stairs: "Scale", elevator: "Ascensore" };

function destText(d: ConnectorGroup["dests"][number]) {
  const f = fmtFloor(FLOOR[d.level]);
  return d.dir === "arrive" ? `da ${f}` : `${d.dir === "up" ? "▲" : "▼"} ${f}`;
}

/**
 * Simbolo di un collegamento: pittogramma + piani raggiungibili ("▲ 0", "▼ −3").
 * Tocco: scheda dell'impianto (scale mobili, ascensori) oppure, per le scale fisse,
 * passaggio diretto al piano di arrivo.
 */
function connectorMarker(
  map: maplibregl.Map,
  g: ConnectorGroup,
  selectedId: string | null,
  onSelect: (id: string, level: Level) => void,
  onGoLevel: (level: Level) => void,
) {
  const el = document.createElement("button");
  el.type = "button";
  const selected = g.assetIds.some((a) => `asset:${a}` === selectedId);
  el.className = `bcn-marker marker-hit conn conn-${g.type} ${selected ? "marker-selected" : "zmin-mid"}`;
  const dests = g.dests.map(destText);
  // gli ascensori tengono il nome dell'impianto (es. "Ascensore n.3 (binari 7/6)")
  const verb = g.dests.map((d) => (d.dir === "arrive" ? `arriva da piano ${fmtFloor(FLOOR[d.level])}` : `${d.dir === "up" ? "sale" : "scende"} a piano ${fmtFloor(FLOOR[d.level])}`)).join(", ");
  const what = g.types.map((t) => CONNECTOR_LABEL[t]).join(" e ");
  el.setAttribute("aria-label", g.type === "elevator" ? g.name : `${what}: ${verb}`);
  const box = document.createElement("div");
  box.className = "conn-box";
  for (const t of g.types) {
    const icon = document.createElement("span");
    icon.className = `conn-icon ci-${t}`;
    icon.innerHTML = PICTO[t];
    box.appendChild(icon);
  }
  const list = document.createElement("span");
  list.className = "conn-dests";
  for (const t of g.type === "elevator" ? [g.dests.map((d) => fmtFloor(FLOOR[d.level])).join(" · ")] : dests) {
    const c = document.createElement("span");
    c.className = t.startsWith("da ") ? "conn-dest muted" : "conn-dest";
    c.textContent = t;
    list.appendChild(c);
  }
  box.appendChild(list);
  el.appendChild(box);
  el.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (g.assetIds.length) onSelect(`asset:${g.assetIds[0]}`, g.level);
    else {
      const d = g.dests.find((x) => x.dir !== "arrive") ?? g.dests[0];
      if (d) onGoLevel(d.level);
    }
  });
  return new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(g.at).addTo(map);
}
