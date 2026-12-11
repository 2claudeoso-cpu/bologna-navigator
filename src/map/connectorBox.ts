import { FLOOR, fmtFloor } from "../data/floors";
import type { ConnectorGroup } from "./connectors";

/** Pittogrammi dei collegamenti (SVG 24×24, tratto bianco su fondo colorato). */
export const PICTO: Record<ConnectorGroup["type"], string> = {
  escalator:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 19.5h5l9-12h5"/><path d="M2.5 15.5h3.5l9-12"/><circle cx="12.5" cy="5" r="1.6" fill="#fff" stroke="none"/></svg>',
  stairs:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h4.5v-4.5H12V11h4.5V6.5H21"/></svg>',
  elevator:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 10l3-3.5 3 3.5zM9 14l3 3.5 3-3.5z" fill="#fff"/></svg>',
};
export const CONNECTOR_LABEL: Record<ConnectorGroup["type"], string> = { escalator: "Scala mobile", stairs: "Scale", elevator: "Ascensore" };

export function destText(d: ConnectorGroup["dests"][number]) {
  const f = fmtFloor(FLOOR[d.level]);
  return d.dir === "arrive" ? `da ${f}` : `${d.dir === "up" ? "▲" : "▼"} ${f}`;
}


/** Cartello di un collegamento (pittogrammi + piani raggiungibili): usato sulla mappa e nel 3D. */
export function connectorBox(g: ConnectorGroup): HTMLDivElement {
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
  for (const t of g.type === "elevator" ? [g.dests.map((d) => fmtFloor(FLOOR[d.level])).join(" · ")] : g.dests.map(destText)) {
    const c = document.createElement("span");
    c.className = t.startsWith("da ") ? "conn-dest muted" : "conn-dest";
    c.textContent = t;
    list.appendChild(c);
  }
  box.appendChild(list);
  return box;
}
