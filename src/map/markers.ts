import * as maplibregl from "maplibre-gl";
import type { Level, Poi } from "../data/schema";
import type { AppData } from "../data/load";
import { catInfo } from "../ui/categories";

/** Marker HTML: cartelli dei binari (quadrato blu stile RFI), servizi e ascensori del livello corrente. */
export function renderMarkers(
  map: maplibregl.Map,
  data: AppData,
  level: Level,
  selectedId: string | null,
  onSelect: (id: string, level: Level) => void,
): maplibregl.Marker[] {
  const out: maplibregl.Marker[] = [];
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

  // ascensori del livello (dagli impianti)
  for (const a of data.assets.assets.filter((x) => x.type === "elevator" && x.levels.includes(level))) {
    const id = `asset:${a.id}`;
    out.push(dot(map, a.coord, "elevator", a.name, id === selectedId, false, "zmin-mid", () => onSelect(id, level)));
  }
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
