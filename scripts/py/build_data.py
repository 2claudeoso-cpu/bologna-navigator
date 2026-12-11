"""Costruisce i dati dell'app da OSM + fatti ufficiali (data/sources/notes.md).

Uso: python -I scripts/py/build_data.py   (dalla root del progetto; oppure `npm run build-data`)

Input:  data/sources/osm/overpass.json
Output: data/processed/levels/{L0,S,K,H,AV}.geojson
        data/processed/graph.json     grafo di navigazione (nodi/archi, costi in secondi)
        data/processed/pois.json      punti di interesse
        data/processed/assets.json    ascensori e scale mobili (stato live: "unknown" finché non c'è una fonte)
        data/processed/build-report.json

Regole (CLAUDE.md): nessuna posizione inventata. La geometria viene solo da OSM (position=derived).
Gli elementi noti solo da fonti ufficiali senza posizione hanno geometry=null.
Ogni scelta euristica è marcata nel campo `derivation` dell'elemento.
"""
from __future__ import annotations

import json
import math
from collections import defaultdict
from datetime import date
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, shape, mapping
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "sources" / "osm" / "overpass.json"
OUT = ROOT / "data" / "processed"
TODAY = date.today().isoformat()

# --------------------------------------------------------------------------- parametri
# Area della stazione (più stretta della bbox Overpass): esclude Autostazione e quartieri.
BBOX = (44.5045, 11.3365, 44.5085, 11.3515)  # S, W, N, E
LAT0, LON0 = 44.5063, 11.3425
R = 6371008.8

# Livelli: OSM level -> livello app. Quote nominali (m). S: NESSUNA fonte, valore approssimato.
OSM_TO_APP = {0: "L0", -1: "S", -2: "K", -3: "H", -4: "AV"}
LEVEL_Z = {"L0": 0.0, "S": -5.0, "K": -7.0, "H": -15.0, "AV": -23.0}
LEVEL_META = {
    "L0": {"name": "Piano binari", "z": 0.0, "zSource": "riferimento"},
    "S": {"name": "Sottopassaggi", "z": -5.0, "zSource": "approssimata: nessuna fonte dichiara la quota"},
    "K": {"name": "Kiss&Ride", "z": -7.0, "zSource": "FS Italiane, pagina Bologna Centrale AV"},
    "H": {"name": "Hall AV", "z": -15.0, "zSource": "FS Italiane, pagina Bologna Centrale AV"},
    "AV": {"name": "Binari AV", "z": -23.0, "zSource": "FS Italiane, pagina Bologna Centrale AV (circa)"},
}

# Costi (secondi). Documentati in docs/grafo.md.
WALK_MPS = 1.25          # passo medio in stazione
RAMP_MPS = 1.0
STAIRS_MPS = 0.6         # velocità orizzontale su scale fisse
STAIRS_S_PER_M_UP = 2.0  # penalità per metro di dislivello
ESCALATOR_MPS = 0.5      # velocità lungo la scala mobile, stando fermi
ESCALATOR_BOARD_S = 5.0
ELEVATOR_WAIT_S = 30.0
ELEVATOR_S_PER_M = 1.5
POI_LINK_MAX_M = 40.0

SRC_OSM = {"id": "osm", "label": "OpenStreetMap (ODbL)", "url": "https://www.openstreetmap.org", "accessed": "2026-12-11"}
SRC_RFI = {"id": "rfi-boc", "label": "RFI – Bologna Centrale", "url": "https://www.rfi.it/it/stazioni/bologna-centrale.html", "accessed": "2026-12-11"}
SRC_RFI_AV = {"id": "rfi-boc-av", "label": "RFI – Bologna Centrale AV", "url": "https://www.rfi.it/it/stazioni/bologna-centrale-av.html", "accessed": "2026-12-11"}
SRC_FS = {"id": "fs-av", "label": "FS Italiane – Bologna Centrale AV", "url": "https://www.fsitaliane.it/it/innovazione/tecnologie-per-i-trasporti/le-principali-stazioni-av/bologna-centrale-av.html", "accessed": "2026-12-11"}
SRC_GS = {"id": "gs-pt", "label": "Grandi Stazioni – planimetria Piano Terra (ART 106)", "url": "https://www.grandistazioni.it/content/dam/gs_rail/allegati/grandistazioni_2014/ART106_BOC_PT.pdf", "accessed": "2026-12-11"}
SOURCES = [SRC_OSM, SRC_RFI, SRC_RFI_AV, SRC_FS, SRC_GS]


def to_m(lon, lat):
    return (math.radians(lon - LON0) * R * math.cos(math.radians(LAT0)), math.radians(lat - LAT0) * R)


def dist_ll(a, b):
    ax, ay = to_m(*a)
    bx, by = to_m(*b)
    return math.hypot(ax - bx, ay - by)


def r6(x):
    return round(x, 7)


def parse_levels(v):
    out = []
    for p in str(v).split(";"):
        try:
            out.append(int(float(p)))
        except ValueError:
            pass
    return out


def in_bbox(coords):
    s, w, n, e = BBOX
    return any(s <= lat <= n and w <= lon <= e for lon, lat in coords)


def elem_levels(t):
    """Restituisce (lista livelli OSM, origine)."""
    if "level" in t:
        lv = parse_levels(t["level"])
        if lv:
            return lv, "osm:level"
    if t.get("tunnel") == "yes" or "layer" in t:
        try:
            layer = int(t.get("layer", "0"))
        except ValueError:
            layer = 0
        if layer < 0:
            return [layer], "osm:layer (level mancante)"
    return [0], "default 0 (level mancante, superficie)"


# --------------------------------------------------------------------------- caricamento
data = json.loads(SRC.read_text(encoding="utf-8"))
ELS = data["elements"]
NODES = {}   # id -> (lon, lat, tags)
for e in ELS:
    if e["type"] == "node":
        NODES[e["id"]] = (e["lon"], e["lat"], e.get("tags", {}))
