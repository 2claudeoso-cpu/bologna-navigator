import { describe, expect, it } from "vitest";
import { buildIndex, normalize, search } from "../../src/search/search";
import { assetFile, poiFile } from "./data";

const index = buildIndex(poiFile.pois, assetFile.assets);
const names = (q: string) => search(index, q).items.map((i) => i.name);

describe("ricerca", () => {
  it("normalizza accenti e punteggiatura", () => {
    expect(normalize("  Caffè, Bàr! ")).toBe("caffe bar");
  });

  it('"4" restituisce 4, 4 Ovest e 4 Est con un avviso', () => {
    const r = search(index, "4");
    expect(r.items.map((i) => i.name)).toEqual(["Binario 4", "Binario 4 Ovest", "Binario 4 Est"]);
    expect(r.notices.some((n) => n.tone === "warn" && n.text.includes("binari diversi"))).toBe(true);
  });

  it('"4 ovest", "bin 4 e" e "binario 18" trovano il binario giusto', () => {
    expect(names("4 ovest")).toEqual(["Binario 4 Ovest"]);
    expect(names("bin 4 e")).toEqual(["Binario 4 Est"]);
    expect(names("binario 18")).toEqual(["Binario 18"]);
  });

  it.each(["14", "12", "15"])('"%s" spiega che il binario non esiste (scavo AV)', (q) => {
    const r = search(index, q);
    expect(r.items).toEqual([]);
    expect(r.notices[0]!.text).toMatch(/non esiste/);
    expect(r.notices[0]!.text).toMatch(/Alta Velocità/);
  });

  it('"22" spiega che i binari 20–27 non esistono', () => {
    const r = search(index, "22");
    expect(r.items).toEqual([]);
    expect(r.notices[0]!.text).toMatch(/20 al 27/);
  });

  it('"5" avvisa che esiste solo il 5 Ovest', () => {
    const r = search(index, "5");
    expect(r.items.map((i) => i.name)).toEqual(["Binario 5 Ovest"]);
    expect(r.notices[0]!.text).toMatch(/5 Ovest/);
  });

  it('"2" mostra anche il binario 2 senza posizione, con avviso', () => {
    const r = search(index, "2");
    expect(r.items.map((i) => i.name)).toContain("Binario 2");
    expect(r.notices.some((n) => n.text.includes("non è ancora mappata"))).toBe(true);
  });

  it("sinonimi: bagno = wc = toilette", () => {
    for (const q of ["bagno", "wc", "toilette", "servizi igienici"]) {
      const r = search(index, q).items;
      expect(r.length).toBeGreaterThan(0);
      expect(r[0]!.category).toBe("toilets");
    }
  });

  it("sinonimi: bar = caffè", () => {
    expect(search(index, "caffè").items[0]!.category).toBe("cafe");
    expect(search(index, "bar").items.some((i) => i.category === "cafe")).toBe(true);
  });

  it("ascensore trova gli ascensori numerati GS", () => {
    expect(names("ascensore").some((n) => n.startsWith("Ascensore n.3"))).toBe(true);
  });

  it("nome libero: farmacia, sala blu", () => {
    expect(names("farmacia")[0]).toMatch(/Farmacia/);
    expect(names("sala blu")[0]).toMatch(/Sala Blu/);
  });

  it("query senza risultati dà un messaggio", () => {
    const r = search(index, "zzzz");
    expect(r.items).toEqual([]);
    expect(r.notices[0]!.text).toMatch(/Nessun risultato/);
  });
});
