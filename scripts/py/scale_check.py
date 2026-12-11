"""Verifica se la planimetria GS è in scala confrontando proporzioni con la geometria OSM.

Uso: python -I scripts/py/scale_check.py <overpass.json> <drawings.json>

Confronta: lunghezza banchina / interasse tra banchine 10-11 e 3-4, su PDF e su OSM.
Se il disegno fosse in scala, i due rapporti coinciderebbero (entro pochi %).
"""
import json
import math
import sys

R = 6371008.8


def to_m(lat, lon, lat0, lon0):
    return (math.radians(lon - lon0) * R * math.cos(math.radians(lat0)), math.radians(lat - lat0) * R)


def main(osm_path, drawings_path):
    osm = json.load(open(osm_path, encoding="utf-8"))["elements"]
    plats = {e["tags"]["ref"]: e for e in osm if e.get("tags", {}).get("railway") == "platform" and e["tags"].get("level") == "0" and "ref" in e["tags"] and e["type"] == "way"}
    lat0, lon0 = 44.5063, 11.3425

    def geom(ref):
        return [to_m(p["lat"], p["lon"], lat0, lon0) for p in plats[ref]["geometry"]]

    def length_and_axis(pts):
        # asse principale = coppia di punti più distanti
        best = (0, None, None)
        for a in pts:
            for b in pts:
                d = math.dist(a, b)
                if d > best[0]:
                    best = (d, a, b)
        return best

    out = {}
    for ref in ("10", "11", "3", "4", "8", "9", "6", "7", "1"):
        if ref in plats:
            L, a, b = length_and_axis(geom(ref))
            cx = sum(p[0] for p in geom(ref)) / len(geom(ref))
            cy = sum(p[1] for p in geom(ref)) / len(geom(ref))
            out[ref] = {"len_m": round(L, 1), "centroid": (round(cx, 1), round(cy, 1)), "axis": (a, b)}
    # distanza perpendicolare tra banchine 10/11 e 3/4 (usando l'asse di 10)
    (ax, ay), (bx, by) = out["10"]["axis"]
    ux, uy = (bx - ax), (by - ay)
    n = math.hypot(ux, uy)
    nx, ny = -uy / n, ux / n

    def perp(ref):
        c = out[ref]["centroid"]
        return c[0] * nx + c[1] * ny

    sep_osm = abs((perp("10") + perp("11")) / 2 - (perp("3") + perp("4")) / 2)
    len_osm = max(out["10"]["len_m"], out["11"]["len_m"])

    # PDF: isole banchina = path con stroke #0c1f3e, rect largo > 400 pt e alto < 25 pt
    dr = json.load(open(drawings_path, encoding="utf-8"))
    islands = sorted([d["rect"] for d in dr if d["stroke"] == "#0c1f3e" and (d["rect"][2] - d["rect"][0]) > 400 and (d["rect"][3] - d["rect"][1]) < 25],
                     key=lambda r: r[1])
    print("isole PDF (rect pt):", islands)
    top, bottom = islands[0], islands[-1]
    sep_pdf = abs((bottom[1] + bottom[3]) / 2 - (top[1] + top[3]) / 2)
    len_pdf = top[2] - top[0]
    print("OSM banchine:", {k: v["len_m"] for k, v in out.items()})
    print(f"OSM: lunghezza banchina 10/11 = {len_osm:.0f} m, interasse 10/11 <-> 3/4 = {sep_osm:.1f} m, rapporto = {len_osm / sep_osm:.2f}")
    print(f"PDF: lunghezza isola 10/11 = {len_pdf:.0f} pt, interasse 10/11 <-> 3/4 = {sep_pdf:.1f} pt, rapporto = {len_pdf / sep_pdf:.2f}")
    print(f"scala implicita lungo binari: {len_osm / len_pdf:.3f} m/pt; trasversale: {sep_osm / sep_pdf:.3f} m/pt")


if __name__ == "__main__":
    main(*sys.argv[1:])