WAYS = []
for e in ELS:
    if e["type"] == "way" and e.get("geometry"):
        coords = [(p["lon"], p["lat"]) for p in e["geometry"] if p]
        for nid, (lon, lat) in zip(e["nodes"], coords):
            NODES.setdefault(nid, (lon, lat, {}))
        WAYS.append({"id": e["id"], "nodes": e["nodes"], "coords": coords, "tags": e.get("tags", {})})

# Multipoligoni (es. la hall AV a -3 è una relation indoor=corridor): ricompongo gli anelli dai membri.
from shapely.ops import linemerge, polygonize

MULTIPOLYS = []  # (Polygon, tags, "relation/<id>")
for e in ELS:
    if e["type"] != "relation" or e.get("tags", {}).get("type") != "multipolygon":
        continue
    outers, inners = [], []
    for m in e.get("members", []):
        if m.get("type") == "way" and m.get("geometry"):
            cs = [(p["lon"], p["lat"]) for p in m["geometry"] if p]
            if len(cs) >= 2:
                (inners if m.get("role") == "inner" else outers).append(LineString(cs))
    if not outers:
        continue
    outer_polys = list(polygonize(linemerge(outers)))
    inner_polys = list(polygonize(linemerge(inners))) if inners else []
    for op in outer_polys:
        holes = [ip for ip in inner_polys if op.contains(ip)]
        poly = op.difference(unary_union(holes)) if holes else op
        for g in (poly.geoms if poly.geom_type == "MultiPolygon" else [poly]):
            MULTIPOLYS.append((g, e["tags"], f"relation/{e['id']}"))

report = {"generated": TODAY, "osmBase": data.get("osm3s", {}).get("timestamp_osm_base"), "warnings": [], "stats": {}}
warn = report["warnings"].append

# --------------------------------------------------------------------------- grafo
ROUTE_HW = {"footway", "corridor", "pedestrian", "steps", "path", "platform"}
nodes: dict[str, dict] = {}
edges: list[dict] = []
edge_ids = set()


def node_id(osm, app_level):
    return f"n{osm}@{app_level}"


def ensure_node(osm, app_level, extra=None):
    nid = node_id(osm, app_level)
    if nid not in nodes:
        lon, lat, _ = NODES[osm]
        nodes[nid] = {"id": nid, "level": app_level, "coord": [r6(lon), r6(lat)], "osm": f"node/{osm}"}
    if extra:
        nodes[nid].update(extra)
    return nid


def add_edge(a, b, etype, length, cost, accessible, oneway=False, **kw):
    if a == b:
        return None
    eid = kw.pop("eid", None) or f"e-{etype}-{a}-{b}"
    if eid in edge_ids:
        return None
    edge_ids.add(eid)
    e = {"id": eid, "from": a, "to": b, "type": etype, "accessible": accessible, "oneway": oneway,
         "lengthM": round(length, 1), "costS": max(round(cost, 1), 0.1)}  # costo minimo: archi tra punti coincidenti
    e.update(kw)
    edges.append(e)
    return e


def routable(t):
    if t.get("area") == "yes" or t.get("foot") == "no":
        return False
    if t.get("highway") in ROUTE_HW:
        return t.get("access") not in ("no", "private") or t.get("foot") in ("yes", "designated")
    # strada del Kiss&Ride (-2): percorribile a piedi solo dove OSM indica foot=yes o marciapiede
    if t.get("highway") == "service" and (t.get("foot") in ("yes", "designated") or t.get("sidewalk") in ("yes", "both", "left", "right")):
        return True
    return False


route_ways = [w for w in WAYS if routable(w["tags"]) and in_bbox(w["coords"])]
ped_areas = [w for w in WAYS if w["tags"].get("highway") in ("pedestrian", "footway") and w["tags"].get("area") == "yes" and in_bbox(w["coords"])]

# 1) livello di ogni nodo usato da vie orizzontali
node_levels = defaultdict(set)
horiz, vert = [], []
for w in route_ways:
    lv, how = elem_levels(w["tags"])
    w["osmLevels"], w["levelHow"] = lv, how
    if w["tags"].get("highway") == "steps" or len(lv) > 1:
        vert.append(w)
    else:
        horiz.append(w)
        for n in w["nodes"]:
            node_levels[n].add(lv[0])

# 2) vie orizzontali
for w in horiz:
    t = w["tags"]
    lvl = OSM_TO_APP.get(w["osmLevels"][0])
    if lvl is None:
        continue  # es. livello 1 (Marconi Express): fuori dall'ambito della stazione
    acc = t.get("wheelchair") != "no"
    ramp = t.get("incline") not in (None, "0", "0%") and t.get("highway") != "steps"
    for i in range(len(w["nodes"]) - 1):
        a, b = w["nodes"][i], w["nodes"][i + 1]
        L = dist_ll(w["coords"][i], w["coords"][i + 1])
        add_edge(ensure_node(a, lvl), ensure_node(b, lvl), "ramp" if ramp else "walk", L, L / (RAMP_MPS if ramp else WALK_MPS), acc,
                 osmWay=f"way/{w['id']}", eid=f"e-w{w['id']}-{i}", levelHow=w["levelHow"])


# 3) scale e scale mobili tra livelli
def endpoint_level(n, candidates):
    common = node_levels.get(n, set()) & set(candidates)
    return next(iter(common)) if len(common) == 1 else None


