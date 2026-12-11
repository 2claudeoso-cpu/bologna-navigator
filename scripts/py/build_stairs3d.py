"""Geometria 3D di scale fisse e scale mobili: tracciato, verso, larghezza e gradini.

Uso: python -I scripts/py/build_stairs3d.py   (dalla root del progetto; solo libreria standard)

Input:  data/sources/osm/overpass.json  (way highway=steps, anche conveying=*; poligoni room=stairs)
        data/processed/graph.json        (piano di ciascuna estremità, già dedotto da build_data.py)
Output: data/processed/stairs3d.json

Regole (CLAUDE.md), per ogni dato lo stato della sua origine:
- tracciato: la way OSM, orientata dal piano più basso al più alto → position=derived;
- larghezza:
  - tag OSM `width` → widthStatus=osm;
  - altrimenti misurata dentro la sagoma OSM `room=stairs` che contiene la rampa. Se nella stessa
    sagoma ci sono più rampe affiancate, ognuna prende la sua parte (taglio a metà strada) → derived;
  - altrimenti valore standard dichiarato → approximate;
- gradini: tag OSM `step_count` → osm; altrimenti calcolati dal dislivello con alzata 16 cm → approximate.
Si tengono solo le rampe della stazione: quelle che collegano piani diversi (sottopassaggi, Kiss&Ride,
hall e binari AV) e quelle sullo stesso piano con almeno un punto dentro il confine della stazione
(landmarks.json → station.envelope). Le rampine della città nel riquadro OSM (giardini, marciapiedi) restano fuori.
Il dislivello non è qui: lo calcola l'app dalle quote dei piani (graph.json → levels), con la loro fonte.
"""
from __future__ import annotations

import json
import math
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "sources" / "osm" / "overpass.json"
GRAPH = ROOT / "data" / "processed" / "graph.json"
LANDMARKS = ROOT / "data" / "processed" / "landmarks.json"  # confine della stazione (build_landmarks.py)
OUT = ROOT / "data" / "processed" / "stairs3d.json"

ORIGIN = (11.3425, 44.5063)
R = 6371008.8
DEFAULT_W = {"stairs": 2.4, "escalator": 1.6}  # m: rampa tipica / scala mobile con balaustre (gradino 1 m)
RISER_M = 0.16


def xy(lon: float, lat: float) -> tuple[float, float]:
    k = math.pi / 180
    return ((lon - ORIGIN[0]) * k * R * math.cos(ORIGIN[1] * k), (lat - ORIGIN[1]) * k * R)


def inside(p, poly) -> bool:
    x, y = p
    c = False
    for i in range(len(poly) - 1):
        (x1, y1), (x2, y2) = poly[i], poly[i + 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def ray_hit(p, d, poly) -> float:
    """Distanza dal punto p, in direzione d (unitaria), al bordo del poligono (inf se nessuno)."""
    best = math.inf
    for i in range(len(poly) - 1):
        a, b = poly[i], poly[i + 1]
        ex, ey = b[0] - a[0], b[1] - a[1]
        den = d[0] * ey - d[1] * ex
        if abs(den) < 1e-12:
            continue
        t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den
        u = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den
        if t > 1e-6 and -1e-9 <= u <= 1 + 1e-9:
            best = min(best, t)
    return best


def seg_dist(p, a, b) -> float:
    ex, ey = b[0] - a[0], b[1] - a[1]
    L2 = ex * ex + ey * ey or 1e-12
    t = max(0.0, min(1.0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L2))
    return math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ey)


def line_dist(p, line) -> float:
    return min(seg_dist(p, line[i], line[i + 1]) for i in range(len(line) - 1))


def stations(line, fracs=(0.3, 0.5, 0.7)):
    """Punti (e direzione) a frazioni della lunghezza della polilinea."""
    segs = [(line[i], line[i + 1], math.dist(line[i], line[i + 1])) for i in range(len(line) - 1)]
    total = sum(s[2] for s in segs) or 1e-9
    out = []
    for f in fracs:
        target, acc = f * total, 0.0
        for a, b, L in segs:
            if acc + L >= target and L > 0:
                t = (target - acc) / L
                out.append(((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])), ((b[0] - a[0]) / L, (b[1] - a[1]) / L)))
                break
            acc += L
    return out


