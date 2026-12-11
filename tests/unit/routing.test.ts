import { describe, expect, it } from "vitest";
import { Router } from "../../src/routing/router";
import { graph, poi } from "./data";

const router = new Router(graph);
const MAIN = poi("ent-n1628372693"); // Ingresso principale (fabbricato viaggiatori)
const B18 = poi("plat-18");

describe("routing: Ingresso principale → Binario 18", () => {
  it("i POI di test esistono e sono collegati al grafo", () => {
    expect(MAIN.name).toMatch(/Ingresso principale/);
    expect(B18.level).toBe("AV");
    expect(MAIN.nodeId && B18.nodeId).toBeTruthy();
  });

  const fastest = router.route(MAIN.nodeId!, B18.nodeId!)!;
  const stepFree = router.route(MAIN.nodeId!, B18.nodeId!, { avoidStairs: true })!;

  it("percorso più breve: esiste, scende da L0 a AV", () => {
    expect(fastest).not.toBeNull();
    expect(fastest.nodes[0]!.level).toBe("L0");
    expect(fastest.nodes.at(-1)!.level).toBe("AV");
    expect(fastest.levelChanges).toBeGreaterThan(0);
    expect(fastest.costS).toBeGreaterThan(60);
  });

  it("senza scale: nessuna scala o scala mobile, almeno un ascensore", () => {
    expect(stepFree).not.toBeNull();
    for (const s of stepFree.steps) expect(["stairs", "escalator"]).not.toContain(s.edge.type);
    expect(stepFree.verticalTypes).toContain("elevator");
    expect(stepFree.steps.every((s) => s.edge.accessible)).toBe(true);
  });

  it("senza scale non è più veloce del percorso libero", () => {
    expect(stepFree.costS).toBeGreaterThanOrEqual(fastest.costS - 1e-6);
  });

  it("dichiara i tratti approssimati (hall AV non mappata)", () => {
    for (const r of [fastest, stepFree]) {
      expect(r.approximateSteps).toBe(r.steps.filter((s) => s.edge.approximate).length);
    }
  });

  it("piano B: bloccando gli impianti usati trova un'alternativa o dice che non c'è", () => {
    const used = stepFree.assetsUsed;
    expect(used.length).toBeGreaterThan(0);
    const alt = router.planB(MAIN.nodeId!, B18.nodeId!, [used[0]!], { avoidStairs: true });
    if (alt) {
      expect(alt.assetsUsed).not.toContain(used[0]);
      expect(alt.costS).toBeGreaterThanOrEqual(stepFree.costS - 1e-6);
    } else {
      expect(alt).toBeNull();
    }
  });
});

describe("routing: correttezza A*", () => {
  it("A* e Dijkstra danno lo stesso costo su coppie campione", () => {
    const ids = graph.nodes.filter((n) => n.poi).map((n) => n.id);
    let rnd = 42;
    const next = () => ((rnd = (rnd * 1103515245 + 12345) % 2 ** 31), rnd / 2 ** 31);
    let compared = 0;
    for (let i = 0; i < 40; i++) {
      const a = ids[Math.floor(next() * ids.length)]!;
      const b = ids[Math.floor(next() * ids.length)]!;
      for (const opts of [{}, { avoidStairs: true }]) {
        const x = router.route(a, b, opts);
        const y = router.dijkstra(a, b, opts);
        expect(x === null).toBe(y === null);
        if (x && y) {
          expect(x.costS).toBeCloseTo(y.costS, 6);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(20);
  });

  it("le scale mobili si percorrono solo nel loro verso", () => {
    const esc = graph.edges.find((e) => e.type === "escalator" && e.oneway)!;
    // lascio solo le scale mobili: tornare indietro sulla stessa scala dev'essere impossibile
    const onlyEscalators = new Set(graph.edges.filter((e) => e.type !== "escalator").map((e) => e.id));
    const back = router.route(esc.to, esc.from, { blockedEdges: onlyEscalators });
    expect(back).toBeNull();
  });

  it("nodi inesistenti → null", () => {
    expect(router.route("nope", MAIN.nodeId!)).toBeNull();
  });
});