assets = []
for w in vert:
    t = w["tags"]
    lv = w["osmLevels"]
    a, b = w["nodes"][0], w["nodes"][-1]
    L = sum(dist_ll(w["coords"][i], w["coords"][i + 1]) for i in range(len(w["coords"]) - 1))
    if len(lv) == 1:  # scala sullo stesso livello (pochi gradini)
        la = lb = lv[0]
        how = "stesso livello"
    else:
        la, lb = endpoint_level(a, lv), endpoint_level(b, lv)
        how = "livello dei nodi di estremità"
        if la is None or lb is None or la == lb:
            hi, lo = max(lv), min(lv)
            inc = t.get("incline")
            if inc == "up":
                la, lb = lo, hi
            elif inc == "down":
                la, lb = hi, lo
            else:
                la, lb = (hi, lo) if la == hi or lb == lo else (lo, hi)
            how = f"dedotto da incline={inc}"
    A, B = OSM_TO_APP.get(la), OSM_TO_APP.get(lb)
    if A is None or B is None:
        continue
    na, nb = ensure_node(a, A), ensure_node(b, B)
    dz = abs(LEVEL_Z[A] - LEVEL_Z[B])
    conv = t.get("conveying")
    if conv in ("forward", "backward", "reversible", "yes"):
        frm, to = (na, nb) if conv in ("forward", "yes", "reversible") else (nb, na)
        aid = f"esc-w{w['id']}"
        add_edge(frm, to, "escalator", L, ESCALATOR_BOARD_S + L / ESCALATOR_MPS, False, oneway=conv != "reversible",
                 osmWay=f"way/{w['id']}", assetId=aid, eid=f"e-{aid}", levelHow=how)
        assets.append({"id": aid, "type": "escalator", "name": None, "levels": sorted({A, B}, key=lambda x: -LEVEL_Z[x]),
                       "from": A if frm == na else B, "to": B if frm == na else A,
                       "coord": [r6(sum(c[0] for c in w["coords"]) / len(w["coords"])), r6(sum(c[1] for c in w["coords"]) / len(w["coords"]))],
                       "osm": f"way/{w['id']}", "existence": "secondary", "position": "derived", "sources": ["osm"],
                       "derivation": how, "status": "unknown", "statusSource": None, "statusUpdatedAt": None})
    else:
        cost = L / STAIRS_MPS + dz * STAIRS_S_PER_M_UP
        add_edge(na, nb, "stairs", L, cost, False, osmWay=f"way/{w['id']}", eid=f"e-st{w['id']}", levelHow=how)

# 4) ascensori (nodo OSM con più livelli -> un nodo grafo per livello)
for osm, (lon, lat, t) in list(NODES.items()):
    if t.get("highway") != "elevator" or not in_bbox([(lon, lat)]):
        continue
    lv = [l for l in parse_levels(t.get("level", "")) if l in OSM_TO_APP]
    if len(lv) < 2:
        warn(f"ascensore node/{osm} senza almeno due livelli: {t.get('level')}")
        continue
    aid = f"elev-n{osm}"
    apps = [OSM_TO_APP[l] for l in sorted(lv, reverse=True)]
    ids = [ensure_node(osm, a, {"landmark": "ascensore", "assetId": aid}) for a in apps]
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            dz = abs(LEVEL_Z[apps[i]] - LEVEL_Z[apps[j]])
            add_edge(ids[i], ids[j], "elevator", 0.0, ELEVATOR_WAIT_S + dz * ELEVATOR_S_PER_M, t.get("wheelchair") != "no",
                     assetId=aid, osmNode=f"node/{osm}", eid=f"e-{aid}-{apps[i]}-{apps[j]}")
    assets.append({"id": aid, "type": "elevator", "name": None, "levels": apps, "coord": [r6(lon), r6(lat)], "osm": f"node/{osm}",
                   "existence": "secondary", "position": "derived", "sources": ["osm"], "derivation": "nodo OSM highway=elevator",
                   "status": "unknown", "statusSource": None, "statusUpdatedAt": None})
# ascensori referenziati dalle vie a un livello non elencato nel tag: segnalo
for w in horiz:
    for n in w["nodes"]:
        t = NODES[n][2]
        if t.get("highway") == "elevator":
            lv = parse_levels(t.get("level", ""))
            if w["osmLevels"][0] not in lv:
                warn(f"via way/{w['id']} (level {w['osmLevels'][0]}) tocca ascensore node/{n} con level={t.get('level')}")


# 5) aree pedonali, banchine e locali: archi "a vista" tra i nodi del grafo che stanno sul bordo/dentro
def poly_m(poly: Polygon) -> Polygon:
    return Polygon([to_m(*c) for c in poly.exterior.coords], [[to_m(*c) for c in r.coords] for r in poly.interiors])


def visibility_links(poly: Polygon, level: str, tag: str, extra_nodes=(), buffer_m=0.5, approximate=False, poly_in_m=False, max_len=None):
    pm = (poly if poly_in_m else poly_m(poly)).buffer(buffer_m)
    cand = [nid for nid, n in nodes.items() if n["level"] == level and pm.contains(Point(to_m(*n["coord"])))]
    cand += [x for x in extra_nodes if x not in cand]
    made = 0
    for i in range(len(cand)):
        for j in range(i + 1, len(cand)):
            pa, pb = to_m(*nodes[cand[i]]["coord"]), to_m(*nodes[cand[j]]["coord"])
            seg = LineString([pa, pb])
            if seg.length < 0.5 or (max_len and seg.length > max_len) or not pm.contains(seg):
                continue
            kw = {"approximate": True} if approximate else {}
            if add_edge(cand[i], cand[j], "walk", seg.length, seg.length / WALK_MPS, True, synthetic=tag,
                        eid=f"e-vis-{cand[i]}-{cand[j]}", **kw):
                made += 1
    return made


report["stats"]["visibilityEdgesPedAreas"] = sum(
    visibility_links(Polygon(w["coords"]), OSM_TO_APP.get(elem_levels(w["tags"])[0][0], "L0"), f"area way/{w['id']}")
    for w in ped_areas if len(w["coords"]) >= 4)

# Aree interne percorribili: indoor=corridor/area/yes su un solo livello (non room/column/wall).
# Molti ascensori e scale della hall AV toccano solo queste aree, senza vie lineari.
def walkable_area(t):
    lv, how = elem_levels(t)
    return (t.get("indoor") in ("corridor", "area", "yes") and "name" not in t and len(lv) == 1
            and how == "osm:level" and lv[0] in OSM_TO_APP)


