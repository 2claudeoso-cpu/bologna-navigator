"""Punti di riferimento per orientarsi sulla mappa (piazze, edifici della stazione, parcheggi, trasporti).

Uso: python -I scripts/py/build_landmarks.py   (dalla root del progetto; solo libreria standard)

Input:  data/sources/osm/overpass.json
Output: data/processed/landmarks.json

Regole (CLAUDE.md): nessuna posizione inventata. Ogni riferimento è un elemento OSM esistente, scelto per
nome e tag dalla lista qui sotto; il punto dell'etichetta è calcolato dalla sua geometria OSM
(nodo; baricentro del poligono; metà di una linea). Quindi existence=secondary, position=derived.
`label` è solo il testo mostrato (a volte più chiaro del nome OSM); il nome OSM resta in `name`.
"""
from __future__ import annotations

import json
import math
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "sources" / "osm" / "overpass.json"
OUT = ROOT / "data" / "processed" / "landmarks.json"

STATION = (11.3425, 44.5063)  # lon, lat: centro della stazione (come build_data.py)
OSM_TO_APP = {0: "L0", -1: "S", -2: "K", -3: "H", -4: "AV"}

# (chiave OSM, valore OSM o None = qualsiasi, nome OSM, tipo, etichetta mostrata o None = nome)
# tipo: hall = edifici della stazione · square = piazze · street = strade · parking · transport · landmark
WANTED = [
    ("building", "train_station", "Bologna Centrale", "hall", "Fabbricato viaggiatori"),
    ("building", "train_station", "Bologna Centrale Alta Velocità", "hall", "Stazione Alta Velocità"),
    ("highway", "pedestrian", "Piazzale Ovest", "square", None),
    ("railway", "platform", "Piazzale Est", "square", None),
    ("highway", "pedestrian", "Piazza delle Medaglie d'Oro", "square", None),
    ("highway", "pedestrian", "Galleria 2 Agosto 1980", "square", None),
    ("highway", "pedestrian", "Piazza dei Martiri 1943-1945", "square", "Piazza dei Martiri"),
    ("highway", "pedestrian", "Piazza Liber Paradisus", "square", None),
    ("highway", "secondary", "Via Giacomo Matteotti", "street", "Via Matteotti"),
    ("amenity", "parking", "Parcheggio P1", "parking", None),
    ("amenity", "parking", "Kiss & Ride", "parking", "Kiss & Ride"),
    ("amenity", "parking", "Nuovo Parcheggio Stazione Multipiano", "parking", "Parcheggio Multipiano"),
    ("amenity", "parking", "Bologna Centrale P3", "parking", "Parcheggio P3"),
    ("amenity", "bus_station", "Autostazione di Bologna", "transport", "Autostazione (bus)"),
    ("highway", "bus_stop", "Stazione Centrale", "transport", "Bus · Stazione Centrale"),
    ("highway", "bus_stop", "Carracci Stazione AV", "transport", "Bus · Carracci Stazione AV"),
    ("building", None, "ExDynamo - la Velostazione di Bologna", "transport", "Velostazione Dynamo"),
    ("building", None, "Torre A", "landmark", None),
    ("building", None, "Torre B", "landmark", None),
    ("building", None, "Torre C", "landmark", None),
    ("building", None, "Porta Galliera", "landmark", None),
    ("amenity", "place_of_worship", "Chiesa del Sacro Cuore di Gesù", "landmark", "Chiesa del Sacro Cuore"),
    ("building", "hotel", "Zanhotel Europa", "landmark", None),
]


def r6(x: float) -> float:
    return round(x, 6)


def dist(a, b) -> float:
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * math.cos(lat), a[1] - b[1]) * 111_195


def ring_centroid(pts):
    """Baricentro d'area di un anello [(lon, lat)…]; None se degenere."""
    a = cx = cy = 0.0
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        c = x1 * y2 - x2 * y1
        a += c
        cx += (x1 + x2) * c
        cy += (y1 + y2) * c
    if abs(a) < 1e-14:
        return None, 0.0
    return (cx / (3 * a), cy / (3 * a)), abs(a) / 2


