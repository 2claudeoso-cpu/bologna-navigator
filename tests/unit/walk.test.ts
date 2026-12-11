import { describe, expect, it } from "vitest";
import { Graph } from "../../src/data/schema";
import { WalkGraph } from "../../src/three/walk";
import { raw } from "./data";

const graph = Graph.parse(raw("graph.json"));
const wg = new WalkGraph(graph);

describe("vista omino: passi sul grafo", () => {
  it("da ogni nodo pochi passi (al massimo 9 settori + verticali), mai verso nodi POI", () => {
    let checked = 0;
    for (const n of graph.nodes) {
      if (n.poi || !wg.degree(n.id)) continue;
      const hops = wg.hops(n, new Set());
      const walks = hops.filter((h) => !h.toLevel);
      expect(walks.length, n.id).toBeLessThanOrEqual(9);
      for (const h of hops) expect(h.to.poi).toBeUndefined();
      if (++checked > 400) break;
    }
  });

  it("le scale mobili si percorrono solo nel loro verso", () => {
    const esc = graph.edges.find((e) => e.type === "escalator" && e.oneway)!;
    const from = graph.nodes.find((n) => n.id === esc.from)!;
    const to = graph.nodes.find((n) => n.id === esc.to)!;
    expect(wg.hops(from, new Set()).some((h) => h.to.id === to.id && h.type === "escalator")).toBe(true);
    expect(wg.hops(to, new Set()).some((h) => h.to.id === from.id && h.type === "escalator")).toBe(false);
  });

  it("i passi sul percorso sono segnati", () => {
    const e = graph.edges.find((x) => x.type === "stairs")!;
    const from = graph.nodes.find((n) => n.id === e.from)!;
    const hop = wg.hops(from, new Set([e.from, e.to])).find((h) => h.to.id === e.to);
    expect(hop?.onRoute).toBe(true);
    expect(hop?.label).toMatch(/scale [▲▼]/);
  });

  it("il punto di partenza è sul piano chiesto", () => {
    const n = wg.nearest([11.3428, 44.5063], "H");
    expect(n?.level).toBe("H");
  });
});