walk_indoor = [(Polygon(w["coords"]), w["tags"], f"way/{w['id']}") for w in WAYS
               if walkable_area(w["tags"]) and in_bbox(w["coords"]) and len(w["coords"]) >= 4 and w["coords"][0] == w["coords"][-1]]
walk_indoor += [(p, t, ref) for p, t, ref in MULTIPOLYS if walkable_area(t) and in_bbox(list(p.exterior.coords))]
report["stats"]["walkableIndoorAreas"] = len(walk_indoor)
report["stats"]["visibilityEdgesIndoorAreas"] = sum(
    visibility_links(p, OSM_TO_APP[elem_levels(t)[0][0]], f"area indoor {ref}", buffer_m=1.0) for p, t, ref in walk_indoor)

# --------------------------------------------------------------------------- banchine e binari
CANON_MAIN = [str(i) for i in range(1, 12)]


def split_refs(ref: str):
    """'16;17' -> ['16','17']; '6/7 Ovest' -> ['6 Ovest','7 Ovest']; '1/2 Est' -> ['1 Est','2 Est']."""
    ref = ref.strip()
    suffix = ""
    for s in (" Ovest", " Est"):
        if ref.endswith(s):
            suffix, ref = s, ref[: -len(s)]
    parts = [p.strip() for p in ref.replace(";", "/").split("/") if p.strip()]
    return [p + suffix for p in parts]


def plat_id(name):
    n = name.replace(" Ovest", "w").replace(" Est", "e")
    return f"plat-{n}"


RFI_LIFT = {"2", "3", "4", "6", "7", "8", "9", "10", "11", "16", "17", "18", "19"}
RFI_STEPFREE = {"1", "1 Est", "1 Ovest", "2 Est", "2 Ovest", "3 Est", "3 Ovest", "4 Est", "4 Ovest", "5 Ovest", "6 Ovest", "7 Ovest"}
OFFICIAL_TRACKS = set(CANON_MAIN) - {"5"} | {f"{i} Ovest" for i in range(1, 8)} | {f"{i} Est" for i in range(1, 5)} | {"16", "17", "18", "19"}

platform_polys = {}   # nome binario -> (Polygon lonlat, app level, osm id)
for w in WAYS:
    t = w["tags"]
    if t.get("railway") != "platform" or "ref" not in t or not in_bbox(w["coords"]) or len(w["coords"]) < 4:
        continue
    if w["coords"][0] != w["coords"][-1]:
        warn(f"banchina way/{w['id']} ref={t['ref']} non è un poligono chiuso")
        continue
    lvl = OSM_TO_APP.get(elem_levels(t)[0][0], "L0")
    for name in split_refs(t["ref"]):
        platform_polys[name] = (Polygon(w["coords"]), lvl, w["id"], t["ref"])

pois = []
level_feats = defaultdict(list)

for name, (poly, lvl, wid, ref) in sorted(platform_polys.items()):
    pid = plat_id(name)
    rp = poly.representative_point()
    nid = f"{pid}@{lvl}"
    nodes[nid] = {"id": nid, "level": lvl, "coord": [r6(rp.x), r6(rp.y)], "poi": pid, "landmark": f"binario {name}",
                  "synthetic": f"punto rappresentativo della banchina way/{wid}"}
    # buffer 3 m: alcuni ascensori OSM cadono sul bordo, o appena fuori, del poligono della banchina
    linked = visibility_links(poly, lvl, f"banchina way/{wid}", extra_nodes=[nid], buffer_m=3.0)
    shared = [n for n, (_, _, _, r) in platform_polys.items() if r == ref]
    info = {"ref": ref}
    if linked == 0:
        # Banchine di testa (Ovest/Est): OSM non ha vie che entrano nel poligono. Collego il punto
        # della banchina ai 3 nodi L0 più vicini entro 25 m dal bordo. Arco sintetico, dichiarato.
        pm = Polygon([to_m(*c) for c in poly.exterior.coords])
        near = sorted(((pm.distance(Point(to_m(*n["coord"]))), k) for k, n in nodes.items()
                       if n["level"] == lvl and not n.get("poi") and k != nid), key=lambda x: x[0])[:3]
        for dd, k in near:
            if dd <= 25:
                L = dist_ll(nodes[nid]["coord"], nodes[k]["coord"])
                if add_edge(nid, k, "walk", L, L / WALK_MPS, True, synthetic=f"accesso banchina per prossimità ({dd:.0f} m dal bordo)",
                            eid=f"e-prox-{nid}-{k}"):
                    linked += 1
        if linked:
            info["accessDerivation"] = "nessuna via OSM sulla banchina: accesso dedotto per prossimità (da verificare)"
    if lvl == "AV":
        info["hallNote"] = "Il tratto centrale della hall AV (−15 m) non è mappato su OSM: il percorso lo attraversa con archi approssimati."
    if len(shared) > 1:
        info["sharedWith"] = [s for s in shared if s != name]
    access = []
    if name in RFI_LIFT:
        access.append("ascensore")
    if name in RFI_STEPFREE:
        access.append("in piano o rampa")
    info["rfiAccess"] = access
    off = name in OFFICIAL_TRACKS
    pois.append({"id": pid, "name": f"Binario {name}", "category": "platform", "level": lvl, "geometry": {"type": "Point", "coordinates": nodes[nid]["coord"]},
                 "nodeId": nid, "info": info, "sources": ["osm"] + (["rfi-boc-av", "fs-av"] if lvl == "AV" else ["rfi-boc"]) + (["gs-pt"] if name in {"3", "4", "6", "7", "8", "9", "10", "11"} else []),
                 "existence": "official" if off else "secondary", "position": "derived", "updatedAt": TODAY,
                 "osm": f"way/{wid}"})
    if linked == 0:
        warn(f"banchina {name} (way/{wid}) senza collegamenti al grafo")
    level_feats[lvl].append({"type": "Feature", "properties": {"id": f"area-{pid}", "kind": "platform", "name": f"Binario {name}", "ref": ref,
                                                                 "existence": "official" if off else "secondary", "position": "derived", "sources": ["osm"], "osm": f"way/{wid}"},
                             "geometry": mapping(poly)})

