import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { PhotosFile } from "../../src/data/schema";
import { nearbyPhotos } from "../../src/photos/photos";
import { poiFile, raw } from "./data";

const photos = PhotosFile.parse(raw("photos.json"));
const P = join(__dirname, "..", "..", "data", "processed");

describe("foto Commons", () => {
  it("solo licenze libere, con autore e link alla pagina Commons", () => {
    for (const p of photos.items) {
      expect(p.license, p.id).toMatch(/^(CC0|Public domain|Attribution|CC BY(-SA)?( [0-9.]+)?)$/);
      expect(p.author.length, p.id).toBeGreaterThan(1);
      expect(p.sourceUrl, p.id).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    }
  });

  it("ogni foto ha immagine e miniatura nei dati elaborati", () => {
    for (const p of photos.items) {
      expect(existsSync(join(P, p.file)), p.file).toBe(true);
      expect(existsSync(join(P, p.thumb)), p.thumb).toBe(true);
    }
  });

  it("posizione solo dove Commons dà coordinate, sempre dichiarata approssimativa", () => {
    for (const p of photos.items) {
      if (p.coord) {
        expect(p.position).toBe("approximate");
        expect(p.positionSource).toBeTruthy();
      } else expect(p.position).toBeNull();
    }
  });

  it("i luoghi collegati esistono", () => {
    const ids = new Set(poiFile.pois.map((p) => p.id));
    for (const p of photos.items) for (const id of p.pois) expect(ids.has(id), id).toBe(true);
  });

  it("niente deposito locomotive né foto scartate tra quelle mostrate", () => {
    const skipped = new Set(photos.skipped.map((s) => `ph-${s.pageid}`));
    for (const p of photos.items) expect(skipped.has(p.id)).toBe(false);
    expect(photos.skipped.some((s) => /deposito/.test(s.reason))).toBe(true);
  });

  it("foto vicine: stesso piano, entro la distanza, dalla più vicina", () => {
    const withPos = photos.items.find((p) => p.coord)!;
    const near = nearbyPhotos(photos.items, withPos.coord!, withPos.level!, 20);
    expect(near[0]?.id).toBe(withPos.id);
    expect(nearbyPhotos(photos.items, withPos.coord!, "K", 20)).toEqual([]);
  });
});
