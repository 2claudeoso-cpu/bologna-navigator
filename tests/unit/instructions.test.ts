import { describe, expect, it } from "vitest";
import { Router } from "../../src/routing/router";
import { buildInstructions, turnCount } from "../../src/routing/instructions";
import { assetFile, graph, poi } from "./data";

const router = new Router(graph);
const assets = new Map(assetFile.assets.map((a) => [a.id, a]));
const levels = Object.fromEntries(Object.entries(graph.levels).map(([k, v]) => [k, { name: v.name, z: v.z }])) as never;
const MAIN = poi("ent-n1628372693");
const B18 = poi("plat-18");

function build(avoidStairs: boolean) {
  const r = router.route(MAIN.nodeId!, B18.nodeId!, { avoidStairs })!;
  return { r, ins: buildInstructions(r, { levels, assets, fromLabel: MAIN.name, toLabel: B18.name }) };
}

describe("istruzioni passo passo", () => {
  for (const avoid of [false, true]) {
    it(`Ingresso → Binario 18 ${avoid ? "senza scale" : "più breve"}: inizio, cambi piano, arrivo`, () => {
      const { r, ins } = build(avoid);
      expect(ins[0]!.type).toBe("start");
      expect(ins.at(-1)!.type).toBe("arrive");
      expect(ins.at(-1)!.text).toContain("Binario 18");
      const vertical = ins.filter((i) => i.toLevel);
      expect(vertical.length).toBe(r.levelChanges);
      expect(ins.at(-1)!.level).toBe("AV");
      for (const v of vertical) expect(v.text).toMatch(/(sali|scendi|Sali|Scendi)/);
      if (avoid) for (const v of vertical) expect(v.type).toBe("elevator");
      // la somma delle distanze delle istruzioni orizzontali non supera la lunghezza del percorso
      const walk = ins.filter((i) => !i.toLevel).reduce((t, i) => t + i.distanceM, 0);
      expect(walk).toBeLessThanOrEqual(r.lengthM + 1);
      expect(walk).toBeGreaterThan(r.lengthM * 0.5);
      expect(turnCount(ins)).toBeGreaterThanOrEqual(0);
    });
  }

  it("gli ascensori sono nominati con la numerazione GS quando nota", () => {
    const { ins } = build(true);
    expect(ins.some((i) => i.text.includes("ascensore n.5"))).toBe(true);
  });

  it("i tratti approssimati sono segnalati", () => {
    const { r, ins } = build(false);
    if (r.approximateSteps > 0) expect(ins.some((i) => i.approximate)).toBe(true);
  });
});