# binari ufficiali senza geometria OSM
for name in sorted(OFFICIAL_TRACKS - set(platform_polys)):
    pid = plat_id(name)
    pois.append({"id": pid, "name": f"Binario {name}", "category": "platform", "level": "L0", "geometry": None, "nodeId": None,
                 "info": {"note": "Esistenza confermata da RFI (elenco binari con ascensore) ma nessuna banchina con questo numero su OSM né sulla planimetria GS: posizione da rilevare.",
                          "rfiAccess": ["ascensore"] if name in RFI_LIFT else []},
                 "sources": ["rfi-boc"], "existence": "official", "position": "approximate", "updatedAt": TODAY})
    warn(f"binario {name}: ufficiale ma senza geometria (geometry=null)")

# --------------------------------------------------------------------------- hall AV: tratto non mappato
# OSM mappa come area percorribile solo la parte ovest della hall (-3). Ascensori e scale mobili centrali
# arrivano a -3 senza corridoi. FS: la hall a -15 m sta nel camerone sopra i binari AV.
# Inviluppo APPROSSIMATO = involucro convesso delle banchine AV + 6 m. Archi marcati approximate=True.
av_polys = [poly_m(p) for p, lvl, wid, _ in {v[2]: v for v in platform_polys.values() if v[1] == "AV"}.values()]
if av_polys:
    hull = unary_union(av_polys).convex_hull
    rect = list(hull.minimum_rotated_rectangle.exterior.coords)
    sides = sorted(math.dist(rect[i], rect[i + 1]) for i in range(4))
    # FS: camerone largo circa 56 m. Allargo l'involucro delle banchine fino a quella larghezza (minimo 6 m per lato).
    pad = max(6.0, (56.0 - sides[0]) / 2)
    report["stats"]["avHull"] = {"lengthM": round(sides[-1], 1), "widthM": round(sides[0], 1), "padM": round(pad, 1)}
    env_m = hull.buffer(pad)
    made = visibility_links(env_m, "H", "inviluppo approssimato hall AV (banchine AV + 6 m)", buffer_m=0.0, approximate=True, poly_in_m=True)
    report["stats"]["approxHallEdges"] = made
    # K (-7 m): anche qui gli sbarchi di scale e ascensori non hanno corridoi OSM. Collego solo sbarchi vicini
    # (<= 25 m, stesso atrio presumibile) dentro lo stesso inviluppo, per non far camminare sulla strada del Kiss&Ride.
    report["stats"]["approxKissRideEdges"] = visibility_links(env_m, "K", "sbarchi vicini nel camerone AV (approssimato)", buffer_m=0.0,
                                                              approximate=True, poly_in_m=True, max_len=25.0)
    inv = lambda x, y: (LON0 + math.degrees(x / (R * math.cos(math.radians(LAT0)))), LAT0 + math.degrees(y / R))
    env_ll = Polygon([inv(x, y) for x, y in env_m.exterior.coords])
    level_feats["H"].append({"type": "Feature", "properties": {"id": "area-hall-av-approx", "kind": "hall-envelope", "name": "Hall AV (ingombro approssimato)",
                                                               "existence": "official", "position": "approximate", "sources": ["fs-av", "osm"],
                                                               "derivation": f"involucro convesso delle banchine AV OSM allargato di {pad:.1f} m per lato (larghezza camerone FS ≈ 56 m)"},
                             "geometry": mapping(env_ll)})
else:
    warn("nessuna banchina AV: inviluppo hall non calcolato")

# --------------------------------------------------------------------------- nomi ascensori dalla planimetria GS
# GS: n.1 isola 10/11, n.2 isola 8/9, n.3 isola 6/7, n.4 isola 4/3, n.5 nel fabbricato viaggiatori.
GS_LIFTS = {"n.1": {"10", "11"}, "n.2": {"8", "9"}, "n.3": {"6", "7"}, "n.4": {"3", "4"}}
for a in assets:
    if a["type"] != "elevator":
        continue
    p = Point(a["coord"])
    inside = {n for n, (poly, lvl, _, _) in platform_polys.items() if lvl == "L0" and poly.buffer(0.00003).contains(p)}
    for gs, tracks in GS_LIFTS.items():
        if inside & tracks:
            a["name"] = f"Ascensore {gs} (binari {'/'.join(sorted(tracks, key=int, reverse=True))})"
            a["existence"] = "official"
            a["sources"] = ["osm", "gs-pt", "rfi-boc"]
            a["derivation"] += f"; dentro la banchina {sorted(inside)} → numerazione GS {gs}"
    if a["levels"][:2] == ["L0", "S"] and not inside:
        a.setdefault("candidates", []).append("n.5?")

# n.5: unico ascensore L0-S dentro il fabbricato viaggiatori (a sud del binario 1)
p1 = platform_polys.get("1")
if p1:
    c1 = p1[0].centroid
    south = [a for a in assets if a["type"] == "elevator" and a["levels"] == ["L0", "S"] and not a["name"]
             and a["coord"][1] < c1.y]
    if len(south) == 1:
        south[0]["name"] = "Ascensore n.5 (fabbricato viaggiatori)"
        south[0]["existence"] = "official"
        south[0]["sources"] = ["osm", "gs-pt"]
        south[0]["derivation"] += "; unico ascensore L0-S, fuori dalle banchine, a sud del baricentro della banchina 1 → n.5 GS"
    else:
        warn(f"n.5 GS: {len(south)} candidati, nessun nome assegnato")
