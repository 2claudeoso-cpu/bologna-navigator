"""Scarica i dati OSM dell'area di Bologna Centrale via Overpass API.

Uso: python -I scripts/py/fetch_overpass.py <out.json> [south,west,north,east]

Salva il JSON grezzo (out geom, con tag e geometrie) e stampa un riepilogo per tag.
Dati © OpenStreetMap contributors, ODbL 1.0.
"""
import json
import sys
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timezone

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

# bbox richiesta dal brief (44.503,11.335,44.509,11.350), allargata di ~100-150 m per
# includere Piazzale Ovest, Ponte Matteotti e l'ingresso di via de' Carracci.
DEFAULT_BBOX = "44.5020,11.3330,44.5100,11.3520"


def build_query(bbox: str) -> str:
    sel = [
        'nwr["railway"="platform"]', 'nwr["public_transport"="platform"]["train"="yes"]',
        'way["railway"="rail"]', 'nwr["railway"="station"]', 'nwr["building"]',
        'nwr["entrance"]', 'nwr["railway"="subway_entrance"]', 'nwr["railway"="train_station_entrance"]',
        'nwr["highway"="elevator"]', 'nwr["highway"="steps"]', 'nwr["conveying"]',
        'nwr["indoor"]', 'nwr["level"]', 'nwr["highway"="footway"]', 'nwr["highway"="corridor"]',
        'nwr["highway"="pedestrian"]', 'nwr["amenity"~"^(toilets|cafe|restaurant|fast_food|bar|ticket_office|taxi|police|pharmacy|luggage_locker|left_luggage|waiting_room|atm|bicycle_parking|parking)$"]',
        'nwr["shop"]', 'nwr["vending"="public_transport_tickets"]', 'nwr["public_transport"]',
        'nwr["railway"="ticket_office"]', 'nwr["tunnel"]["highway"]', 'nwr["layer"]["highway"]',
    ]
    body = "\n".join(f"  {s}({bbox});" for s in sel)
    return f"[out:json][timeout:120];\n(\n{body}\n);\nout body geom;\n"


def main(out_path: str, bbox: str = DEFAULT_BBOX):
    q = build_query(bbox)
    data = None
    last_err = None
    for ep in ENDPOINTS:
        try:
            req = urllib.request.Request(
                ep,
                data=urllib.parse.urlencode({"data": q}).encode(),
                headers={"User-Agent": "bologna-central-navigator/0.1 (offline indoor map research)"},
            )
            with urllib.request.urlopen(req, timeout=180) as r:
                data = json.load(r)
            data["_fetched"] = {"endpoint": ep, "bbox": bbox, "utc": datetime.now(timezone.utc).isoformat(), "query": q}
            break
        except Exception as e:  # noqa: BLE001
            last_err = e
            print(f"endpoint {ep} failed: {e}", file=sys.stderr)
    if data is None:
        raise SystemExit(f"Overpass non raggiungibile: {last_err}")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    els = data["elements"]
    c = Counter()
    for e in els:
        t = e.get("tags", {})
        for k in ("railway", "public_transport", "highway", "amenity", "conveying", "indoor", "entrance", "shop", "building"):
            if k in t:
                c[f"{k}={t[k]}" if k != "building" else "building=*"] += 1
        if "level" in t:
            c[f"level={t['level']}"] += 1
    print(f"{len(els)} elementi")
    for k, v in sorted(c.items()):
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main(*sys.argv[1:])