def line_mid(pts):
    """Punto a metà lunghezza di una polilinea."""
    seg = [dist(p, q) for p, q in zip(pts, pts[1:])]
    half = sum(seg) / 2
    for (p, q), s in zip(zip(pts, pts[1:]), seg):
        if half <= s and s > 0:
            t = half / s
            return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
        half -= s
    return pts[len(pts) // 2]


def label_point(e):
    if e["type"] == "node":
        return (e["lon"], e["lat"])
    if e["type"] == "way" and e.get("geometry"):
        pts = [(g["lon"], g["lat"]) for g in e["geometry"]]
        closed = len(pts) > 3 and pts[0] == pts[-1]
        if closed:
            c, _ = ring_centroid(pts[:-1])
            if c:
                return c
        return line_mid(pts)
    if e["type"] == "relation":
        # anello esterno più grande (le multipolygon OSM hanno la geometria dei membri)
        best = None
        for m in e.get("members", []):
            if m.get("type") == "way" and m.get("role") in ("outer", "") and m.get("geometry"):
                pts = [(g["lon"], g["lat"]) for g in m["geometry"]]
                if len(pts) > 3 and pts[0] == pts[-1]:
                    c, area = ring_centroid(pts[:-1])
                    if c and (best is None or area > best[1]):
                        best = (c, area)
        if best:
            return best[0]
        b = e.get("bounds")
        if b:
            return ((b["minlon"] + b["maxlon"]) / 2, (b["minlat"] + b["maxlat"]) / 2)
    return None


def app_levels(t):
    out = []
    for v in str(t.get("level", "")).split(";"):
        try:
            lv = OSM_TO_APP.get(int(float(v)))
        except ValueError:
            continue
        if lv and lv not in out:
            out.append(lv)
    return out


# Area della stazione: bbox di build_data.py (S, W, N, E) e margine attorno a banchine ed edifici
STATION_BBOX = (44.5045, 11.3365, 44.5085, 11.3515)
ENVELOPE_MARGIN_M = 14


def to_m(p):
    lat0 = math.radians(STATION[1])
    return ((p[0] - STATION[0]) * 111_195 * math.cos(lat0), (p[1] - STATION[1]) * 111_195)


def from_m(x, y):
    lat0 = math.radians(STATION[1])
    return (STATION[0] + x / (111_195 * math.cos(lat0)), STATION[1] + y / 111_195)


def convex_hull(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def station_area(els):
    """Edifici di stazione (building=train_station) e inviluppo dell'area: involucro convesso di banchine
    ferroviarie ed edifici di stazione OSM, allargato di ENVELOPE_MARGIN_M. È un confine visivo derivato,
    non un confine catastale o di proprietà."""
    s, w, n, e_ = STATION_BBOX
    inside = lambda p: s <= p[1] <= n and w <= p[0] <= e_
    buildings, pts = [], []
    for e in els:
        t = e.get("tags", {})
        is_station_building = t.get("building") == "train_station"
        is_platform = t.get("railway") == "platform" and app_levels(t) in ([], ["L0"])
        if not (is_station_building or is_platform):
            continue
        geoms = [e.get("geometry")] if e["type"] == "way" else [m.get("geometry") for m in e.get("members", []) if m.get("type") == "way"]
        coords = [(g["lon"], g["lat"]) for geom in geoms if geom for g in geom]
        if not coords or not all(inside(c) for c in coords):
            continue
        if is_station_building:
            buildings.append(f"{e['type']}/{e['id']}")
        pts += coords
    ring = []
    if pts:
        grown = []
        for p in pts:
            x, y = to_m(p)
            for k in range(12):
                a = 2 * math.pi * k / 12
                grown.append((x + ENVELOPE_MARGIN_M * math.cos(a), y + ENVELOPE_MARGIN_M * math.sin(a)))
        ring = [[r6(c) for c in from_m(*q)] for q in convex_hull(grown)]
        ring.append(ring[0])
    # tettoie (building=roof) con almeno metà dei vertici dentro l'inviluppo: pensiline della stazione
    roofs = []
    if ring:
        poly = [to_m(tuple(c)) for c in ring]

        def in_poly(q):
            x, y, c = q[0], q[1], False
            for i in range(len(poly) - 1):
                (x1, y1), (x2, y2) = poly[i], poly[i + 1]
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    c = not c
            return c

        for e in els:
            if e["type"] != "way" or e.get("tags", {}).get("building") != "roof" or not e.get("geometry"):
                continue
            g = [to_m((p["lon"], p["lat"])) for p in e["geometry"]]
            if sum(in_poly(q) for q in g) * 2 >= len(g):
                roofs.append(f"way/{e['id']}")
    return {
        "buildings": sorted(buildings),
        "roofs": sorted(roofs),
        "envelope": ring,
        "derivation": f"involucro convesso di banchine (railway=platform) ed edifici building=train_station OSM, margine {ENVELOPE_MARGIN_M} m",
        "existence": "secondary",
        "position": "approximate",
    }


def main():
    data = json.loads(SRC.read_text(encoding="utf-8"))
    els = data["elements"]
    landmarks, missing = [], []
    for key, val, name, kind, label in WANTED:
        cands = []
        for e in els:
            t = e.get("tags", {})
            if t.get("name") != name or key not in t or (val is not None and t[key] != val):
                continue
            p = label_point(e)
            if p:
                cands.append((dist(p, STATION), e, p))
        if not cands:
            missing.append(name)
            continue
        _, e, p = min(cands, key=lambda c: c[0])  # più elementi con lo stesso nome: il più vicino alla stazione
        t = e["tags"]
        lv = app_levels(t)
        # senza tag level (o con un livello che l'app non ha, es. 1 del Marconi Express) è un riferimento all'aperto
        outdoor = not lv
        if "L0" in lv:
            lv, outdoor = ["L0"], True  # es. P1 (0;−1;−2;−3): l'ingresso è in superficie, i piani del parcheggio non sono quelli della stazione
        landmarks.append(
            {
                "id": f"lm-{e['type']}-{e['id']}",
                "name": name,
                "label": label or name,
                "kind": kind,
                "levels": lv or ["L0"],
                "outdoor": outdoor,
                "coord": [r6(p[0]), r6(p[1])],
                "osm": f"{e['type']}/{e['id']}",
                "existence": "secondary",
                "position": "derived",
                "sources": ["osm"],
            }
        )
    OUT.write_text(
        json.dumps(
            {
                "generated": date.today().isoformat(),
                "osmBase": data.get("osm3s", {}).get("timestamp_osm_base", ""),
                "attribution": "© OpenStreetMap contributors (ODbL)",
                "landmarks": landmarks,
                "station": station_area(els),
            },
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf-8",
    )
    print(f"landmarks.json: {len(landmarks)} riferimenti")
    if missing:
        print("non trovati in OSM (saltati):", ", ".join(missing))


if __name__ == "__main__":
    main()