for a in assets:
    a.pop("candidates", None)
    if a["type"] == "elevator" and a["name"] is None:
        a["name"] = "Ascensore " + "–".join(a["levels"])
    if a["type"] == "escalator" and a["name"] is None:
        a["name"] = f"Scala mobile {a['from']}→{a['to']}"
    if a["type"] == "elevator" and "AV" in a["levels"]:
        a["sources"] = a["sources"] + ["rfi-boc-av"]
        a["note"] = "RFI AV conferma un percorso con ascensore fino ai binari 16–19, non i singoli impianti."

# --------------------------------------------------------------------------- POI dai servizi OSM
CAT = [
    (lambda t: t.get("amenity") == "toilets", "toilets"),
    (lambda t: t.get("shop") == "ticket" or t.get("amenity") == "ticket_office" or t.get("railway") == "ticket_office", "tickets"),
    (lambda t: t.get("vending") == "public_transport_tickets", "ticket_machine"),
    (lambda t: t.get("amenity") in ("cafe", "bar"), "cafe"),
    (lambda t: t.get("amenity") in ("restaurant", "fast_food") or t.get("shop") in ("pastry", "confectionery", "bakery"), "food"),
    (lambda t: t.get("amenity") == "pharmacy", "pharmacy"),
    (lambda t: t.get("amenity") in ("luggage_locker", "left_luggage"), "luggage"),
    (lambda t: t.get("amenity") == "taxi", "taxi"),
    (lambda t: t.get("amenity") == "parking", "parking"),
    (lambda t: t.get("amenity") == "atm", "atm"),
    (lambda t: t.get("amenity") == "bureau_de_change", "money"),
    (lambda t: t.get("shop") in ("kiosk", "newsagent", "books"), "newsstand"),
    (lambda t: t.get("shop") in ("supermarket", "convenience"), "market"),
    (lambda t: t.get("shop") == "tobacco", "tobacco"),
    (lambda t: "Freccia" in t.get("name", ""), "lounge"),
    (lambda t: "shop" in t, "shop"),
]
STATION_BOX = (44.5050, 11.3385, 44.5080, 11.3500)


def in_station(lon, lat):
    s, w, n, e = STATION_BOX
    return s <= lat <= n and w <= lon <= e


def nearest_node(coord, level, max_m=POI_LINK_MAX_M):
    best, bd = None, max_m
    for nid, n in nodes.items():
        if n["level"] != level or n.get("poi"):
            continue
        d = dist_ll(coord, n["coord"])
        if d < bd:
            best, bd = nid, d
    return best, bd


def add_poi_from_osm(osm_ref, t, coord, cat, poly=None):
    lv, how = elem_levels(t)
    lvl = OSM_TO_APP.get(lv[0])
    if lvl is None:
        return
    pid = f"poi-{osm_ref.replace('/', '-')}"
    name = t.get("name") or {"toilets": "Servizi igienici", "taxi": "Taxi", "atm": "Bancomat", "parking": "Parcheggio",
                              "tickets": "Biglietteria", "newsstand": "Edicola", "luggage": "Deposito bagagli"}.get(cat, cat)
    info = {k: t[k] for k in ("opening_hours", "wheelchair", "operator", "brand", "website", "phone") if k in t}
    near, d = nearest_node(coord, lvl)
    approx = False
    if not near:
        near, d = nearest_node(coord, lvl, max_m=2 * POI_LINK_MAX_M)
        approx = near is not None
    if not near:
        warn(f"POI {pid} ({name}) escluso: nessun nodo del grafo entro {2 * POI_LINK_MAX_M:.0f} m al livello {lvl}")
        report.setdefault("excludedPois", []).append({"id": pid, "name": name, "level": lvl, "osm": osm_ref})
        return
    pnode = f"{pid}@{lvl}"
    nodes[pnode] = {"id": pnode, "level": lvl, "coord": [r6(coord[0]), r6(coord[1])], "poi": pid, "synthetic": "posizione POI OSM"}
    kw = {"approximate": True} if approx else {}
    add_edge(pnode, near, "walk", d, d / WALK_MPS, True, synthetic="collegamento POI", eid=f"e-poi-{pid}", **kw)
    if approx:
        info["linkNote"] = f"collegato al percorso più vicino a {d:.0f} m: tratto finale approssimato"
    if how != "osm:level":
        info["levelNote"] = how
    pois.append({"id": pid, "name": name, "category": cat, "level": lvl,
                 "geometry": {"type": "Point", "coordinates": [r6(coord[0]), r6(coord[1])]}, "nodeId": pnode, "info": info,
                 "sources": ["osm"], "existence": "secondary", "position": "derived", "updatedAt": TODAY, "osm": osm_ref})
    if poly is not None:
        level_feats[lvl].append({"type": "Feature", "properties": {"id": f"area-{pid}", "kind": "room", "name": name, "category": cat,
                                                                     "existence": "secondary", "position": "derived", "sources": ["osm"], "osm": osm_ref},
                                 "geometry": mapping(poly)})


seen_poi = set()
for e in ELS:
    t = e.get("tags", {})
    cat = next((c for f, c in CAT if f(t)), None)
    if cat is None:
        continue
    if e["type"] == "node":
        coord, poly = (e["lon"], e["lat"]), None
    elif e["type"] == "way" and e.get("geometry"):
        cs = [(p["lon"], p["lat"]) for p in e["geometry"] if p]
        if len(cs) >= 4 and cs[0] == cs[-1]:
            poly = Polygon(cs)
            c = poly.representative_point()
            coord = (c.x, c.y)
        else:
            continue
    else:
        continue
    if not in_station(*coord):
        continue
    if cat == "parking" and "level" not in t:
        continue  # parcheggi di superficie in strada: fuori ambito
    ref = f"{e['type']}/{e['id']}"
    if ref not in seen_poi:
        seen_poi.add(ref)
        add_poi_from_osm(ref, t, coord, cat, poly)

