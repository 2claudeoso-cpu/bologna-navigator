import { describe, expect, it } from "vitest";
import { StepDetector, movePoint, projectOnPolyline } from "../../src/position/pdr";
import { horizontalDistanceM } from "../../src/routing/router";
import { badgeFor } from "../../src/position/types";
import { mergeOverrides, OverrideExport } from "../../src/data/overrides";

describe("PDR", () => {
  it("movePoint sposta della distanza e direzione giuste", () => {
    const o: [number, number] = [11.3428, 44.5063];
    for (const [m, b] of [[10, 0], [25, 90], [7, 225]] as const) {
      const p = movePoint(o, m, b);
      expect(horizontalDistanceM(o, p)).toBeCloseTo(m, 1);
    }
    const north = movePoint(o, 10, 0);
    expect(north[1]).toBeGreaterThan(o[1]);
    expect(north[0]).toBeCloseTo(o[0], 9);
  });

  it("projectOnPolyline aggancia al segmento più vicino e misura l'avanzamento", () => {
    const a: [number, number] = [11.3428, 44.5063];
    const b = movePoint(a, 40, 90);
    const c = movePoint(b, 30, 0);
    const p = movePoint(movePoint(a, 20, 90), 3, 0); // 3 m a nord del punto a metà del primo tratto
    const pr = projectOnPolyline(p, [a, b, c])!;
    expect(pr.distanceM).toBeCloseTo(3, 0);
    expect(pr.alongM).toBeCloseTo(20, 0);
    expect(pr.totalM).toBeCloseTo(70, 0);
  });

  it("StepDetector conta i passi su un segnale sintetico di camminata (2 Hz)", () => {
    const d = new StepDetector();
    let steps = 0;
    for (let t = 0; t < 10_000; t += 20) {
      const az = 9.81 + 2.5 * Math.sin((2 * Math.PI * 2 * t) / 1000); // 2 passi al secondo
      if (d.push(0, 0, az, t)) steps++;
    }
    expect(steps).toBeGreaterThanOrEqual(18);
    expect(steps).toBeLessThanOrEqual(21);
  });

  it("StepDetector ignora il telefono fermo e il rumore piccolo", () => {
    const d = new StepDetector();
    let steps = 0;
    for (let t = 0; t < 5000; t += 20) if (d.push(0, 0.1 * Math.sin(t), 9.81 + 0.2 * Math.sin(t / 7), t)) steps++;
    expect(steps).toBe(0);
  });
});

describe("badge posizione", () => {
  it("manuale, rilevata, stimata, assente", () => {
    expect(badgeFor(null).label).toMatch(/non impostata/);
    expect(badgeFor({ coord: [0, 0], level: "L0", source: "manual", updatedAt: 0 }).label).toBe("Manuale");
    expect(badgeFor({ coord: [0, 0], level: "L0", source: "gps", accuracyM: 23.4, updatedAt: 0 }).label).toBe("Rilevata ±23 m");
    expect(badgeFor({ coord: [0, 0], level: "L0", source: "pdr", updatedAt: 0 }).tone).toBe("estimated");
  });
});

describe("correzioni utente", () => {
  const o = (id: string, t: string) => ({ kind: "poi-position" as const, id, poiId: id, poiName: id, level: "L0" as const, coord: [11.34, 44.5] as [number, number], note: "", createdAt: t });
  it("mergeOverrides tiene la correzione più recente per POI", () => {
    const m = mergeOverrides([o("a", "2026-01-01"), o("b", "2026-01-01")], [o("a", "2026-02-01")]);
    expect(m).toHaveLength(2);
    expect(m.find((x) => x.id === "a")!.createdAt).toBe("2026-02-01");
  });
  it("il formato di esportazione viene validato", () => {
    expect(OverrideExport.safeParse({ format: "bcn-overrides", version: 1, exportedAt: "x", app: "y", overrides: [o("a", "t")] }).success).toBe(true);
    expect(OverrideExport.safeParse({ format: "altro", version: 1, overrides: [] }).success).toBe(false);
  });
});
