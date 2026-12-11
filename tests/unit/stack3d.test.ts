import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEPTH_M, LEVEL_BASE, LEVEL_ORDER, Z_OFFSET, buildStack, routeStack, segmentRect, square, stairFeatures, stairZ } from "../../src/map/stack3d";
import { Stairs3DFile } from "../../src/data/schema";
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

  it("quote in scala vera: uguali a quelle di graph.json (con la loro fonte)", () => {
    for (const l of LEVEL_ORDER) {
      expect(DEPTH_M[l]).toBe(graph.levels[l]!.z);
      expect(LEVEL_BASE[l]).toBe(Z_OFFSET + graph.levels[l]!.z);
    }
  });

  const stairs = Stairs3DFile.parse(JSON.parse(readFileSync(join(__dirname, "..", "..", "data", "processed", "stairs3d.json"), "utf-8"))).items;

  it("scale 3D: gradini alla larghezza della rampa, dal piano basso a quello alto", () => {
    expect(stairs.length).toBeGreaterThan(80);
    for (const s of stairs) {
      const f = stairFeatures(s);
      const steps = f.filter((x) => x.properties.kind === "stair-step" || x.properties.kind === "esc-step");
      expect(steps.length, s.id).toBeGreaterThan(0);
      const { z0, z1, steps: n } = stairZ(s);
      expect(Math.max(...steps.map((x) => x.properties.top))).toBeCloseTo(z1, 5);
      expect(Math.min(...steps.map((x) => x.properties.top))).toBeGreaterThan(z0);
      if (s.type === "stairs" && s.stepCount) expect(steps.length).toBe(s.stepCount);
      if (s.type === "stairs") expect(n).toBe(steps.length);
      // larghezza del gradino = larghezza della rampa
      const ring = steps[0]!.geometry.coordinates[0] as Array<[number, number]>;
      expect(horizontalDistanceM(ring[0]!, ring[3]!)).toBeCloseTo(s.width, 1);
    }
  });

  it("larghezze: misura OSM o dalla sagoma dove c'è, altrimenti stimata e dichiarata", () => {
    const derived = stairs.filter((s) => s.widthStatus !== "approximate");
    expect(derived.length).toBeGreaterThan(40);
    for (const s of stairs) expect(s.widthSource.length).toBeGreaterThan(5);
  });

  const stack = buildStack(levels, assetFile.assets, stairs);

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

  it("gli ascensori sono vani vuoti che coprono tutti i piani che servono", () => {
    const cols = stack.features.filter((f) => f.properties.kind === "elevator");
    for (const c of cols) expect((c.geometry as { coordinates: unknown[] }).coordinates).toHaveLength(2);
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