# ingressi
for osm, (lon, lat, t) in NODES.items():
    if "entrance" not in t or not in_station(lon, lat):
        continue
    lv, how = elem_levels(t)
    lvl = OSM_TO_APP.get(lv[0], "L0")
    pid = f"ent-n{osm}"
    main = t.get("entrance") == "main" and t.get("wheelchair") == "yes" and lvl == "L0" and lat < 44.5060
    name = "Ingresso principale (fabbricato viaggiatori)" if main else (t.get("name") or "Ingresso")
    gid = node_id(osm, lvl)
    if gid not in nodes:
        near, d = nearest_node((lon, lat), lvl)
        ensure_node(osm, lvl)
        if near:
            add_edge(gid, near, "walk", d, d / WALK_MPS, True, synthetic="collegamento ingresso", eid=f"e-ent-{osm}")
        else:
            warn(f"ingresso node/{osm} non collegato al grafo")
    nodes[gid]["landmark"] = name.lower()
    nodes[gid]["poi"] = pid
    info = {"entrance": t.get("entrance")}
    if main:
        info["derivation"] = "entrance=main + wheelchair=yes sul fronte sud del fabbricato; coincide con l'accesso pedonale principale della planimetria GS"
    pois.append({"id": pid, "name": name, "category": "entrance", "level": lvl, "geometry": {"type": "Point", "coordinates": [r6(lon), r6(lat)]},
                 "nodeId": gid, "info": info, "sources": ["osm"] + (["gs-pt"] if main else []),
                 "existence": "official" if main else "secondary", "position": "derived", "updatedAt": TODAY, "osm": f"node/{osm}"})

# servizi ufficiali senza posizione reale (solo icona sullo schema GS, o solo elenco RFI/FS)
OFFICIAL_NO_GEOM = [
    ("svc-sala-blu", "Sala Blu (assistenza PRM)", "assistance", "L0", ["rfi-boc"],
     {"hours": "07:45–22:30", "booking": "di persona o per telefono fino a 1 ora prima", "note": "Posizione non presente su GS né su OSM."}),
    ("svc-area-attesa", "Area di attesa", "waiting", "L0", ["gs-pt", "rfi-boc"], {"note": "Indicata sulla planimetria GS (schematica): posizione da rilevare."}),
    ("svc-polfer", "Polfer (Polizia Ferroviaria)", "police", "L0", ["gs-pt", "rfi-boc"], {"note": "Indicata sulla planimetria GS (schematica): posizione da rilevare."}),
    ("svc-totem", "Totem assistenza clienti", "info", "L0", ["gs-pt"], {"note": "Indicato sulla planimetria GS vicino all'ingresso ovest del fabbricato: posizione da rilevare."}),
    ("svc-av-self", "Biglietterie self-service (hall AV)", "ticket_machine", "H", ["fs-av"], {"note": "Citate da FS, posizione non mappata."}),
    ("svc-av-info", "Desk informazioni (hall AV)", "info", "H", ["fs-av"], {"note": "Citato da FS, posizione non mappata."}),
    ("svc-av-wc", "Servizi igienici (hall AV)", "toilets", "H", ["fs-av", "rfi-boc-av"], {"note": "Citati da FS e RFI, posizione non mappata."}),
    ("svc-av-edicola", "Edicola (hall AV)", "newsstand", "H", ["fs-av"], {"note": "Citata da FS, posizione non mappata."}),
]
for pid, name, cat, lvl, srcs, info in OFFICIAL_NO_GEOM:
    pois.append({"id": pid, "name": name, "category": cat, "level": lvl, "geometry": None, "nodeId": None, "info": info,
                 "sources": srcs, "existence": "official", "position": "approximate", "updatedAt": TODAY})

# --------------------------------------------------------------------------- correzioni rilevate sul posto
# data/overrides/overrides.json (da `npm run merge-overrides`): nuova posizione per un POI → position="surveyed".
SRC_SURVEY = {"id": "survey", "label": "Rilievo sul posto (correzioni degli utenti, data/overrides)", "accessed": TODAY}
OVR = ROOT / "data" / "overrides" / "overrides.json"
if OVR.exists():
    SOURCES.append(SRC_SURVEY)
    by_id = {p["id"]: p for p in pois}
    applied = 0
    for o in json.loads(OVR.read_text(encoding="utf-8")):
        p = by_id.get(o["poiId"])
        lvl = o["level"]
        if not p or lvl not in LEVEL_Z:
            warn(f"correzione {o.get('poiId')} ignorata (POI o livello sconosciuto)")
            continue
        coord = (o["coord"][0], o["coord"][1])
        near, d = nearest_node(coord, lvl, max_m=2 * POI_LINK_MAX_M)
        if not near:
            warn(f"correzione {p['id']} ignorata: nessun nodo entro {2 * POI_LINK_MAX_M:.0f} m")
            continue
        # rimuove il vecchio collegamento del POI e lo ricrea nella posizione rilevata
        old = p.get("nodeId")
        if old and old in nodes:
            edges[:] = [e for e in edges if e["from"] != old and e["to"] != old]
            del nodes[old]
        pnode = f"{p['id']}@{lvl}"
        nodes[pnode] = {"id": pnode, "level": lvl, "coord": [r6(coord[0]), r6(coord[1])], "poi": p["id"], "synthetic": "posizione rilevata sul posto"}
        add_edge(pnode, near, "walk", d, d / WALK_MPS, True, synthetic="collegamento POI rilevato", eid=f"e-survey-{p['id']}")
        had_no_geometry = p["geometry"] is None
        p.update({"level": lvl, "geometry": {"type": "Point", "coordinates": [r6(coord[0]), r6(coord[1])]}, "nodeId": pnode, "position": "surveyed",
                  "updatedAt": o["createdAt"][:10]})
        p["sources"] = list(dict.fromkeys(p["sources"] + ["survey"]))
        p["info"] = {**p["info"], "surveyNote": f"Posizione rilevata sul posto il {o['createdAt'][:10]}" + (f": {o['note']}" if o.get("note") else "")}
        if had_no_geometry:
            p["info"].pop("note", None)  # la nota "posizione da rilevare" non vale più
        applied += 1
    report["stats"]["overridesApplied"] = applied

