import { describe, expect, it } from "vitest";
import { validateData } from "../../src/data/validate";
import { NON_EXISTENT_TRACKS } from "../../src/data/schema";
import { poiFile, raw } from "./data";

describe("validazione dati", () => {
  it("i dati generati non hanno errori", () => {
    const r = validateData(raw("graph.json"), raw("pois.json"), raw("assets.json"));
    expect(r.errors).toEqual([]);
  });

  it("rileva id duplicati, nodi isolati, POI senza nodo", () => {
    const g = raw("graph.json");
    const p = raw("pois.json");
    g.nodes.push({ ...g.nodes[0] }); // duplicato
    g.nodes.push({ id: "isolato", level: "L0", coord: [11.34, 44.5] });
    const withGeom = p.pois.find((x: { geometry: unknown }) => x.geometry);
    p.pois.push({ ...withGeom, id: "poi-senza-nodo", nodeId: null });
    const r = validateData(g, p, raw("assets.json"));
    expect(r.errors.some((e) => e.includes("id duplicato"))).toBe(true);
    expect(r.errors.some((e) => e.includes("nodo isolato isolato"))).toBe(true);
    expect(r.errors.some((e) => e.includes("poi-senza-nodo"))).toBe(true);
  });

  it("rifiuta livelli sconosciuti e stati non ammessi", () => {
    const p = raw("pois.json");
    p.pois[0].level = "P3";
    p.pois[1].existence = "forse";
    const r = validateData(raw("graph.json"), p, raw("assets.json"));
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it("ogni POI dichiara existence, position e fonti", () => {
    for (const x of poiFile.pois) {
      expect(["official", "secondary", "unverified"]).toContain(x.existence);
      expect(["surveyed", "derived", "approximate"]).toContain(x.position);
      expect(x.sources.length).toBeGreaterThan(0);
    }
  });

  it("non crea binari inesistenti (12–15, 20–27) né il 5 della stazione principale", () => {
    const names = new Set(poiFile.pois.filter((x) => x.category === "platform").map((x) => x.name));
    for (const t of NON_EXISTENT_TRACKS) expect(names.has(`Binario ${t}`)).toBe(false);
    expect(names.has("Binario 5")).toBe(false);
    expect(names.has("Binario 5 Ovest")).toBe(true);
  });

  it("4, 4 Ovest e 4 Est sono tre binari distinti", () => {
    const ids = poiFile.pois.filter((x) => ["Binario 4", "Binario 4 Ovest", "Binario 4 Est"].includes(x.name)).map((x) => x.id);
    expect(new Set(ids)).toEqual(new Set(["plat-4", "plat-4w", "plat-4e"]));
  });

  it("il binario 2 è ufficiale ma senza posizione inventata", () => {
    const b2 = poiFile.pois.find((x) => x.id === "plat-2")!;
    expect(b2.existence).toBe("official");
    expect(b2.geometry).toBeNull();
    expect(b2.nodeId).toBeNull();
  });
});
