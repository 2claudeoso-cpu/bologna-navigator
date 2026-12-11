import { describe, expect, it } from "vitest";
import { connectorsOnLevel, escalatorArrows } from "../../src/map/connectors";
import { FLOOR } from "../../src/data/floors";
import { assetFile, graph } from "./data";
import type { AppData } from "../../src/data/load";

const data = { assets: assetFile } as unknown as AppData;

describe("collegamenti tra piani", () => {
  it("ogni scala mobile o ascensore del dato compare su ogni suo piano", () => {
    for (const a of assetFile.assets) {
      for (const l of a.levels) {
        const groups = connectorsOnLevel(data, graph, l);
        expect(groups.some((g) => g.assetIds.includes(a.id)), `${a.id} su ${l}`).toBe(true);
      }
    }
  });

  it("il verso ▲/▼ è coerente con i numeri dei piani; 'arrive' solo per scale mobili", () => {
    for (const l of ["L0", "S", "K", "H", "AV"] as const) {
      for (const g of connectorsOnLevel(data, graph, l)) {
        expect(g.dests.length).toBeGreaterThan(0);
        for (const d of g.dests) {
          expect(d.level).not.toBe(l);
          if (d.dir === "up") expect(FLOOR[d.level]).toBeGreaterThan(FLOOR[l]);
          if (d.dir === "down") expect(FLOOR[d.level]).toBeLessThan(FLOOR[l]);
          if (d.dir === "arrive") expect(g.types).toContain("escalator");
        }
      }
    }
  });

  it("gli ascensori restano cartelli separati e tengono il nome dell'impianto", () => {
    const l0 = connectorsOnLevel(data, graph, "L0").filter((g) => g.type === "elevator");
    expect(l0.map((g) => g.name)).toContain("Ascensore n.3 (binari 7/6)");
    for (const g of l0) expect(g.assetIds.length).toBe(1);
  });

  it("dalla hall AV (−3) si sale a −2 e si scende a −4", () => {
    const dests = connectorsOnLevel(data, graph, "H").flatMap((g) => g.dests.map((d) => `${d.dir}:${d.level}`));
    expect(dests).toContain("up:K");
    expect(dests).toContain("down:AV");
  });

  it("frecce: una per ogni scala mobile a senso unico con estremi distinti", () => {
    const fc = escalatorArrows(graph);
    expect(fc.features.length).toBeGreaterThan(30);
    for (const f of fc.features) expect(Object.keys(f.properties ?? {}).length).toBe(2);
  });
});