# --------------------------------------------------------------------------- feature di livello (visualizzazione)
INDOOR_KINDS = {"room", "corridor", "area", "yes", "column", "wall"}
for w in WAYS:
    t = w["tags"]
    if not in_bbox(w["coords"]):
        continue
    lv, how = elem_levels(t)
    closed = len(w["coords"]) >= 4 and w["coords"][0] == w["coords"][-1]
    kind = None
    if t.get("indoor") in INDOOR_KINDS and closed and "name" not in t:
        kind = f"indoor-{t['indoor']}"
    elif t.get("railway") == "rail":
        kind = "rail"
    elif t.get("highway") in ROUTE_HW and t.get("area") != "yes":
        kind = "steps" if t.get("highway") == "steps" else "path"
    elif t.get("highway") in ("pedestrian", "footway") and t.get("area") == "yes":
        kind = "pedestrian-area"
    elif t.get("building") and closed and in_station(*Polygon(w["coords"]).representative_point().coords[0]) and lv == [0]:
        kind = "building"
    if not kind:
        continue
    geom = Polygon(w["coords"]) if closed and kind not in ("rail", "path", "steps") else LineString(w["coords"])
    if kind == "steps":
        apps = [OSM_TO_APP[l] for l in lv if l in OSM_TO_APP]
    else:
        apps = [OSM_TO_APP[l] for l in lv if l in OSM_TO_APP]
    props = {"id": f"f-w{w['id']}", "kind": kind, "existence": "secondary", "position": "derived", "sources": ["osm"], "osm": f"way/{w['id']}"}
    if t.get("conveying"):
        props["kind"] = "escalator"
    if len(apps) > 1:
        props["levels"] = apps
    if how != "osm:level":
        props["levelNote"] = how
    for a in apps:
        level_feats[a].append({"type": "Feature", "properties": props, "geometry": mapping(geom)})

# --------------------------------------------------------------------------- connettività
adj = defaultdict(list)
adj_acc = defaultdict(list)
for e in edges:
    for (a, b) in ([(e["from"], e["to"])] + ([] if e["oneway"] else [(e["to"], e["from"])])):
        adj[a].append(b)
        if e["accessible"]:
            adj_acc[a].append(b)


def reach(start, g):
    seen, st = {start}, [start]
    while st:
        x = st.pop()
        for y in g[x]:
            if y not in seen:
                seen.add(y)
                st.append(y)
    return seen


main_ent = next((p for p in pois if p["name"].startswith("Ingresso principale")), None)
if main_ent:
    r_all, r_acc = reach(main_ent["nodeId"], adj), reach(main_ent["nodeId"], adj_acc)
    plats = [p for p in pois if p["category"] == "platform" and p["nodeId"]]
    report["reachability"] = {
        "from": main_ent["id"],
        "platformsReachable": sorted(p["name"] for p in plats if p["nodeId"] in r_all),
        "platformsUnreachable": sorted(p["name"] for p in plats if p["nodeId"] not in r_all),
        "platformsReachableStepFree": sorted(p["name"] for p in plats if p["nodeId"] in r_acc),
        "platformsNotStepFree": sorted(p["name"] for p in plats if p["nodeId"] not in r_acc),
        "nodesReachable": len(r_all), "nodesTotal": len(nodes),
    }
else:
    warn("ingresso principale non trovato")

# rimuovo nodi isolati (nessun arco): non servono al routing
used = {e["from"] for e in edges} | {e["to"] for e in edges}
iso = [n for n in nodes if n not in used and not nodes[n].get("poi")]
for n in iso:
    del nodes[n]
report["stats"].update({"nodes": len(nodes), "edges": len(edges), "isolatedRemoved": len(iso), "pois": len(pois),
                        "poisNoGeometry": sum(1 for p in pois if p["geometry"] is None), "assets": len(assets),
                        "edgesByType": {k: sum(1 for e in edges if e["type"] == k) for k in ("walk", "stairs", "escalator", "elevator", "ramp")}})

# --------------------------------------------------------------------------- scrittura
(OUT / "levels").mkdir(parents=True, exist_ok=True)
meta_common = {"generated": TODAY, "osmBase": report["osmBase"], "attribution": "© OpenStreetMap contributors, ODbL 1.0"}
for lvl, meta in LEVEL_META.items():
    fc = {"type": "FeatureCollection", "level": lvl, **meta, **meta_common, "features": level_feats.get(lvl, [])}
    (OUT / "levels" / f"{lvl}.geojson").write_text(json.dumps(fc, ensure_ascii=False), encoding="utf-8")
graph = {**meta_common, "levels": LEVEL_META,
         "params": {"walkMps": WALK_MPS, "rampMps": RAMP_MPS, "stairsMps": STAIRS_MPS, "stairsSPerM": STAIRS_S_PER_M_UP,
                    "escalatorMps": ESCALATOR_MPS, "escalatorBoardS": ESCALATOR_BOARD_S, "elevatorWaitS": ELEVATOR_WAIT_S, "elevatorSPerM": ELEVATOR_S_PER_M},
         "nodes": list(nodes.values()), "edges": edges}
(OUT / "graph.json").write_text(json.dumps(graph, ensure_ascii=False), encoding="utf-8")
(OUT / "pois.json").write_text(json.dumps({**meta_common, "sources": SOURCES, "pois": pois}, ensure_ascii=False, indent=1), encoding="utf-8")
(OUT / "assets.json").write_text(json.dumps({**meta_common, "assets": assets}, ensure_ascii=False, indent=1), encoding="utf-8")
(OUT / "build-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({k: v for k, v in report.items() if k != "warnings"}, ensure_ascii=False, indent=1))
print(f"{len(report['warnings'])} avvisi (vedi build-report.json)")
for w_ in report["warnings"][:40]:
    print("  !", w_)
