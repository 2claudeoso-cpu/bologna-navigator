import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { buildStation, en, v3 } from "../../src/three/build";
import { DEPTH_M, LEVEL_ORDER } from "../../src/map/stack3d";
import { LandmarkFile, Stairs3DFile } from "../../src/data/schema";
import { assetFile, poiFile, raw } from "./data";
import type { AppData, LevelData } from "../../src/data/load";
import type { Level } from "../../src/data/schema";

const P = join(__dirname, "..", "..", "data", "processed");
const levels = Object.fromEntries(LEVEL_ORDER.map((l) => [l, JSON.parse(readFileSync(join(P, "levels", `${l}.geojson`), "utf-8"))])) as Record<Level, LevelData>;
const data = { pois: poiFile, assets: assetFile, landmarks: LandmarkFile.parse(raw("landmarks.json")), levels } as AppData;
const stairs = Stairs3DFile.parse(raw("stairs3d.json")).items;

describe("modello 3D (Three.js)", () => {
  const labels: string[] = [];
  const model = buildStation(data, stairs, (t) => {
    labels.push(t);
    return new THREE.Object3D();
  });

  it("proiezione locale: 1 m a est e a nord dall'origine", () => {
    const [e, n] = en([11.3428 + 1 / 78_000, 44.5063 + 1 / 111_000]);
    expect(e).toBeCloseTo(1, 0);
    expect(n).toBeCloseTo(1, 0);
    expect(v3([11.3428, 44.5063], -15).y).toBe(-15);
  });

  it("ogni piano ha geometria toccabile alla sua quota vera", () => {
    for (const l of LEVEL_ORDER) {
      const lm = model.levels[l];
      expect(lm.pickables.length, l).toBeGreaterThan(0);
      const box = new THREE.Box3().setFromObject(lm.pickables[0]!);
      expect(box.max.y).toBeGreaterThan(DEPTH_M[l] - 0.5);
      expect(box.min.y).toBeLessThan(DEPTH_M[l] + 1);
    }
  });

  it("cartelli per i binari di superficie e AV", () => {
    expect(labels).toContain("10");
    expect(labels.some((t) => t.includes("18"))).toBe(true);
  });

  it("collegamenti raggruppati per piani: dalla hall AV si va a −2 e −4", () => {
    const fromH = model.links.filter((k) => k.levels.includes("H")).flatMap((k) => k.levels);
    expect(fromH).toContain("K");
    expect(fromH).toContain("AV");
    for (const k of model.links) expect(k.group.children.length).toBeGreaterThan(0);
  });
});
