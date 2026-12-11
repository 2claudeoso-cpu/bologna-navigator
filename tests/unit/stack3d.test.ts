import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LEVEL_BASE, LEVEL_ORDER, buildStack, routeStack, segmentRect, square } from "../../src/map/stack3d";
import { horizontalDistanceM, Router } from "../../src/routing/router";
import { buildInstructions } from "../../src/routing/instructions";
import { assetFile, graph, poi } from "./data";
import type { Level } from "../../src/data/schema";
import type { LevelData } from "../../src/data/load";

const levels = Object.fromEntries(
  LEVEL_ORDER.map((l) => [l, JSON.parse(readFileSync(join(__dirname, "..", "..", "data", "processed", "levels", `${l}.geojson`), "utf-8"))]),
) as Record<Level, LevelData>;

describe("vista 3D", () => {
  it("i piani sono impilati nell'ordine reale (AV in basso, superficie in alto)", () => {
    expect(LEVEL_BASE.AV).toBeLessThan(LEVEL_BASE.H);
    expect(LEVEL_BASE.H).toBeLessThan(LEVEL_BASE.K);
    expect(LEVEL_BASE.K).toBeLessThan(LEVEL_BASE.S);
    expect(LEVEL_BASE.S).toBeLessThan(LEVEL_BASE.L0);
  });

  const stack = buildStack(levels, assetFile.assets);

  it("ogni piano ha prismi e ognuno sta tra la base del suo piano e quella successiva", () => {
    for (const l of LEVEL_ORDER) {
      const fs = stack.features.filter((f) => f.properties.level === l);
      expect(fs.length).toBeGreaterThan(0);
      for (const f of fs) {
        expect(f.properties.base).toBe(LEVEL_BASE[l]);
        expect(f.properties.top).toBeGreaterThan(f.properties.base);
        expect(f.properties.top).toBeLessThan(LEVEL_BASE[l] + 10);
      }
    }
  });

  it("gli ascensori sono colonne che coprono tutti i piani che servono", () => {
    const cols = stack.features.filter((f) => f.properties.kind === "elevator");
    expect(cols).toHaveLength(assetFile.assets.filter((a) => a.type === "elevator").length);
    const lk = assetFile.assets.find((a) => a.levels.join() === "L0,K,H")!;
    const col = cols.find((c) => c.properties.name === lk.name)!;
    expect(col.properties.base).toBe(LEVEL_BASE.H);
    expect(col.properties.top).toBeGreaterThanOrEqual(LEVEL_BASE.L0);
  });

  it("square e segmentRect hanno le misure richieste", () => {
    const c: [number, number] = [11.3428, 44.5063];
    const sq = square(c, 4).coordinates[0]!;
    expect(horizontalDistanceM(sq[0] as [number, number], sq[1] as [number, number])).toBeCloseTo(4, 1);
    const b: [number, number] = [11.3438, 44.5066];
    const r = segmentRect(c, b, 2).coordinates[0]!;
    expect(horizontalDistanceM(r[0] as [number, number], r[3] as [number, number])).toBeCloseTo(2, 1);
    expect(horizontalDistanceM(r[0] as [number, number], r[1] as [number, number])).toBeCloseTo(horizontalDistanceM(c, b), 0);
  });

  it("il percorso Ingresso → Binario 18 in 3D ha nastri sui piani e colonne nei cambi piano", () => {
    const router = new Router(graph);
    const r = router.route(poi("ent-n1628372693").nodeId!, poi("plat-18").nodeId!, { avoidStairs: true })!;
    const ins = buildInstructions(r, {
      levels: Object.fromEntries(Object.entries(graph.levels).map(([k, v]) => [k, { name: v.name, z: v.z }])) as never,
      assets: new Map(assetFile.assets.map((a) => [a.id, a])),
      fromLabel: "Ingresso",
      toLabel: "Binario 18",
    });
    const fc = routeStack(ins, 2);
    const verticals = fc.features.filter((f) => f.properties.kind === "route-vertical");
    expect(verticals).toHaveLength(r.levelChanges);
    expect(fc.features.some((f) => f.properties.level === "AV")).toBe(true);
    expect(fc.features.some((f) => f.properties.active)).toBe(true);
  });
});