def main() -> None:
    osm = json.loads(SRC.read_text(encoding="utf-8"))
    graph = json.loads(GRAPH.read_text(encoding="utf-8"))
    nodes = {n["id"]: n for n in graph["nodes"]}
    # piano delle estremità secondo il grafo (stessa logica di tutta l'app)
    ends: dict[str, list[tuple[str, tuple[float, float]]]] = {}
    for e in graph["edges"]:
        if e["type"] in ("stairs", "escalator") and e.get("osmWay"):
            a, b = nodes[e["from"]], nodes[e["to"]]
            ends.setdefault(e["osmWay"], []).extend([(a["level"], tuple(a["coord"])), (b["level"], tuple(b["coord"]))])
    order = {"AV": 0, "H": 1, "K": 2, "S": 3, "L0": 4}
    envelope = [xy(*c) for c in json.loads(LANDMARKS.read_text(encoding="utf-8"))["station"]["envelope"]]
    skipped_city = 0

    wells = []
    for el in osm["elements"]:
        t = el.get("tags", {})
        if el["type"] == "way" and t.get("room") == "stairs" and el.get("geometry"):
            wells.append({"osm": f"way/{el['id']}", "poly": [xy(g["lon"], g["lat"]) for g in el["geometry"]]})

    ways = []
    for el in osm["elements"]:
        t = el.get("tags", {})
        if el["type"] != "way" or t.get("highway") != "steps" or not el.get("geometry"):
            continue
        ways.append(
            {
                "el": el,
                "type": "escalator" if t.get("conveying") else "stairs",
                "ll": [(g["lon"], g["lat"]) for g in el["geometry"]],
                "xy": [xy(g["lon"], g["lat"]) for g in el["geometry"]],
            }
        )

    # rampe dentro ciascuna sagoma (per dividere la larghezza tra rampe affiancate)
    for w in ways:
        mids = stations(w["xy"], (0.5,))
        w["well"] = next((k for k, wl in enumerate(wells) if mids and inside(mids[0][0], wl["poly"])), None)

    items, stats = [], {"osm": 0, "derived": 0, "approximate": 0, "steps_osm": 0}
    for w in ways:
        el, t = w["el"], w["el"]["tags"]
        key = f"way/{el['id']}"
        lv = ends.get(key, [])
        levels = sorted({l for l, _ in lv}, key=lambda l: order[l])
        same_level = len(levels) < 2
        if same_level and not t.get("step_count"):
            continue  # pochi gradini sullo stesso piano senza conteggio: nulla di misurabile da disegnare
        if same_level and not any(inside(p, envelope) for p in w["xy"]):
            skipped_city += 1
            continue  # rampina della città, fuori dalla stazione
        ll, pts = list(w["ll"]), list(w["xy"])
        # orientamento: dal piano più basso al più alto (se noto), altrimenti secondo incline=up
        if not same_level:
            low = levels[0]
            low_pt = next(c for l, c in lv if l == low)
            if math.dist(xy(*ll[-1]), xy(*low_pt)) < math.dist(xy(*ll[0]), xy(*low_pt)):
                ll.reverse()
                pts.reverse()
        elif t.get("incline") == "down":
            ll.reverse()
            pts.reverse()

        # larghezza
        width, status, wsrc = None, "approximate", "valore standard (nessuna misura in OSM)"
        try:
            if t.get("width"):
                width, status, wsrc = float(t["width"].replace(",", ".").split()[0]), "osm", "tag OSM width"
        except ValueError:
            width = None
        if width is None and w["well"] is not None:
            poly = wells[w["well"]]["poly"]
            others = [o["xy"] for o in ways if o is not w and o["well"] == w["well"]]
            samples = []
            for p, d in stations(pts):
                n = (-d[1], d[0])
                left = ray_hit(p, n, poly)
                right = ray_hit(p, (-n[0], -n[1]), poly)
                for o in others:  # rampa affiancata: confine a metà strada
                    od = line_dist(p, o)
                    if od < 12:
                        # da che lato sta l'altra rampa?
                        q = min(((seg_dist(p, o[i], o[i + 1]), o[i], o[i + 1]) for i in range(len(o) - 1)))
                        cx, cy = (q[1][0] + q[2][0]) / 2 - p[0], (q[1][1] + q[2][1]) / 2 - p[1]
                        if cx * n[0] + cy * n[1] > 0:
                            left = min(left, od / 2)
                        else:
                            right = min(right, od / 2)
                if math.isfinite(left) and math.isfinite(right):
                    samples.append(2 * min(left, right))
            if samples:
                samples.sort()
                wv = samples[len(samples) // 2]
                if 0.8 <= wv <= 9:
                    width, status, wsrc = round(wv, 1), "derived", f"misurata nella sagoma OSM room=stairs {wells[w['well']]['osm']}"
        if width is None:
            width = DEFAULT_W[w["type"]]
        stats[status] += 1

        sc = t.get("step_count")
        step_count = int(sc) if sc and sc.isdigit() else None
        if step_count:
            stats["steps_osm"] += 1
        items.append(
            {
                "id": f"s3d-{el['id']}",
                "osm": key,
                "type": w["type"],
                "levels": levels if not same_level else levels or ["L0"],
                "sameLevel": same_level,
                "coords": [[round(a, 7), round(b, 7)] for a, b in ll],
                "width": round(width, 2),
                "widthStatus": status,
                "widthSource": wsrc,
                "stepCount": step_count,
                "stepSource": "tag OSM step_count" if step_count else f"calcolati dal dislivello (alzata {int(RISER_M * 100)} cm)",
                "handrail": t.get("handrail"),
                "existence": "secondary",
                "position": "derived",
                "sources": ["osm"],
            }
        )

    OUT.write_text(
        json.dumps(
            {
                "generated": date.today().isoformat(),
                "attribution": "© OpenStreetMap contributors, ODbL 1.0",
                "riserM": RISER_M,
                "defaults": DEFAULT_W,
                "items": items,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"{len(items)} rampe -> {OUT.relative_to(ROOT)}  larghezza: {stats}  escluse (citta'): {skipped_city}")


if __name__ == "__main__":
    main()
